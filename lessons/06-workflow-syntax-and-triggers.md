---
title: "Workflow YAML syntax and triggers"
order: 6
---

# Workflow YAML syntax and triggers

## Workflow file location

- GitHub Actions reads workflow files from `.github/workflows/` in the repository root.
- Each file uses a `.yml` or `.yaml` extension.
- The directory may contain multiple workflow files.
- Each workflow file is an independent workflow with its own name and triggers.
- A workflow file must be valid YAML before GitHub can load it.
- Indentation uses spaces. Tabs are invalid in YAML indentation.
- The default branch determines which workflow files run for a repository event.

## Top-level workflow keys

```yaml
name: ci

on:
  push:
    branches: [main]

permissions:
  contents: read

env:
  NODE_ENV: production

concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - run: bun test
```

| Key | Purpose |
|---|---|
| `name` | Display name shown in the Actions workflow list |
| `on` | Event or event filters that trigger the workflow |
| `permissions` | Token scopes granted to jobs unless a job overrides them |
| `env` | Environment variables available to every job and step |
| `concurrency` | Groups runs and can cancel an older in-progress run |
| `jobs` | Map of job identifiers to job definitions |
| `defaults` | Default shell and working directory for `run` steps |
| `run-name` | Dynamic display name for each workflow run |

- The `jobs` key is required.
- Job identifiers use letters, digits, `_`, and `-`. They must start with a letter or `_`.
- Workflow-level `env` values are available to steps unless overridden.
- `concurrency` protects shared environments or limits duplicate branch runs.
- A top-level `permissions` block replaces the repository default token permissions for every job.

## Triggers

- The `on` key declares which repository events start the workflow.
- A single event can be written as `on: push`.
- Multiple events use a list or a mapping.

```yaml
on: [push, pull_request, workflow_dispatch]
```

- An event without filters runs for every branch and tag that produces that event.
- Event filters are configured with a mapping under the event name.
- Multiple events under `on` are an OR condition. Any listed event starts a run.
- Multiple filters under one event are an AND condition. All filters must match.
- The event payload is available through the `github` context.
- `github.event_name` holds the event name.
- `github.ref` holds the fully qualified Git ref that triggered the run.
- `github.sha` holds the commit SHA for the run.
- `github.base_ref` holds the pull request target branch.
- `github.head_ref` holds the pull request source branch.

### Push and pull request filters

```yaml
on:
  push:
    branches: [main, "release/**"]
    paths:
      - src/**
      - package.json
      - bun.lock
  pull_request:
    branches: [main]
    paths-ignore:
      - "**/*.md"
```

| Filter | Event | Meaning |
|---|---|---|
| `branches` | `push`, `pull_request` | Runs only when the branch matches a pattern |
| `branches-ignore` | `push`, `pull_request` | Skips when the branch matches a pattern |
| `tags` | `push` | Runs only when a tag matches a pattern |
| `tags-ignore` | `push` | Skips when a tag matches a pattern |
| `paths` | `push`, `pull_request` | Runs only when a changed file matches a pattern |
| `paths-ignore` | `push`, `pull_request` | Skips when every changed file matches the ignore list |
| `types` | `pull_request`, others | Selects activity types for the event |

- A `push` branch filter uses the branch being pushed.
- A `pull_request` branch filter uses the base branch that receives the pull request.
- A `paths` filter counts files changed in the push or pull request.
- A branch change with no path match does not run the workflow when `paths` is set.
- `pull_request` defaults to `opened`, `synchronize`, and `reopened`.
- A pull request run uses a merge ref and `github.sha` points at the merge commit.
- A push run uses the pushed commit as `github.sha`.
- Required status checks must be able to report on the trigger that runs on a pull request.

### Manual and scheduled triggers

```yaml
on:
  workflow_dispatch:
    inputs:
      environment:
        type: choice
        options: [staging, production]
        default: staging
        required: true
  schedule:
    - cron: "0 6 * * 1"
```

- `workflow_dispatch` adds a manual Run workflow control in the Actions UI.
- `workflow_dispatch.inputs` receives values through the `inputs` context.
- Input types include `string`, `boolean`, `choice`, and `environment`.
- The manual trigger also works from the GitHub CLI with `gh workflow run`.
- `schedule` runs on UTC cron syntax with five fields.
- Schedule runs only on the default branch and can be delayed during high load.
- A scheduled workflow still needs an explicit event mapping with a `cron` list.

