---
title: "First CI workflow for lint and unit tests"
order: 7
---

# First CI workflow for lint and unit tests

## What linting does

- A linter parses source files and evaluates configured rules against the syntax tree.
- Biome reports each finding with the file, line, column, rule name, and a short explanation.
- The recommended ruleset covers unused variables, suspicious control flow, unreachable code, duplicate keys, invalid equality comparisons, and common API misuse.
- Linting checks code structure without executing the code.
- Linting does not prove that runtime behavior is correct.
- A clean lint result means the files satisfy the configured rules.
- A lint finding makes the command exit with a non-zero status.
- `biome.json` selects the files and rules that the linter checks.

## Why linting is needed

- Common mistakes appear before code review starts.
- A fixed rule set gives every group member the same code-quality standard.
- Reviewers spend time on logic and design instead of mechanical style issues.
- Suspicious patterns fail a check instead of surviving on reviewer attention.
- The same linter version and configuration run locally and in CI.
- An executable lint gate gives every pull request the same static checks.
- Fast feedback during editing keeps the fix small.

## What unit tests do

- A unit test calls one function or small unit with chosen inputs and asserts the result.
- `test/unit.test.js` tests `splitFrontmatter` with valid metadata, no frontmatter, an empty block, and an unterminated block.
- `test/workflow-validator.test.js` tests `validateWorkflow` with valid and invalid workflows.
- Assertions compare actual values, errors, and exit status with expected values.
- A passing test records that the covered behavior produced the expected result.
- A failing test reports the test name, expected value, received value, and failing line.
- Unit tests do not start a server, read the network, or depend on another test.
- The test runner exits `0` only when every test passes.
- Unit tests cover tested behavior and cannot prove the absence of defects outside their assertions.

## Why unit tests are needed

- A failing test catches a regression before the change merges.
- Tests pin expected behavior so an accidental change becomes visible.
- Refactoring gains a repeated check that existing behavior still holds.
- A bug fix adds an assertion that fails before the fix and passes after it.
- Fast deterministic tests give immediate feedback on every commit and pull request.
- Test names describe the behavior and failure detail identifies the cause.
- A single command runs the whole suite on the runner.
- The test suite becomes a required gate only when CI runs it and reports a status.

## Local checks
@@

- `bun run lint` runs Biome against the JavaScript source, tests, and browser scripts.
- `bun test` runs the test suite through the Bun test runner.
- Both commands exit with code `0` when they pass.
- Both commands exit with a non-zero code and print diagnostics when they fail.
- Run both commands locally before opening a pull request.

```bash
bun install --frozen-lockfile
bun run lint
bun test
```

## Linter setup

- Biome is installed as a development dependency in `package.json`.
- The `lint` script runs `biome lint .`.
- `biome.json` includes `src/**/*.js`, `test/**/*.js`, and `public/**/*.js`.
- `biome.json` enables the recommended lint preset.
- `biome.json` disables the formatter so the lint step reports lint diagnostics only.
- `biome lint .` prints diagnostics with file names, line numbers, and rule names.
- A lint finding exits non-zero and fails the step.
- `bunx biome lint --write .` applies safe lint fixes locally.
- The CI step runs without `--write`, so a lint finding fails the check instead of changing the checkout.

## Unit test suite

- `test/unit.test.js` holds unit tests for `splitFrontmatter` in `src/lessons.js`.
- `test/workflow-validator.test.js` holds unit tests for workflow YAML validation rules.
- `test/lessons.test.js` holds lesson loader tests and HTTP route tests.
- Unit tests call exported functions directly without starting a server or network request.
- Route tests start the Express app on an ephemeral port and exercise HTTP responses.
- `bun test` discovers every `*.test.js` file under `test/`.
- The test runner reports pass and fail counts and exits non-zero on any failing test.
- A failing assertion prints the expected value, received value, and failing line.

## Workflow triggers and permissions

```yaml
name: ci

on:
  pull_request:
    branches: [main]
  push:
    branches: [main]

permissions:
  contents: read
```

