---
title: "Required checks and debugging failed workflows"
order: 12
---

# Required checks and debugging failed workflows

## Required status checks

- A status check is a result reported to GitHub for a commit.
- Workflow jobs report status checks when they start, run, finish, fail, or get skipped.
- The check name comes from the job `name` field when present, otherwise from the job key under `jobs`.
- This repository reports checks named `test (1.4.0)`, `test (1.4.5)`, `gitleaks`, `semgrep`, `dependency-scan`, and `build` on each pull request.
- The `gitleaks`, `semgrep`, and `dependency-scan` checks come from one `security` matrix job whose legs use `name: ${{ matrix.check }}`.
- A required status check is a branch protection setting that names checks which must pass before a pull request merges.
- Required checks keep a failing change out of `main` even when a reviewer approves the pull request.
- A required check that is failed, pending, or never reported blocks the merge button.
- A required check that is not selected in the branch protection rule does not block a merge even when it fails.
- Renaming a job changes its check name, so the branch protection rule must be updated to list the new name.
- The workflow must run on `pull_request` for pull request checks to report.
- Jobs that run only on `push` to `main`, such as `release` and `deploy`, do not report pull request checks and are not required on pull requests.

## Job dependencies

- The `needs` key lists jobs that must complete successfully before the current job starts.
- A job with a failed dependency is skipped, and the workflow run fails.
- A job with a skipped dependency is also skipped.
- The `test` job runs one job per matrix entry and both legs run in parallel.
- The `security` job expands into `gitleaks`, `semgrep`, and `dependency-scan` legs that run in parallel with the test matrix.
- The `build` job has `needs: test`, so it runs only after both test legs succeed.
- With `fail-fast: false`, one failing test leg does not cancel the other leg, so both failure logs stay available. The security matrix uses the same setting for its legs.
- The `release` job has `needs: [build, security]` and runs only on a push to `main`.
- The `deploy` job has `needs: release` and runs only after the release job succeeds.
- `needs` controls order and outcome only. Files from an earlier job are not present automatically in a later job, which is why the image and test reports move through artifacts.

## Failure logs

- A failed job shows a red status in the pull request checks list.
- The Details link opens the workflow run and the failed job.
- Each job log lists steps in execution order, with a red mark on the first failed step.
- The log shows the command, its output, and the exit code that failed the step.
- Bun test prints the failing test name, the assertion, the expected value, the received value, and the file and line.
- Biome prints the file, line, rule name, and diagnostic for a lint failure.
- A failed step stops the remaining steps in that job unless a later step uses `if: always()` or `if: failure()`.
- The `Upload test report` step uses `if: always()` so the report uploads even when tests fail.
- The `Stop container` step uses `if: always()` so the smoke-test container is removed after a failure.
- Steps in other jobs do not run when a `needs` dependency fails.
- A skipped downstream job shows as skipped in the workflow graph and does not fix the failed required check.
- A new commit on the pull request starts a new workflow run and replaces the previous check results.

## Reproducing a test failure

- Start from a clean `main` branch and create a feature branch.

```bash
git switch main
git pull
git switch -c feature/break-frontmatter
```

- Open `src/lessons.js` and change the `slice(4, end)` call in `splitFrontmatter` to `slice(5, end)`.

```diff
- return [Bun.YAML.parse(raw.slice(4, end)) ?? {}, raw.slice(end + 5)];
+ return [Bun.YAML.parse(raw.slice(5, end)) ?? {}, raw.slice(end + 5)];
```

- Run the unit tests locally before pushing.

```bash
bun test test/unit.test.js
```

- The frontmatter tests fail because the parsed YAML starts one character late and loses the first key.
- Commit and push the branch, then open a pull request into `main`.

```bash
git add src/lessons.js
git commit -m "Break frontmatter slicing"
git push -u origin feature/break-frontmatter
```

- The pull request runs the workflow. The `test (1.4.0)` and `test (1.4.5)` checks fail.
- The `build` job is skipped because `needs: test` did not succeed.
- The `release` and `deploy` jobs do not run on a pull request.
- Required checks keep the merge button blocked even with an approval.

## Reading the failed run

- Open the pull request Checks tab and select the failed `test (1.4.0)` job.
- Expand the `Run tests` step and read the first failing assertion.
- Match the test name and line number in the log to `test/unit.test.js`.
- Open `src/lessons.js` at the reported line and compare it with the expected input.
- The frontmatter block begins with `---\n`, which is four characters. Slicing from index 5 drops the first character of the YAML key.
- Run the same command locally with the failing test to reproduce the result outside Actions.

```bash
bun test test/unit.test.js
```

## Fixing the failure

- Restore the correct slice offset so parsing starts at index 4.
- Run the tests and the linter locally.

```bash
bun test
bun run lint
```

- Commit the fix and push it to the same branch.

```bash
git add src/lessons.js
git commit -m "Restore frontmatter slice offset"
git push
```

- The push starts a new workflow run on the pull request.
- Both test legs rerun with the fix, then the `build` job runs.
- The pull request is mergeable when every required check succeeds.
- Fix the cause in the source or the test. Do not weaken an assertion to make a failing check pass.

## Branch protection for required checks

- Open repository Settings, then Branches, then Add branch protection rule.
- Set the branch name pattern to `main`.
- Enable Require a pull request before merging.
- Enable Require status checks to pass before merging.
- Select `test (1.4.0)`, `test (1.4.5)`, `gitleaks`, `semgrep`, `dependency-scan`, and `build` from the check list.
- The check names appear after the workflow has run at least once on the repository.
- Save the rule.
- Confirm a pull request with a failing test shows the merge button blocked.
- Confirm the merge becomes available after a successful test, Gitleaks, and build run.
- Keep `release` and `deploy` out of the required pull request checks because those jobs do not run on pull requests.

## Verifying the workflow graph

- Open the pull request Actions run and confirm `test (1.4.0)`, `test (1.4.5)`, `gitleaks`, `semgrep`, and `dependency-scan` run in parallel.
- Confirm `build` waits for both test legs and starts only after both succeed.
- Confirm `release` waits for both `build` and the `security` matrix on a push to `main`.
- Confirm a failed test leg skips `build` and blocks the merge.
- Confirm a green run reaches `build` on a pull request and does not run `release` or `deploy`.
- Confirm `release` runs only on a push to `main`.
- Confirm `deploy` runs only after `release` succeeds and still waits for the `production` environment approval.
- Confirm the branch protection rule lists only checks that every pull request can report.
