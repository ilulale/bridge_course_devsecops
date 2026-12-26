---
title: "CI workflow job by job"
order: 7
back: /lessons/cicd-concepts
---

# CI workflow job by job

The workflow runs on every pull request to `main` and every push to `main`. This walkthrough covers the `test`, `build`, and `release` jobs. The `test` job expands into two matrix jobs, one for each Bun version. The `security` matrix and the image scan are covered in later cases.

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
        run: |
          mkdir -p test-results
          bun test --reporter=junit --reporter-outfile="test-results/junit-${{ matrix.bun }}.xml"
      - name: Upload test report
        if: always()
        uses: actions/upload-artifact@v6
        with:
          name: test-report-${{ matrix.bun }}
          path: test-results/junit-${{ matrix.bun }}.xml
          if-no-files-found: warn
          retention-days: 7

  build:
    needs: test
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - name: Download test reports
        uses: actions/download-artifact@v7
        with:
          pattern: test-report-*
          path: test-reports
          merge-multiple: true
      - name: Verify test reports
        run: |
          test -s test-reports/junit-1.4.0.xml
          test -s test-reports/junit-1.4.5.xml
          ls -lh test-reports
      - name: Build image
        run: docker build -t lesson-server:ci .
      - name: Start container and smoke test
        run: |
          docker run -d --name lesson-server -p 127.0.0.1:3000:3000 lesson-server:ci
          for attempt in $(seq 1 30); do
            curl -fsS http://127.0.0.1:3000/health > /dev/null 2>&1 && break
            sleep 1
          done
          curl -fsS http://127.0.0.1:3000/health
          curl -fsS http://127.0.0.1:3000/lessons/containers-and-images > /dev/null
      - name: Verify container user
        run: test "$(docker run --rm lesson-server:ci id -u)" = "1000"
      - name: Stop container
        if: always()
        run: docker rm -f lesson-server
      - name: Export image artifact
        run: docker save lesson-server:ci | gzip > "lesson-server-${GITHUB_SHA}.tar.gz"
      - name: Upload image artifact
        uses: actions/upload-artifact@v6
        with:
          name: lesson-server-image
          path: lesson-server-${{ github.sha }}.tar.gz
          retention-days: 7

  release:
    if: github.event_name == 'push' && github.ref == 'refs/heads/main'
    needs: [build, security]
    runs-on: ubuntu-latest
    permissions:
      contents: write
      packages: write
    steps:
      - name: Download image artifact
        uses: actions/download-artifact@v7
        with:
          name: lesson-server-image
      - name: Load image
        run: docker load -i "lesson-server-${GITHUB_SHA}.tar.gz"
      - name: Log in to GHCR
        env:
          REGISTRY: ghcr.io
          GH_TOKEN: ${{ github.token }}
        run: echo "$GH_TOKEN" | docker login "$REGISTRY" -u "${{ github.actor }}" --password-stdin
      - name: Tag and push image
        env:
          IMAGE: ghcr.io/${{ github.repository }}
          TAG: ${{ github.sha }}
        run: |
          IMAGE="${IMAGE,,}"
          docker tag lesson-server:ci "$IMAGE:$TAG"
          docker tag lesson-server:ci "$IMAGE:latest"
          docker push "$IMAGE:$TAG"
          docker push "$IMAGE:latest"
      - name: Publish GitHub release
        env:
          GH_TOKEN: ${{ github.token }}
          GH_REPO: ${{ github.repository }}
          TAG: build-${{ github.run_number }}
        run: |
          asset="lesson-server-${GITHUB_SHA}.tar.gz"
          if gh release view "$TAG" >/dev/null 2>&1; then
            gh release upload "$TAG" "$asset" --clobber
          else
            gh release create "$TAG" "$asset" --target "$GITHUB_SHA" --title "$TAG" --notes "Container image built from commit $GITHUB_SHA."
          fi
