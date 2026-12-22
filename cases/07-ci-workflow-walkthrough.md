---
title: "CI workflow job by job"
order: 7
back: /lessons/cicd-concepts
---

# CI workflow job by job

The workflow runs on every pull request to `main` and every push to `main`. It contains two jobs and five tasks.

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
      - uses: actions/checkout@v4
      - uses: oven-sh/setup-bun@v2
        with:
          bun-version: 1.4.5
      - name: Install dependencies
        run: bun install --frozen-lockfile
      - name: Run tests
        run: bun test

  build:
    needs: test
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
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
```

## Triggers and permissions

| Setting | Value | Effect |
|---|---|---|
| `on.pull_request` | `branches: [main]` | Starts the workflow when a pull request targets `main`. |
| `on.push` | `branches: [main]` | Starts the workflow again when a commit lands on `main`. |
| `permissions` | `contents: read` | Limits the workflow token to reading repository contents. |

- The pull request run verifies the proposed change before merge.
- The push run re-verifies the merged commit.
- Neither event grants write access to packages, releases, or repository contents.

## test job

The `test` job runs on `ubuntu-latest`. Its four steps prepare the runner and run the two test tasks.

| Step | Action or command | Effect |
|---|---|---|
| 1 | `actions/checkout@v4` | Downloads the repository at the triggering commit onto the runner. |
| 2 | `oven-sh/setup-bun@v2` with `bun-version: 1.4.5` | Installs Bun 1.4.5 and puts `bun` on `PATH`. |
| 3 | `bun install --frozen-lockfile` | Task 1. Installs dependencies from `bun.lock`. The step fails if the lockfile does not match `package.json`. |
| 4 | `bun test` | Task 2. Runs the test suite. The step exits non-zero when any test fails. |

- A failure in Task 1 stops the job before Task 2.
- A failure in Task 2 marks the `test` job failed.
- The `build` job does not start unless the `test` job succeeds.

## build job

The `build` job declares `needs: test`. It starts on a fresh `ubuntu-latest` runner after the `test` job passes.

| Step | Action or command | Effect |
|---|---|---|
| 1 | `actions/checkout@v4` | Downloads the repository again because each job has a fresh runner filesystem. |
| 2 | `docker build -t lesson-server:ci .` | Task 3. Builds the root `Dockerfile` with the repository as context and tags the image `lesson-server:ci` on the runner. |
| 3 | `docker run` and `curl` checks | Task 4. Starts the image, waits for `/health`, checks `/health`, and requests the containers lesson page. |
| 4 | `test "$(docker run --rm lesson-server:ci id -u)" = "1000"` | Task 5. Starts a fresh container from the same image, reads the process user id, and fails unless the value is `1000`. |
| 5 | `docker rm -f lesson-server` | Stops and removes the smoke-test container. Runs with `if: always()`. |

- Task 4 publishes container port 3000 on `127.0.0.1:3000` only.
- The retry loop allows 30 seconds for the server to answer `/health`.
- The final health request and the lesson request both use `curl -fsS`, so an error status fails the step.
- Task 5 matches `USER bun` in the Dockerfile, which runs the process as uid `1000`.
- No step pushes the image. The image exists only on the runner.
- Publishing starts after the workflow gains a registry target and a scan stage.

## Failure and cleanup

- A failed task marks its job failed and skips later steps in that job by default.
- The `Stop container` step uses `if: always()`, so it attempts cleanup after a failed smoke test.
- Each job receives a fresh runner. Artifacts and images from the `test` job do not reach the `build` job without an explicit transfer.
- The workflow token has read-only permissions. A push step would need `packages: write` and a job condition for `main`.
