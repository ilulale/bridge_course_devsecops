---
title: "Day 2 homework: full CI/CD pipeline and Render deployment"
order: 13
---

# Day 2 homework: full CI/CD pipeline and Render deployment

## Pipeline behavior

- A workflow trigger decides when a run starts.
- The `pull_request` trigger runs checks for a proposed change before merge.
- The `push` trigger runs checks and release steps after a change reaches `main`.
- The `workflow_dispatch` trigger starts a run manually from the Actions tab.
- A job runs on a fresh runner, so files from one job do not appear in another job without an artifact.
- The `test` job runs one matrix leg per Bun version and installs dependencies from the lockfile.
- The dependency cache stores the Bun install cache under a key built from the runner OS, Bun version, and `bun.lock` hash.
- The `test` job runs Biome for lint and Bun tests for behavior.
- The test step writes JUnit XML reports that helpers upload as workflow artifacts.
- The `build` job waits for every test leg with `needs: test`.
- The `build` job downloads the test reports, builds the image from the root Dockerfile, starts the container, checks `/health`, checks a lesson page, checks the non-root user ID, and exports the image as an artifact.
- The `release` job waits for the build with `needs: build` and runs only on a push to `main`.
- The release job uses `GITHUB_TOKEN` with `packages: write` to push the image to GHCR with the full commit SHA tag and the `latest` tag.
- The release job also publishes a GitHub release with the image archive attached.
- A pull request run skips the release job because the condition requires a push to `main`.
- A `deploy` job waits for the release with `needs: release`, selects the `production` environment, and calls a Render deploy hook.
- The `production` environment requires a reviewer before the deploy job can read its secret and call the hook.
- Render runs the application from the published `latest` image and reports service health through `/health`.

## Starting repository

