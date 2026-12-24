---
title: "Secrets, environments, and approval gates"
order: 11
---

# Secrets, environments, and approval gates

## Repository secrets

- A repository secret is an encrypted value stored in repository settings under Secrets and variables, then Actions.
- GitHub stores the value encrypted and exposes it only to workflow runs that reference it.
- A workflow reads a secret through the `secrets` context, for example `${{ secrets.DEPLOY_TOKEN }}`.
- The value is injected into a step environment or a command only when the workflow requests it.
- A secret name uses uppercase letters, digits, and underscores.
- A secret value is not printed in the workflow file and is not committed to the repository.
- Repository secrets are available to every job that has access to the repository.
- Secrets are not passed to workflows triggered by pull requests from forks by default.
- A secret is intended for credentials, tokens, and connection values that must not appear in source.

```yaml
      - name: Deploy
        env:
          DEPLOY_TOKEN: ${{ secrets.DEPLOY_TOKEN }}
        run: ./scripts/deploy.sh
```

- The `env` key assigns the secret to a step environment variable.
- The step script reads the environment variable instead of receiving the secret in its arguments.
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
    needs: release
    runs-on: ubuntu-latest
    environment:
      name: production
    steps:
      - name: Deploy
        env:
          DEPLOY_TOKEN: ${{ secrets.DEPLOY_TOKEN }}
        run: ./scripts/deploy.sh
```

- The `environment` name selects the protected environment and its secrets.
- The `needs` dependency keeps the deploy job behind the release job.
- The deploy job runs only after the release job succeeds.
- A job without an `environment` key does not wait for environment reviewers.

## Manual approval gates

- A required reviewer rule on an environment pauses any job that targets that environment.
- The workflow run shows the job as waiting for review.
- A configured reviewer approves or rejects the deployment.
- Approval allows the job to continue and exposes the environment secrets for its steps.
- Rejection stops the job before the deployment step runs.
- Approval applies to the job for the current run, not to future runs.
- The reviewer must have access to the repository and be listed in the environment protection rules.
- Required reviewers protect a deployment without changing the test, build, or release jobs.
- A deploy job that does not use an environment bypasses the approval gate.

## Deployment job configuration

- The deployment job runs after the release job that pushes the image.
- The job passes the image reference and deployment credentials through environment variables.
- A simulated deployment uses `curl` against a webhook URL stored as a secret.
- The webhook receives the image name and commit SHA as form fields.
- A real deployment adapter uses the same secret injection pattern with a provider command or webhook.

```yaml
  deploy:
    needs: release
    runs-on: ubuntu-latest
    environment:
      name: production
    permissions:
      contents: read
    steps:
      - name: Deploy release
        env:
          DEPLOY_WEBHOOK_URL: ${{ secrets.DEPLOY_WEBHOOK_URL }}
          DEPLOY_TOKEN: ${{ secrets.DEPLOY_TOKEN }}
          IMAGE: ghcr.io/${{ github.repository }}:${{ github.sha }}
        run: |
          curl -fsS -X POST "$DEPLOY_WEBHOOK_URL" \
            -H "Authorization: Bearer $DEPLOY_TOKEN" \
            --data-urlencode "image=$IMAGE"
```

- `permissions: contents: read` gives the deploy job only the repository access it needs.
- `DEPLOY_WEBHOOK_URL` and `DEPLOY_TOKEN` are environment secrets for `production`.
- `IMAGE` combines the registry path, repository, and commit SHA into one image reference.
- `curl -fsS` fails the step on an HTTP error response.
- The workflow file contains secret references, not secret values.

## Log masking and secret handling

- GitHub replaces exact secret values with `***` in workflow logs.
- Masking applies to the exact string. Encoded, transformed, or partial values may appear in logs.
- A secret printed with surrounding text is still masked when the exact value appears.
- A command that writes a secret to a file in the workspace can leak the value through an uploaded artifact.
- A secret must not be written into test reports, build artifacts, or release assets.
- Third-party actions receive secret values only when the workflow passes them into that step.
- `--password-stdin` or an environment variable avoids placing a credential in command arguments.
- Rotating a leaked secret invalidates the old credential and requires updating the secret value.

## Deployment approval flow

- A push to `main` runs the test matrix, then the build job, then the release job.
- The release job pushes the image to GHCR and publishes the release.
- The deploy job starts only after the release job succeeds.
- The deploy job enters the `production` environment and waits for a required reviewer.
- The reviewer opens the workflow run and approves the deployment.
- Approval starts the deploy step with the production secret values.
- Rejection ends the job without calling the deployment webhook.
- A pull request run never reaches the deploy job because the release job is skipped.

## Verifying the approval gate

- Configure the `production` environment with at least one required reviewer.
- Restrict deployment branches to `main`.
- Add `DEPLOY_WEBHOOK_URL` and `DEPLOY_TOKEN` as environment secrets.
- Push a commit to `main` and open the workflow run.
- Confirm the deploy job waits for review after the release job succeeds.
- Approve the deployment and confirm the deploy step calls the webhook.
- Reject a later deployment and confirm the deploy step does not run.
- Confirm the deployment log shows `***` in place of the secret values.
