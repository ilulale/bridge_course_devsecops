---
title: "Dependency caching and matrix builds"
order: 8
---

# Dependency caching and matrix builds

## What dependency caching does

- Package installation downloads dependency archives and extracts them into a local cache.
- Bun stores downloaded packages in a global cache directory at `~/.bun/install/cache` on Linux runners.
- `bun install` links packages from that cache into the project `node_modules` directory.
- A CI cache stores that directory between workflow runs.
- A cache restore step downloads a matching archive from the GitHub Actions cache service.
- A cache save step uploads the directory when the job finishes without an exact key match.
- A cache hit skips dependency downloads and shortens the install step.
- A cache miss leaves the install step to download every package from the registry.

- The [Bun install cache in the CI workflow](/cases/bun-install-cache) page walks through the cache step and key from `.github/workflows/ci.yml`.

## Why dependency caching is needed

- A clean hosted runner starts with no package cache.
- Downloading every dependency on each push, pull request, and matrix leg adds time to every run.
- Cached packages remove repeated network downloads from the critical path.
- Shorter jobs return lint and test results sooner.
- Cached jobs consume fewer runner minutes.
- A cache is an optimization. Lint and tests must still pass when the cache is empty or stale.
- A corrupted or poisoned cache must not be trusted as proof that code passes.

## Cache keys and restore behavior

- A cache key is a string that identifies one cache archive.
- The key should include the operating system, the runtime version, and a hash of the dependency lockfile.
- `hashFiles('**/bun.lock')` computes a hash of every matching lockfile in the checkout.
- A changed lockfile changes the key, so an old archive cannot hide new dependency versions.
- `restore-keys` lists prefixes tried when no exact key matches.
- A restore key matches the newest cache whose key starts with the prefix.
- A matched restore key can restore older packages that still help a partial install.
- An exact key match sets the `cache-hit` output to `true`.
- A restore-key match is a partial cache hit. The step saves a new entry under the exact key after the job succeeds.
- Cache entries are immutable. A stored key is not overwritten by a later run.
- A cache key is computed after checkout because the lockfile must exist in the workspace.

## Cache scope and limits

- GitHub Actions cache entries are scoped to the branch that created them.
- A workflow can restore caches created by its own branch and by the default branch.
- A pull request can restore caches from its base branch and its own merge ref.
- A cache created in a pull request merge ref is available only to reruns of that pull request.
- A pull request cannot publish a cache entry that the default branch will restore.
- Caches are stored per repository and compete for a repository storage budget.
- GitHub evicts entries that are unused for several days and evicts old entries when storage reaches its limit.
- Cache archives can be large. Caching `node_modules` or build output can exceed the benefit and hide platform-specific state.
- Cache package downloads from the package manager, not installed `node_modules` links.

## What matrix builds do

- A matrix declares one or more variables with lists of values.
- GitHub Actions expands the matrix into one job for every combination of values.
- A matrix with `bun: [1.4.0, 1.4.5]` creates two jobs from one job definition.
- Each expanded job has its own runner, workspace, and cache scope.
- Values from the matrix are read through the `matrix` context, such as `matrix.bun`.
- A job name can include `matrix.bun` to show the runtime version in the Actions UI.
- `include` adds extra combinations or extra variables.
- `exclude` removes one combination from the matrix.
- `max-parallel` limits how many matrix jobs run at the same time.
- `fail-fast` controls whether a failed leg cancels the other in-progress legs.
- `fail-fast: true` is the default. It cancels remaining legs when one leg fails.
- `fail-fast: false` lets every leg finish so all failure details are visible.
- A downstream job with `needs: test` waits for every expanded matrix job.
- The downstream job is skipped when any matrix leg fails.
- The overall matrix job is green only when every leg succeeds.

- The [matrix builds in the CI workflow](/cases/matrix-builds) page walks through the matrix job and downstream build dependency from `.github/workflows/ci.yml`.

## Security scans in one matrix

