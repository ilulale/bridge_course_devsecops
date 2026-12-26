---
title: "Day 2 homework: Render deployment and approval gate"
order: 13
---

# Day 2 homework: Render deployment and approval gate

## How Render deployment works

- GitHub Actions builds the container image and pushes it to GitHub Container Registry during the `release` job.
- A Render web service runs the application from that published image.
- Render exposes the service on an HTTPS URL and routes traffic to the container port from the `PORT` environment variable.
- Render checks the `/health` endpoint before marking a deploy healthy.
- Render provides a deploy hook URL that starts a new deploy when it receives a `POST` request.
- The deploy hook URL is a secret because any request to it starts a deployment.
- A GitHub environment adds protection rules and environment secrets to the deploy job.
- Required reviewers pause the deploy job until a reviewer approves or rejects it.
- The deploy job reads the environment secret only after approval and calls the Render deploy hook.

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
- It does not contain the `deploy` job, the `production` environment, or Render configuration.
- The push to `main` runs the `test`, `build`, and `release` jobs and publishes `ghcr.io/<group>/<repo>:latest` and the commit SHA tag.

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

## Deploy job

- Create a feature branch from `main`.

```bash
git switch -c feature/day2-render-deploy
```

- Open `.github/workflows/ci.yml`.
- Add a `deploy` job after `release`.
- Make the job run only on a push to `main` and depend on `release` with `needs: release`.
- Assign the `production` environment to the job with `environment: production`.
- Limit the job token with `permissions: contents: read`.
- Add a step that reads `${{ secrets.RENDER_DEPLOY_HOOK_URL }}` into an environment variable.
- Call the deploy hook with `curl -fsS -X POST "$RENDER_DEPLOY_HOOK_URL" > /dev/null`.
- Keep the secret out of the workflow file and out of direct command arguments.
- Use the job structure from [Secrets, environments, and Render deployment](/lessons/secrets-and-environments).
- Commit the workflow change with a short imperative message.

```bash
git add .github/workflows/ci.yml
git commit -m "Add Render deploy job to CI"
git push -u origin feature/day2-render-deploy
```

- Open a pull request from `feature/day2-render-deploy` into `main`.
- Describe the deploy job change and list the workflow validator result.
- Request a review from one group member.
- Approve and merge the pull request into `main`.

## Deployment approval

- Open the GitHub Actions run created by the merge to `main`.
- Confirm the `test`, `build`, and `release` jobs succeed before the `deploy` job.
- Confirm the `deploy` job waits for review in the `production` environment.
- Open the deployment review, select `production`, and approve the deployment.
- Confirm the deploy job runs the `curl` step successfully.
- Confirm the Render dashboard shows a new deploy event.
- Reject a later deployment from another push to `main` and confirm no new Render deploy starts.

## Verification

- The fork has a `production` environment with required reviewers and a `main` branch rule.
- The environment stores `RENDER_DEPLOY_HOOK_URL` as an environment secret.
- The `deploy` job uses `environment: production`, `needs: release`, and `permissions: contents: read`.
- A workflow run on `main` passes `test`, `build`, and `release`, then pauses on `deploy` for approval.
- Approval triggers a Render deploy and the Render service becomes healthy.
- The Render service URL returns `{"ok":true}` on `/health` and `200` on a lesson page.
- A rejected deployment leaves the Render service on the previous release.
- The workflow log replaces the deploy hook URL with `***`.

```bash
curl -fsS https://<service>.onrender.com/health
curl -o /dev/null -w '%{http_code}\n' https://<service>.onrender.com/lessons/course-overview
```

## Submission

- Fork repository URL and the `main` branch commit SHA.
- Link to the merged pull request that adds the `deploy` job.
- Link to the approved workflow run and the rejected workflow run.
- Render service URL and the output of the `/health` request.
- Screenshot or text output showing the Render deploy event.
- Short explanation of why the deploy job waits for review and why the deploy hook URL is an environment secret.