- The `pull_request` trigger runs the workflow when a pull request targets `main`.
- The `push` trigger runs the workflow when a commit lands on `main`.
- `contents: read` grants the workflow token read access to repository contents.
- The workflow does not need write scopes for lint and unit tests.
- The workflow file lives at `.github/workflows/ci.yml`.

## Test job

The `test` job runs on `ubuntu-latest` and contains five steps.

| Step | Action or command | Effect |
|---|---|---|
| `actions/checkout@v5` | Checks out the repository | Places the triggering commit on the runner |
| `oven-sh/setup-bun@v2` | Installs Bun `1.4.5` | Provides the runtime and package manager |
| Install dependencies | `bun install --frozen-lockfile` | Installs exact locked dependencies and fails on lockfile drift |
| Run linter | `bun run lint` | Runs Biome lint checks |
| Run tests | `bun test` | Runs the unit test suite and route tests |

- Each step runs in order on the same runner.
- `bun install --frozen-lockfile` stops the job when `package.json` and `bun.lock` disagree.
- A failed step marks the job failed and skips later steps by default.
- `Run linter` runs before `Run tests`, so the test step starts only after a clean lint result.
- The job fails when either the linter or the test runner exits non-zero.

## Workflow file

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
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - uses: oven-sh/setup-bun@v2
        with:
          bun-version: 1.4.5
      - name: Install dependencies
        run: bun install --frozen-lockfile
      - name: Run linter
        run: bun run lint
      - name: Run tests
        run: bun test
```

- The workflow uses the same commands as a local checkout.
- The `with` block passes the Bun version to `oven-sh/setup-bun@v2`.
- The checkout step runs before setup because `setup-bun` does not need repository files and `bun install` does.
- The repository workflow at [`.github/workflows/ci.yml`](https://github.com/ilulale/bridge_course_devsecops/blob/main/.github/workflows/ci.yml) adds image build and release jobs after this `test` job.
- The [workflow validator](/validators/github-actions) checks workflow YAML syntax, triggers, jobs, and steps before pushing.

## Lint step

- The lint step runs `bun run lint` using the repository's installed Biome version.
- The step fails on any diagnostic from the recommended preset.
- A lint failure names the file, line, column, and rule.
- A clean lint step confirms the source and test JavaScript match the configured rules.
- Lint rules run on `public` browser scripts as well as `src` and `test`.
- The lockfile pins the Biome version used on the runner to the version used locally.

```bash
bun run lint
```

- A clean local run prints a checked file count and exits `0`.
- A local diagnostic can be reproduced with `bunx biome lint .`.
- Apply safe fixes with `bunx biome lint --write .` before committing.

## Unit test step

- The test step runs `bun test`.
- The runner discovers every `*.test.js` file under `test/`.
- A passing suite prints pass and fail counts and exits `0`.
- A failing test marks the step failed and shows the failing file and line in the log.
- A failing test suite also exits non-zero from a local `bun test` run.
- Unit tests cover pure functions such as `splitFrontmatter` and `validateWorkflow`.
- The test step runs lint first, so a lint failure hides test results until lint is fixed.
- The test job runs on every pull request and every push to `main`.

## Failure and log inspection

- Open the repository Actions tab and select the workflow run for the branch or pull request.
- Open the `test` job to see each step status.
- A red step marks the job failed and the check fails on the pull request.
- Open the failing step log to read the command output and exit code.
- The log groups diagnostics by step name and prints the exact command that failed.
- A lint failure appears under `Run linter` with file and rule details.
- A test failure appears under `Run tests` with expected and received values.
- Re-run the job after pushing a fix to confirm the workflow turns green.

## Verifying the checks

- Run `bun install --frozen-lockfile`, `bun run lint`, and `bun test` locally.
- Confirm all three commands exit with code `0`.
- Validate `.github/workflows/ci.yml` on the [workflow validator page](/validators/github-actions).
- Push a branch and open a pull request against `main`.
- Confirm the `test` job runs `Install dependencies`, `Run linter`, and `Run tests`.
- Change one expected value in `test/unit.test.js` on the branch and push the change.
- Confirm the `Run linter` step passes and the `Run tests` step fails with the changed assertion.
- Restore the assertion, push the fix, and confirm the `test` job passes.
