---
title: "Secrets, environments, and Render deployment"
order: 11
---

# Secrets, environments, and Render deployment

## Repository secrets

- A repository secret is an encrypted value stored in repository settings under Secrets and variables, then Actions.
- GitHub stores the value encrypted and exposes it only to workflow runs that reference it.
- A workflow reads a secret through the `secrets` context, for example `${{ secrets.RENDER_DEPLOY_HOOK_URL }}`.
- The value is injected into a step environment or a command only when the workflow requests it.
- A secret name uses uppercase letters, digits, and underscores.
- A secret value is not printed in the workflow file and is not committed to the repository.
- Repository secrets are available to every job that has access to the repository.
- Secrets are not passed to workflows triggered by pull requests from forks by default.
- A secret is intended for credentials, tokens, and webhook URLs that must not appear in source.
- A deployment credential belongs in an environment secret so only deployment jobs can read it.

```yaml
      - name: Trigger Render deploy
        env:
          RENDER_DEPLOY_HOOK_URL: ${{ secrets.RENDER_DEPLOY_HOOK_URL }}
        run: curl -fsS -X POST "$RENDER_DEPLOY_HOOK_URL" > /dev/null
```

- The `env` key assigns the secret to a step environment variable.
- The command reads the environment variable instead of embedding the URL in the workflow file.
- A secret passed directly in a `run` command is visible in the workflow file and may be expanded into logs.

## Environment secrets and isolation

- A deployment environment is a named target such as `staging` or `production`.
- An environment can hold its own secrets under Settings, Environments.
- Environment secrets are exposed only to jobs that name that environment.
- A job selects an environment with the `environment` key.
- When a repository secret and an environment secret share a name, the environment secret takes precedence for jobs in that environment.
- Environment isolation keeps staging credentials out of production jobs and production credentials out of pull request jobs.
- A production environment can require reviewers, restrict deployment branches, and add a wait timer.
- A deployment branch rule limits which branches may deploy to the environment.
- The environment must exist in repository settings before protection rules apply.

```yaml
  deploy:
    if: github.event_name == 'push' && github.ref == 'refs/heads/main'
    needs: release
    runs-on: ubuntu-latest
    environment:
      name: production
    permissions:
      contents: read
    steps:
      - name: Trigger Render deploy
        env:
          RENDER_DEPLOY_HOOK_URL: ${{ secrets.RENDER_DEPLOY_HOOK_URL }}
        run: curl -fsS -X POST "$RENDER_DEPLOY_HOOK_URL" > /dev/null
```

- The `environment` name selects the protected environment and its secrets.
- The `needs` dependency keeps the deploy job behind the release job.
- The deploy job runs only after a push to `main` and a successful release job.
- A job without an `environment` key does not wait for environment reviewers.

## Manual approval gates

- A required reviewer rule on an environment pauses any job that targets that environment.
- The workflow run shows the deploy job as waiting for review.
- A configured reviewer approves or rejects the deployment.
- Approval allows the job to continue and exposes the environment secrets for its steps.
- Rejection stops the job before the Render deploy hook runs.
- Approval applies to the job for the current run, not to future runs.
- The reviewer must have access to the repository and be listed in the environment protection rules.
- Required reviewers protect the deployment without changing the test, build, or release jobs.
- A deploy job that does not use an environment bypasses the approval gate.

## Render service configuration

- Render hosts the lesson server as a free web service.
- The service uses the Existing Image source option.
- The image URL points at the GHCR repository with the `latest` tag, for example `ghcr.io/owner/repository:latest`.
- The release job pushes `latest` before the deploy job triggers Render.
- The release job also pushes the full commit SHA tag for audits and immutable pulls.
- The Render deploy hook triggers the configured service and does not accept a different image tag.
- A public GHCR package lets Render pull the image without registry credentials.
- A private GHCR package requires registry credentials in the Render service settings.
- Render assigns the service a `PORT` environment variable and expects the process to listen on `0.0.0.0`.
- The server reads `PORT` and defaults to 3000 when the variable is unset.
- The container health check reads `PORT` and defaults to 3000 when the variable is unset.
- The Render health check path is `/health`.
- The free instance spins down after 15 minutes without traffic and starts again on the next request.
- A free workspace provides 750 instance hours per month.
- One free service per group keeps usage inside the monthly allowance.