- Gitleaks, Semgrep, and Trivy `fs` each scan a fresh checkout and need no build output.
- A single `security` job can expand into one leg per scanner instead of repeating three job definitions.
- The matrix uses `include` to declare each leg as a complete set of values, including the scanner name, check name, checkout depth, and SARIF metadata.
- Step conditions read `matrix.scan` so only the matching scanner step runs in each leg.
- A single job name expression, `name: ${{ matrix.check }}`, controls the check name for each leg.
- Keeping the check names unchanged preserves existing branch protection requirements while the job structure changes.
- Each leg gets its own runner, workspace, and cache scope.
- `fail-fast: false` lets every scanner finish after one leg fails.
- A matrix job cannot change `container` per leg. A scanner that needs a container image runs it through `docker run` inside its step.
- Job-level permissions apply to every leg. A shared matrix uses the union of permissions needed by its scanners, so each leg receives scopes used by another leg.
- The [security scan matrix](/cases/security-scan-matrix) page walks through the complete matrix job, permissions, checkouts, conditional steps, and shared SARIF uploads from `.github/workflows/ci.yml`.

## Trivy database caching

- Trivy downloads a vulnerability database before it scans dependencies or images.
- The dependency scan and the image scan use the same database.
- A cache entry for the database removes the repeated download from the critical path of both scans.
- The database lives in `/root/.cache/trivy` inside the Trivy container.
- Mounting `$HOME/.cache/trivy` from the runner into `/root/.cache/trivy` places the database on the runner filesystem where `actions/cache` can store it.
- A UTC date in the cache key creates one entry per day and avoids creating a new entry for every workflow run.
- The date step writes `YYYYMMDD` to the step output consumed by the key expression.
- A prefix restore key starting with `trivy-db-<os>-` restores the most recent database from an earlier day.
- Trivy checks the age of the restored database and updates it when it is stale.
- Cache entries are immutable. A new day writes a new exact key instead of overwriting the previous day.
- The cache is an optimization. The scan runs with the cached database, an older database, or an empty cache.
- A failed scan does not save a new cache entry. The next successful run saves one when the exact key is missing.
- The [Trivy in the CI workflow](/cases/trivy-workflow) page shows the cache steps and mounts inside both scan jobs.

## Why matrix builds are needed

- One workflow definition tests the supported runtime range.
- A newer runtime version can break parsing, tests, or native behavior while the oldest supported version works.
- A minimum supported version can fail while the current version passes.
- Testing both legs before merge catches compatibility regressions early.
- Each leg reports its own status and logs, so failures name the runtime version.
- A single successful leg does not prove compatibility with the full range.
- The matrix keeps the compatible range explicit in the workflow file.
- A required status check covers every leg when the job is required.

## Local baseline

- Record the install time on a clean checkout before estimating a cache benefit.
- The first install downloads packages into `~/.bun/install/cache`.
- Later installs on the same machine reuse that cache even before CI caching is added.
- The lockfile pins package versions. `--frozen-lockfile` fails when the manifest and lockfile disagree.

```bash
time bun install --frozen-lockfile
bun run lint
bun test
```

### Baseline checks

- A clean install exits `0` and populates `node_modules`.
- `bun run lint` exits `0` with the configured Biome rules.
- `bun test` exits `0` with the full test suite.
- A second local install with a warm global cache takes less time than the first clean install.
- The measured local time is a baseline, not a guarantee of runner timing.

## Workflow caching step

```yaml
      - name: Restore Bun install cache
        uses: actions/cache@v6
        with:
          path: ~/.bun/install/cache
          key: ${{ runner.os }}-bun-${{ matrix.bun }}-${{ hashFiles('**/bun.lock') }}
          restore-keys: |
            ${{ runner.os }}-bun-${{ matrix.bun }}-
```

- `actions/cache@v6` restores a cache before the step finishes.
- The same action saves a new cache after the job when the exact key missed.
- `path` points at the Bun global package cache, not at `node_modules`.
- `key` includes the runner operating system, Bun matrix version, and lockfile hash.
- Including the Bun version keeps each matrix leg on its own cache key.
- `restore-keys` entries are prefixes tried in order when the exact key is missing.
- The trailing hyphen keeps prefix matches from matching a different version prefix.
- The cache step runs after checkout so `hashFiles` sees `bun.lock`.
- The cache step runs after `oven-sh/setup-bun@v2` and before `bun install`.
- A failed install does not save a new cache entry.
- A cache hit does not skip `bun install`. The install still verifies the lockfile and links packages.