### Trigger behavior

| Trigger | `github.event_name` | Commit checked out by default |
|---|---|---|
| Push to `main` | `push` | Pushed commit |
| Pull request to `main` | `pull_request` | Merge commit of the pull request |
| Manual dispatch | `workflow_dispatch` | Selected branch ref |
| Schedule | `schedule` | Default branch head |

- A workflow triggered by `push` on a tag has `github.ref` in the `refs/tags/` namespace.
- A workflow triggered by `pull_request` has `github.ref` in the `refs/pull/` namespace.
- Use `if:` conditions when one workflow must handle multiple events differently.
- A workflow with no matching trigger never runs automatically.
- A workflow with both `push` and `pull_request` can run twice for a branch push followed by a pull request.

## Jobs and runners

```yaml
jobs:
  test:
    name: Test
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@v5
      - run: bun test

  build:
    needs: test
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - run: docker build -t lesson-server:ci .
```

| Job key | Purpose |
|---|---|
| `runs-on` | Runner image or runner label that executes the job |
| `needs` | Jobs that must finish successfully before this job starts |
| `if` | Conditional expression that decides whether the job runs |
| `steps` | Ordered commands and actions run on the runner |
| `timeout-minutes` | Maximum runtime before the job is cancelled |
| `environment` | Deployment environment with protection rules and secrets |
| `permissions` | Token scopes for this job only |
| `env` | Environment variables for every step in the job |
| `strategy` | Matrix combinations and failure behavior |
| `services` | Service containers provided to the job |

- Jobs without `needs` run in parallel.
- `needs` creates a directed dependency graph.
- A job with a failed dependency is skipped by default.
- Each job gets a fresh runner filesystem.
- Files do not pass between jobs unless uploaded and downloaded as artifacts.
- Runner labels select hosted images such as `ubuntu-latest` or self-hosted machines.
- Hosted runners are destroyed after the job finishes.
- A job that exceeds `timeout-minutes` fails and stops remaining steps.

## Steps

- A step is either a shell command through `run` or a reusable action through `uses`.
- Steps in a job run in order.
- The first failed step fails the job by default.
- Later steps are skipped after a failure unless `if: always()` or another status function allows them.
- Steps share the job workspace and runner filesystem.
- Each `run` step uses a new shell process.
- A `run` step fails when its command exits with a non-zero status.

```yaml
    steps:
      - name: Check out the repository
        uses: actions/checkout@v5

      - name: Set up Bun
        uses: oven-sh/setup-bun@v2
        with:
          bun-version: 1.4.5

      - name: Install dependencies
        run: bun install --frozen-lockfile

      - name: Run tests
        run: bun test

      - name: Write test summary
        run: |
          echo "commit $GITHUB_SHA" >> "$GITHUB_STEP_SUMMARY"
          echo "tests passed" >> "$GITHUB_STEP_SUMMARY"
```

| Step key | Purpose |
|---|---|
| `name` | Display label in the workflow log |
| `id` | Identifier used to reference step outputs |
| `uses` | Action reference in the form `owner/repo@ref` |
| `run` | Shell command or multiline script |
| `with` | Inputs passed to an action |
| `env` | Environment variables for this step |
| `if` | Conditional expression that decides whether the step runs |
| `shell` | Shell used for a `run` step |
| `working-directory` | Directory where a `run` step starts |
| `continue-on-error` | Allows the job to continue when this step fails |

- The `uses` value can point to an official action, a third-party action, or a local action in the repository.
- An action reference should pin an immutable tag or commit SHA.
- `actions/checkout` brings repository files into the runner workspace.
- `oven-sh/setup-bun` installs a selected Bun version and adds it to `PATH`.
- A multiline `run` step uses the YAML block scalar `|` to keep newlines.
- `$GITHUB_STEP_SUMMARY` is a file path for a Markdown job summary.
- `$GITHUB_OUTPUT` is a file path for passing step outputs to later steps.
- A step id lets later steps read `steps.<id>.outputs`.

## Contexts and expressions

```yaml
env:
  IMAGE: ghcr.io/${{ github.repository }}

jobs:
  publish:
    if: github.event_name == 'push' && github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    steps:
      - name: Show commit
        run: echo "${{ github.sha }}"
      - name: Use environment
        run: echo "$IMAGE"
```