- Fork the [bridge_course_devsecops](https://github.com/ilulale/bridge_course_devsecops) repository into the group account.
- Add every group member as a collaborator with write access.
- Clone the fork on each machine.
- Use the `day_two_hw` branch as the starting point for `main`. The workflow deploys only pushes to `main`.
- Enable GitHub Actions in the fork if the Actions tab shows workflows are disabled.

```bash
git clone git@github.com:<group>/<repo>.git
cd <repo>
git fetch origin day_two_hw
git switch main
git reset --hard origin/day_two_hw
git push --force-with-lease origin main
```

- The `day_two_hw` branch contains the application, Dockerfile, `.dockerignore`, tests, and a workflow with `test`, `build`, and `release` jobs.
- The workflow already covers triggers, lint, unit tests, caching, the Bun version matrix, test report artifacts, image build, token-based GHCR login, image tags, and the release asset.
- It does not contain the `deploy` job, the `workflow_dispatch` trigger, the `production` environment, required status checks, or Render configuration.

## Render web service

- Open the Render dashboard and create a new Web Service.
- Choose Existing Image as the source.
- Use `ghcr.io/<group>/<repo>:latest` as the image URL. Use lowercase owner and repository names.
- Make the GHCR package public, or add registry credentials with `read:packages` to the Render service.
- Choose the Free instance type.
- Set the health check path to `/health`.
- Leave the port on the Render default. The server reads `PORT` and listens on `0.0.0.0`.
- Deploy the service and wait for the first deploy to finish.
- Confirm the service URL serves `/health` and `/lessons`.
- Free services spin down after 15 minutes without traffic and start again on the next request.

## GitHub production environment

- Open repository Settings, then Environments, then create an environment named `production`.
- Add at least one required reviewer. Use another group member when possible.
- Restrict deployment branches to `main`.
- Copy the Render deploy hook URL from the Render service under Settings, Deploy Hook.
- Add an environment secret named `RENDER_DEPLOY_HOOK_URL` with the deploy hook URL as its value.
- Keep the deploy hook URL out of committed files, issues, and chat messages.
- The secret is available only to jobs that use the `production` environment.

## Deploy job and manual trigger

- Create a feature branch from `main`.

```bash
git switch -c feature/day2-pipeline
```

- Open `.github/workflows/ci.yml`.
- Add `workflow_dispatch:` under `on:` so a run can start manually from the Actions tab.
- Add a `deploy` job after `release`.
- Make the job run only on a push to `main` and depend on `release` with `needs: release`.
- Assign the `production` environment to the job with `environment: production`.
- Limit the job token with `permissions: contents: read`.
- Add a step that reads `${{ secrets.RENDER_DEPLOY_HOOK_URL }}` into an environment variable.
- Call the deploy hook with `curl -fsS -X POST "$RENDER_DEPLOY_HOOK_URL" > /dev/null`.
- Keep the secret out of the workflow file and out of direct command arguments.
- Use the job structure from [Secrets, environments, and Render deployment](/lessons/secrets-and-environments).
- Validate the edited workflow in [GitHub Actions workflow validator](/validators/github-actions).
- Commit the workflow change with a short imperative message.

```bash
git add .github/workflows/ci.yml
git commit -m "Add Render deploy job and manual trigger"
git push -u origin feature/day2-pipeline
```

- Open a pull request from `feature/day2-pipeline` into `main`.
- Describe the workflow change and include the validator result.
- Request a review from one group member.
- Confirm the pull request run starts `test (1.4.0)`, `test (1.4.5)`, and `build`.
- Confirm the pull request run skips `release` and `deploy`.
- Approve and merge the pull request into `main`.

## Deployment approval

- Open the GitHub Actions run created by the merge to `main`.
- Confirm the `test`, `build`, and `release` jobs succeed before the `deploy` job.
- Confirm the `deploy` job waits for review in the `production` environment.
- Open the deployment review, select `production`, and approve the deployment.
- Confirm the deploy job runs the `curl` step successfully.
- Confirm the Render dashboard shows a new deploy event.
- Confirm the workflow log does not display the deploy hook URL.
- Push a small documentation change through a second pull request and merge it.
- Reject the deployment on that second run and confirm no new Render deploy starts.
- Confirm the Render service remains on the previously approved release.

## Required checks and failure debugging

- Open repository Settings, then Branches, then Add branch protection rule.
- Set the branch name pattern to `main`.
- Enable Require a pull request before merging.
- Enable Require status checks to pass before merging.
- Select `test (1.4.0)`, `test (1.4.5)`, and `build`.
- Save the rule.
- Create a temporary branch from `main`.

```bash
git switch main
git pull
git switch -c experiment/break-frontmatter
```

- Open `src/lessons.js` and change the `slice(4, end)` call in `splitFrontmatter` to `slice(5, end)`.

```diff
- return [Bun.YAML.parse(raw.slice(4, end)) ?? {}, raw.slice(end + 5)];
+ return [Bun.YAML.parse(raw.slice(5, end)) ?? {}, raw.slice(end + 5)];
```

- Run the unit tests locally.

```bash
bun test test/unit.test.js
```

- Commit and push the branch, then open a pull request into `main`.

```bash
git add src/lessons.js
git commit -m "Break frontmatter slicing"
git push -u origin experiment/break-frontmatter
```

- Confirm `test (1.4.0)` and `test (1.4.5)` fail and the `build` check is skipped.
- Confirm required checks block the merge button and the `release` and `deploy` jobs do not run.
- Open the failed test job log and read the failing assertion, expected value, received value, and file line.
- Restore the correct slice offset in `src/lessons.js`.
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

- Confirm the new workflow run passes both matrix legs and the build job.
- Confirm the merge button becomes available after the required checks succeed.
- Close the experiment pull request without merging it.

## Pipeline verification

### Triggers and job graph

- Open the Actions tab and run the workflow manually with `workflow_dispatch`.
- Confirm the manual run executes the test matrix and build jobs.
- Confirm the manual run skips the release and deploy jobs because those jobs require a push to `main`.
- Confirm a pull request run executes `test (1.4.0)`, `test (1.4.5)`, and `build`.
- Confirm a push to `main` executes all jobs in order: test matrix, build, release, deploy.
- Confirm the job graph shows `build` waiting for both test legs, `release` waiting for build, and `deploy` waiting for release.

### Cache, matrix, and artifacts

- Open a later test job log and inspect the `Restore Bun install cache` step.
- Confirm the cache key uses the runner OS, the Bun version from the matrix, and the `bun.lock` hash.
- Confirm one Bun version reports a cache restore and another run reports a cache save or restore.
- Confirm the matrix runs `test (1.4.0)` and `test (1.4.5)` in parallel.
- Confirm the matrix uses `fail-fast: false`.
- Download `test-report-1.4.0` and `test-report-1.4.5` from the workflow run artifacts.
- Open both JUnit XML files and confirm they contain test results.
- Download the `lesson-server-image` artifact from the build job.
- Download the release archive from the repository Releases page.

### Image build and token permissions

- Open the build job log and confirm the image builds, the container starts, `/health` returns success, the lesson route returns success, and the non-root user check passes.
- Inspect the workflow permissions and confirm the top-level token has `contents: read`.
- Confirm only the release job has `packages: write`.
- Confirm the release job logs in with `${{ github.token }}` and no personal access token is stored in the repository.
- Confirm the GHCR package lists the full commit SHA tag and the `latest` tag.
- Confirm a pull request run does not push an image and does not publish a release.
- Pull the pushed image by its SHA tag and confirm the image runs as user ID `1000`.

```bash
docker pull ghcr.io/<group>/<repo>:<commit-sha>
docker run --rm ghcr.io/<group>/<repo>:<commit-sha> id -u
```

### Deployment gate and logs

- Confirm the `production` environment lists a required reviewer and restricts deployment branches to `main`.
- Confirm the deploy job references the environment secret `RENDER_DEPLOY_HOOK_URL`.
- Confirm an approved run calls Render and a rejected run does not.
- Confirm the deploy job fail behavior and the `test`, `build`, and `release` jobs remain independent of the Render secret.
- Confirm the workflow logs and uploaded artifacts contain no deploy hook URL.
- Confirm the Render `/health` endpoint returns `{"ok":true}` and a lesson page returns `200`.

```bash
curl -fsS https://<service>.onrender.com/health
curl -o /dev/null -w '%{http_code}\n' https://<service>.onrender.com/lessons/course-overview
```

## Submission

- Fork repository URL, `main` commit SHA, and the `day_two_hw` starter branch used.
- Link to the merged pull request that adds `workflow_dispatch` and the `deploy` job.
- Link to the workflow validator result for the edited workflow.
- Link to the approved deployment run and the rejected deployment run.
- Link to the failing pull request run for the broken frontmatter slice and the green run after the fix.
- Screenshot or log excerpt showing both matrix legs and the cache restore step.
- List of downloaded artifacts and release asset.
- GHCR package URL with the SHA and `latest` tags.
- Render service URL, `/health` output, and lesson page status code.
- Short explanation of triggers, job dependencies, cache keys, artifacts, `GITHUB_TOKEN` permissions, environment secrets, and required checks.