## Deployment job configuration

- The deploy job runs after the release job that pushes the image to GHCR.
- The release job runs only on a push to `main`.
- The deploy job repeats the push and branch condition so the deployed ref is explicit.
- The deploy job uses the `production` environment and its approval rules.
- The job needs no repository checkout because it only calls the Render deploy hook.
- The job requests `contents: read` and no package write permission.
- The Render deploy hook URL is the only credential needed for the deploy step.
- Render requires no custom authentication header for the deploy hook.
- The deploy hook URL is secret because anyone with the URL can trigger a deploy.

```yaml
  deploy:
    if: github.event_name == 'push' && github.ref == 'refs/heads/main'
    needs: release
    runs-on: ubuntu-latest
    environment:
      name: production
    permissions:
      contents: read
    steps:
      - name: Trigger Render deploy
        env:
          RENDER_DEPLOY_HOOK_URL: ${{ secrets.RENDER_DEPLOY_HOOK_URL }}
        run: curl -fsS -X POST "$RENDER_DEPLOY_HOOK_URL" > /dev/null
```

- `needs: release` makes the deploy job wait for a successful image push and release.
- `environment: production` pauses the job for required reviewers and provides the environment secret.
- `permissions: contents: read` limits the workflow token for the deploy job.
- `curl -fsS` fails the step on an HTTP error and suppresses normal response output.
- `> /dev/null` discards the deploy hook response body.

## Render deploy hook

- The deploy hook URL is available in the Render service under Settings, Deploy Hook.
- A `POST` request to the deploy hook URL triggers a new deploy of the configured image.
- The Render service pulls the configured image tag when the deploy starts.
- The service starts the container with the assigned `PORT` variable.
- Render routes public HTTPS traffic to the listening port.
- A successful deploy serves the app at the `onrender.com` URL or a custom domain.
- A failed health check keeps the previous version active and marks the deploy as failed.
- A failed curl exits non-zero and marks the deploy job as failed.

## Log masking and secret handling

- GitHub replaces exact secret values with `***` in workflow logs.
- Masking applies to the exact string. Encoded, transformed, or partial values may appear in logs.
- A secret printed with surrounding text is still masked when the exact value appears.
- A command that writes a secret to a file in the workspace can leak the value through an uploaded artifact.
- A secret must not be written into test reports, build artifacts, or release assets.
- The Render deploy hook URL must not appear in shell tracing, debug output, or artifacts.
- A third-party action receives secret values only when the workflow passes them into that step.
- `curl` output is discarded so the deploy hook response does not add noise to the log.

## Deployment approval flow

- A push to `main` runs the test matrix, then the build job, then the release job.
- The release job pushes the image to GHCR with the commit SHA and `latest` tags and publishes the GitHub release.
- The deploy job starts only after the release job succeeds.
- The deploy job enters the `production` environment and waits for a required reviewer.
- The reviewer opens the workflow run and approves the deployment.
- Approval runs the curl step with the Render deploy hook URL.
- Render pulls `ghcr.io/owner/repository:latest` and starts a new instance.
- Rejection ends the job without calling the deploy hook.
- A pull request run never reaches the deploy job because the release job is skipped.

## Verifying the deployment gate

- Create the `production` environment in repository settings.
- Add at least one required reviewer to `production` and restrict deployment branches to `main`.
- Store `RENDER_DEPLOY_HOOK_URL` as an environment secret for `production`.
- Create the Render web service from the GHCR `latest` image and set the health check path to `/health`.
- Push a commit to `main` and open the workflow run.
- Confirm the deploy job waits for review after the release job succeeds.
- Approve the deployment and confirm the deploy job calls the Render hook.
- Confirm the Render dashboard shows a new deploy from the pushed image.
- Request `/health` on the Render service URL and confirm the response is `{"ok":true}`.
- Reject a later deployment and confirm the deploy job ends without triggering Render.
- Confirm the deploy job log shows `***` in place of the deploy hook URL.