```

## Triggers and permissions

| Setting | Value | Effect |
|---|---|---|
| `on.pull_request` | `branches: [main]` | Starts the `test` and `build` jobs when a pull request targets `main`. |
| `on.push` | `branches: [main]` | Starts `test`, `build`, and `release` when a commit lands on `main`. |
| `permissions` | `contents: read` | Gives every job read access to repository contents by default. |
| `release.permissions` | `contents: write`, `packages: write` | Gives only the `release` job write access to repository contents and packages. |

- A pull request verifies the proposed change before merge and stops after `build`.
- A push to `main` re-verifies the merged commit and runs `release`.
- The `release` job pushes the image to GHCR and attaches the image archive to a GitHub release.
- The `release` job cannot start on a pull request because of its `if` condition.

## test job

The `test` job runs on `ubuntu-latest`. The matrix expands it into `test (1.4.0)` and `test (1.4.5)`. Each leg installs dependencies from the cache, runs Biome, and runs the tests.

| Step | Action or command | Effect |
|---|---|---|
| 1 | `actions/checkout@v5` | Downloads the repository at the triggering commit onto the runner. |
| 2 | `oven-sh/setup-bun@v2` with `bun-version: ${{ matrix.bun }}` | Installs the Bun version selected by the matrix leg. |
| 3 | `actions/cache@v6` | Restores `~/.bun/install/cache` under a key for the OS, Bun version, and `bun.lock` hash. |
| 4 | `bun install --frozen-lockfile` | Installs dependencies from `bun.lock`. Fails if the lockfile does not match `package.json`. |
| 5 | `bun run lint` | Runs Biome against `src`, `test`, and `public` JavaScript. |
| 6 | `bun test --reporter=junit --reporter-outfile=test-results/junit-${{ matrix.bun }}.xml` | Runs every test and writes one JUnit XML report per matrix leg. |
| 7 | `actions/upload-artifact@v6` | Uploads the report as `test-report-${{ matrix.bun }}` for 7 days and warns when a report file is missing. |

- `test/unit.test.js` holds unit tests for pure functions such as `splitFrontmatter`.
- `test/workflow-validator.test.js` holds unit tests for workflow YAML validation.
- `test/lessons.test.js` holds loader tests and HTTP route tests.
- Each matrix leg has its own runner, workspace, Bun version, and cache entry.
- `fail-fast: false` keeps the other leg running after one leg fails.
- `Upload test report` uses `if: always()` so a failing test still uploads its report.
- The `build` job does not start unless both matrix legs succeed.

## build job

The `build` job declares `needs: test`. It waits for both matrix legs and starts on a fresh `ubuntu-latest` runner.

| Step | Action or command | Effect |
|---|---|---|
| 1 | `actions/checkout@v5` | Downloads the repository again because each job has a fresh runner filesystem. |
| 2 | `actions/download-artifact@v7` | Downloads both `test-report-*` artifacts into `test-reports` with merged directories. |
| 3 | `test -s test-reports/junit-1.4.0.xml` and `test -s test-reports/junit-1.4.5.xml` | Fails when either downloaded report is missing or empty. |
| 4 | `docker build -t lesson-server:ci .` | Builds the root `Dockerfile` with the repository as context and tags the image `lesson-server:ci`. |
| 5 | `docker run` and `curl` checks | Starts the image, waits for `/health`, checks `/health`, and requests the containers lesson page. |
| 6 | `test "$(docker run --rm lesson-server:ci id -u)" = "1000"` | Starts a fresh container from the same image, reads the process user id, and fails unless the value is `1000`. |
| 7 | `docker rm -f lesson-server` | Stops and removes the smoke-test container. Runs with `if: always()`. |
| 8 | `docker save lesson-server:ci \| gzip > lesson-server-${GITHUB_SHA}.tar.gz` | Exports the image filesystem and metadata to a compressed archive named for the commit. |
| 9 | `actions/upload-artifact@v6` | Uploads the archive as the workflow artifact `lesson-server-image` and keeps it for 7 days. |

- The build job downloads both matrix test reports and checks them before building the image.
- The smoke test publishes container port 3000 on `127.0.0.1:3000` only.
- The retry loop allows 30 seconds for the server to answer `/health`.
- The final health request and the lesson request both use `curl -fsS`, so an error status fails the step.
- The user check matches `USER bun` in the Dockerfile, which runs the process as uid `1000`.
- The export and upload run only when the smoke test and user check pass.
- The build job has no write access to releases. It transfers the archive through an Actions artifact.
- The `release` job turns the temporary artifact into a durable release asset.
- The test reports and image archive are separate workflow artifacts with separate retention and consumers.
- A failing test report upload still happens because the upload step uses `if: always()`.
- A failing download verification stops the build before the image is built.

## release job

The `release` job runs only when a commit is pushed to `main`. It declares `needs: [build, security]` and requests `contents: write` and `packages: write`.

| Step | Action or command | Effect |
|---|---|---|
| 1 | `actions/download-artifact@v7` | Downloads the `lesson-server-image` artifact into the release runner workspace. |
| 2 | `docker load -i lesson-server-${GITHUB_SHA}.tar.gz` | Restores the image as `lesson-server:ci` from the downloaded archive. |
| 3 | `docker login ghcr.io` | Logs in with `github.actor` and the job `GITHUB_TOKEN` over standard input. |
| 4 | `docker tag` and `docker push` | Pushes the image as `ghcr.io/<owner>/<repo>:<full-sha>` and `:latest`. |
| 5 | `gh release create` or `gh release upload` | Creates GitHub release tag `build-<run_number>` at the commit and attaches the image archive. |

- The tag uses `GITHUB_RUN_NUMBER`, such as `build-42`.
- `--target "$GITHUB_SHA"` points the release tag at the commit that passed the workflow.
- A rerun finds the existing release with `gh release view` and replaces the asset with `gh release upload --clobber`.
- `GH_TOKEN` receives the job token, which now has `contents: write` and `packages: write`.
- `GH_REPO` sets the target repository to `owner/name` because the release job has no checkout.
- The release asset is a gzipped Docker image tarball. Restore it with `docker load -i lesson-server-<sha>.tar.gz`.
- Release assets appear under the repository Releases page.
- The registry image uses the full commit SHA tag and the movable `latest` tag.
- The package is linked to the repository after the first successful push with `GITHUB_TOKEN`.
- A package created earlier with a PAT needs repository write access under Manage Actions access before the job can push a new version.

## Failure and cleanup

- A failed step marks its job failed and skips later steps in that job by default.
- A failed matrix leg marks the `test` job failed. `fail-fast: false` still lets the other leg finish.
- The `Stop container` step uses `if: always()`, so it attempts cleanup after a failed smoke test.
- A failed `test` or `build` job skips the `release` job because of `needs`.
- Each job receives a fresh runner. The uploaded artifact is the only file transferred from `build` to `release`.
- A failed registry push skips the GitHub release step because both run in the `release` job.
- A pull request never creates a release or registry package because the `release` job condition accepts only pushes to `main`.