| Context | Contents |
|---|---|
| `github` | Event name, repository, ref, SHA, actor, and event payload |
| `env` | Workflow, job, and step environment variables |
| `secrets` | Repository, environment, and organization secrets |
| `vars` | Repository, environment, and organization configuration variables |
| `matrix` | Current combination from a job matrix |
| `needs` | Outputs and results from dependency jobs |
| `steps` | Outputs and outcomes from earlier steps |
| `runner` | Runner operating system, architecture, and temporary paths |
| `inputs` | Values from `workflow_dispatch` or reusable workflow inputs |

- Expressions use the `${{ }}` syntax.
- String literals use single quotes inside expressions.
- A missing context value evaluates to an empty string.
- Expressions in `if` can omit the `${{ }}` wrapper.
- Operators include `==`, `!=`, `&&`, `||`, and `!`.
- The `contains`, `startsWith`, and `endsWith` functions test strings and arrays.
- The `success()`, `failure()`, `always()`, and `cancelled()` functions inspect job status.
- A job or step with `if: failure()` runs only after an earlier failure.
- A job or step with `if: always()` runs regardless of earlier job status.
- Environment variables are available as shell variables and through `${{ env.NAME }}`.
- Secrets are masked in logs and should be passed through `env` rather than interpolated directly into `run` commands.

## Permissions

- The workflow token is created for each run and expires when the run finishes.
- Repository settings set the default token permissions.
- A `permissions` block reduces the token to listed scopes.
- `permissions: {}` grants no scopes.
- Top-level permissions apply to every job.
- Job-level permissions replace the top-level block for that job.

```yaml
permissions:
  contents: read

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5

  release:
    needs: build
    runs-on: ubuntu-latest
    permissions:
      contents: write
      packages: write
    steps:
      - run: echo "release steps"
```

| Scope | Access |
|---|---|
| `contents` | Repository code, commits, releases, and tags |
| `packages` | GitHub Container Registry and other packages |
| `pull-requests` | Pull request metadata and comments |
| `issues` | Issue metadata and comments |
| `checks` | Check runs and annotations |
| `actions` | Workflow runs and artifacts |
| `id-token` | OIDC token for cloud authentication |
| `security-events` | Code scanning alerts and SARIF uploads |

- Start with `contents: read` for a workflow that only reads source and runs tests.
- Add `packages: write` only to the job that pushes an image.
- Add `contents: write` only when a job creates a release or tag.
- Add `security-events: write` only when uploading code scanning results.
- `id-token: write` enables keyless cloud authentication through OIDC.
- Fork pull requests receive a read-only token unless a maintainer approves the run.
- Secrets are unavailable to untrusted fork pull requests by default.
- A job that does not need repository contents can set `permissions: {}`.

## Common workflow errors

| Error | Cause | Fix |
|---|---|---|
| `Invalid workflow file` | YAML indentation or schema error | Validate the file and check the line number in the run log |
| `No event triggers defined` | Missing or misspelled `on` key | Declare at least one event under `on` |
| Workflow never runs | Branch, tag, or path filter does not match | Check the event filters and changed files |
| Job skipped | A `needs` dependency failed or was skipped | Read the dependency job result and the job `if` condition |
| Step skipped | An earlier step failed and no status function was set | Add a correct `if` condition or fix the failing command |
| `Permission denied` from an API call | Token scope is missing | Add the minimum required scope for that job |
| Matrix job missing | Matrix key or expression is invalid | Check the `strategy.matrix` keys and `matrix` expression |
| Scheduled workflow not running | Workflow is not on the default branch or cron syntax is invalid | Move the file to the default branch and validate the five cron fields |

## Workflow syntax checks

```bash
bunx actionlint .github/workflows/*.yml
```

- Use the [GitHub Actions workflow validator](/validators/github-actions) to check a workflow file in the browser before pushing.
- The validator reports YAML parse errors, unknown trigger events and filters, job dependency mistakes, step errors, and permission scope errors by line and column.
- `actionlint` checks YAML structure, expression syntax, event names, and action references.
- A local run catches syntax errors before pushing a workflow change.
- The Actions run page shows the workflow name, event, commit, and job graph.
- A failed workflow stays in the Actions history with its logs and annotations.
- Re-running a job uses the same commit and event payload.
- A workflow change reaches a feature branch only after the file is committed and pushed.