## Workflow matrix setup

```yaml
jobs:
  test:
    name: test (${{ matrix.bun }})
    runs-on: ubuntu-latest
    strategy:
      fail-fast: false
      matrix:
        bun: [1.4.0, 1.4.5]
```

- The `test` job expands into `test (1.4.0)` and `test (1.4.5)`.
- `oven-sh/setup-bun@v2` receives `bun-version: ${{ matrix.bun }}`.
- The cache key uses `matrix.bun` so each leg stores its own archive.
- Both legs run the same checkout, install, lint, and test steps.
- `fail-fast: false` keeps both legs running after a failure.
- A downstream `build` job with `needs: test` starts only after both legs pass.
- A failure in either leg marks the `test` job failed and skips the `build` job.

## Complete workflow example

```yaml
name: ci

on:
  pull_request:
    branches: [main]
  push:
    branches: [main]

permissions:
  contents: read

jobs:
  test:
    name: test (${{ matrix.bun }})
    runs-on: ubuntu-latest
    strategy:
      fail-fast: false
      matrix:
        bun: [1.4.0, 1.4.5]
    steps:
      - uses: actions/checkout@v5
      - uses: oven-sh/setup-bun@v2
        with:
          bun-version: ${{ matrix.bun }}
      - name: Restore Bun install cache
        uses: actions/cache@v6
        with:
          path: ~/.bun/install/cache
          key: ${{ runner.os }}-bun-${{ matrix.bun }}-${{ hashFiles('**/bun.lock') }}
          restore-keys: |
            ${{ runner.os }}-bun-${{ matrix.bun }}-
      - name: Install dependencies
        run: bun install --frozen-lockfile
      - name: Run linter
        run: bun run lint
      - name: Run tests
        run: bun test
```

- The workflow triggers match the earlier lint and test workflow.
- The workflow keeps read-only repository permissions.
- Each matrix leg checks out the same commit on a separate runner.
- `actions/checkout@v5` must run before `hashFiles` and before `bun install`.
- `oven-sh/setup-bun@v2` installs the version selected by the matrix.
- The cache is restored before `bun install` runs.
- The linter and tests run on both Bun versions.
- A pull request and a push to `main` both run the matrix.

## Cache hit verification

- Open the Actions run for a branch and select one matrix job.
- Open the `Restore Bun install cache` step log.
- A first run prints `Cache not found for input keys` and saves a new entry at the end of the job.
- A second run with the same lockfile prints `Cache restored from key` and reports `cache-hit` as `true`.
- A changed lockfile produces a miss on the exact key and may restore an older entry through the prefix.
- Both matrix legs print separate cache keys and separate restore results.
- A cache hit is visible as a shorter `Install dependencies` step.

## Matrix failure behavior

- Open the workflow run and inspect the matrix job list.
- Both `test (1.4.0)` and `test (1.4.5)` run with `fail-fast: false`.
- A failure in one leg shows that leg red and the other leg still produces its result.
- A `needs: test` job does not start when any matrix leg fails.
- A fixed commit starts a new run with fresh legs and fresh cache lookups.

## Verification

- Run `bun install --frozen-lockfile`, `bun run lint`, and `bun test` locally on the supported Bun version.
- Validate the workflow YAML with the [workflow validator](/validators/github-actions).
- Push a branch and open a pull request against `main`.
- Confirm the workflow expands into one job per Bun version in the matrix.
- Confirm each leg runs `Install dependencies`, `Run linter`, and `Run tests`.
- Confirm the first run saves a cache entry for each matrix leg.
- Push a new commit without lockfile changes and confirm each leg restores its cache.
- Change `bun.lock` on a branch and confirm the exact cache key misses.
- Confirm a failing leg skips downstream jobs that declare `needs: test`.
- Confirm the `security` matrix expands into `gitleaks`, `semgrep`, and `dependency-scan` legs.
- Confirm the `security` legs run in parallel with the `test` matrix.
- Confirm each `security` leg runs only its own scanner step.
- Open the `dependency-scan` leg and confirm `Set cache date` and `Restore Trivy vulnerability database cache` ran.
- Confirm the first Trivy scan saves a cache entry and a later scan restores it.
- Confirm `release` waits for both the `build` job and the `security` matrix.
