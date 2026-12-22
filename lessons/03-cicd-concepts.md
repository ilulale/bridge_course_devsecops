---
title: "Continuous integration, delivery, and deployment"
order: 3
---

# Continuous integration, delivery, and deployment

## Continuous integration

- Continuous integration merges small changes into the shared branch often.
- Each push and each pull request runs the build and the tests automatically.
- The pipeline reports one status for the change. A failed test or build fails the status.
- A required status check blocks the merge until the change passes.
- Short feedback keeps a broken change close to the author and small to fix.
- A merge queue or protected branch accepts only changes that passed on the current base.

## Continuous delivery and deployment

- Continuous delivery keeps every change in a releasable state.
- A release to production waits for a person to approve it.
- Continuous deployment removes the approval step. Every change that passes the gates reaches production.
- Both practices run the same build, test, and packaging stages. They differ at the production release gate.

### Delivery and deployment compared

| Property | Continuous delivery | Continuous deployment |
|---|---|---|
| Release artifact | Built and stored for every change | Built and stored for every change |
| Production release | Manual approval | Automatic after gates pass |
| Human gate | Required | None |
| Rollback need | Same | Same |
| Highest risk | Approval backlog | A bad change reaches production without review |

- Continuous delivery depends on a reliable deploy and rollback path.
- Continuous deployment depends on strong automated tests and monitors because no person checks the release.

## Pipeline anatomy

A pipeline is a set of automated jobs triggered by a repository event.

### Pipeline parts

| Part | Role |
|---|---|
| Trigger | The event that starts a run, such as a pull request, a push to a branch, a tag, or a manual dispatch |
| Workflow | The file that declares triggers, jobs, and steps |
| Runner | The machine or container that executes a job |
| Job | A group of steps on one runner. Jobs run in parallel unless they declare a dependency |
| Step | One command or one reusable action |
| Artifact | A file saved after a job finishes, such as a test report or a built image |
| Cache | Dependency or build output restored across runs to save time |
| Secret | An encrypted value injected at runtime and masked in logs |
| Permission scope | The token capabilities granted to the workflow |

- A trigger selects the workflow. `pull_request` runs on the proposed change. `push` runs after a change lands.
- Jobs are isolated by default. Each job starts with a fresh runner filesystem.
- A job reads artifacts from earlier jobs through explicit download steps.
- A cache is an optimization. A pipeline must still pass with an empty cache.
- Secrets are refused on pull requests from forks unless the repository explicitly enables them.
- Workflow permissions follow least privilege. Set `contents: read` unless a job writes elsewhere.

## Steps, failures, and exit codes

- Every command exits with a status code. Zero means success. Any non-zero value means failure.
- A step fails when its command exits non-zero.
- A failed step marks the job failed and skips later steps by default.
- A failed job marks the run failed. Required status checks then block the merge.
- `continue-on-error` lets a step fail without failing the job. Use it only for advisory checks.
- A command that prints an error but exits zero does not fail the pipeline.

```bash
bun test
echo $?
```

- A passing test run prints exit code `0`.
- A failing test run prints a non-zero exit code and the runner marks the step failed.
- Piping a command into another program hides the original exit code unless pipefail is set.

## Automated tests in a pipeline

- The pipeline runs the same test command used locally.
- Tests must not depend on machine-specific paths, local services, or network access.
- Tests must be deterministic. A test that fails at random destroys trust in the pipeline.
- Test isolation lets a failed test name one behavior and one cause.
- The test runner decides pass or fail through the exit code.
- A test report artifact keeps the failure detail after the runner is gone.

```bash
bun install --frozen-lockfile
bun test
```

- `bun install --frozen-lockfile` fails when the lockfile does not match the manifest.
- `bun test` exits non-zero on any failing test.
- Failed jobs stop before the build and publish stages.

## Pipeline for the lesson server

- Every pull request and every push to `main` runs install, tests, image build, container smoke test, and a non-root user check.
- The workflow publishes nothing. The built image stays on the runner.
- Later stages add image scanning, a registry push on `main` with a commit SHA tag, and deployment behind an approval gate.
- Tags include the commit SHA. The same image digest moves through each later stage.
- Security gates run before the push so a failing image never enters the registry.

### Workflow example

The repository workflow is [`.github/workflows/ci.yml`](https://github.com/ilulale/bridge_course_devsecops/blob/main/.github/workflows/ci.yml). It runs on every pull request to `main` and every push to `main`.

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

- `pull_request` verifies the proposed change before merge.
- `push` on `main` re-verifies the merged commit.
- `permissions` limits the workflow token to reading the repository.
- The `test` job runs two tasks. Task 1 installs from the lockfile. Task 2 runs the test suite.
- The `build` job declares `needs: test`. It waits for a green test job and runs only then.
- Task 3 builds the image from the root `Dockerfile` and keeps it on the runner.
- Task 4 starts the container, waits for `/health`, and requests the containers lesson page.
- Task 5 reads `id -u` from a fresh container of the same image and requires `1000`, matching `USER bun`.
- The final step removes the container even when an earlier step failed.
- No step pushes the image. Publishing starts after this workflow has a registry target and a scan stage.

### Stage order

- Install dependencies from the lockfile.
- Run the tests and stop on a non-zero exit code.
- Build the container image once.
- Scan the image before any registry push.
- Push the image with the commit SHA tag on `main`.
- Deploy the pushed digest after the approval gate.
