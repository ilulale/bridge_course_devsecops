---
title: "Registry authentication and automated image builds"
order: 10
---

# Registry authentication and automated image builds

## The workflow token

- GitHub creates a short-lived token for every workflow run.
- The workflow refers to the token as `github.token` or `secrets.GITHUB_TOKEN`.
- The token is scoped to the repository that runs the workflow.
- The token expires when the job finishes.
- A job can read the token through the `${{ github.token }}` expression.
- The workflow does not store the token in the repository.
- The token is available to every step unless a step runs in a separate container with explicit credentials.

## Token permissions

- Workflow permissions control which API scopes the token can use.
- The `permissions` key accepts scope names and access levels.
- Access levels are `read`, `write`, and `none`.
- A top-level `permissions` block applies to every job unless a job overrides it.
- The workflow sets top-level `contents: read` so jobs start with minimal access.
- The `release` job declares `contents: write` and `packages: write`.
- `contents: write` allows the job to create a GitHub release.
- `packages: write` allows the job to push a container image to GitHub Container Registry.
- A missing `packages: write` permission causes the registry push to fail with an authentication or permission error.
- A job that only runs tests needs no `packages` permission.

## Why the workflow token is preferred over a personal token

- A personal access token is created by a person, carries that person's access, and outlives the workflow run.
- A personal access token stored in repository secrets must be rotated manually and can grant access beyond the repository.
- The workflow token is created per run, expires automatically, and is limited to the repository.
- The workflow token's scopes are visible in the workflow file through the `permissions` block.
- A personal token is still useful for manual registry login from a development machine.
- A personal token with `write:packages` is not required in the workflow when `packages: write` is set.

## Registry login from a job

- GitHub Container Registry expects a username and a token.
- The username is the workflow actor, available as `github.actor`.
- The token is the workflow token, available as `github.token`.
- `docker login` reads the password from standard input when `--password-stdin` is passed.
- Passing the token through standard input keeps it out of the process argument list and shell history.
- The step writes the token into an environment variable and pipes it into `docker login`.
- A successful login writes credentials to the Docker configuration on the runner.
- The credentials exist only for the life of the runner.
- The registry host is `ghcr.io`.
- An image on GHCR uses a lowercase repository name, for example `ghcr.io/owner/repository`.

```yaml
      - name: Log in to GHCR
        env:
          REGISTRY: ghcr.io
          GH_TOKEN: ${{ github.token }}
        run: echo "$GH_TOKEN" | docker login "$REGISTRY" -u "${{ github.actor }}" --password-stdin
```

- The `REGISTRY` variable keeps the host name in one place.
- The `GH_TOKEN` variable exposes the token to the step environment without printing it.
- `--password-stdin` reads the token from the pipe.
- The login step runs before the push step in the same job.
- A login failure stops the job before any image is tagged or pushed.

## Building the image once

- The `build` job runs only after every `test` matrix leg succeeds.
- The build job checks out the repository and verifies the downloaded test reports.
- The build job builds one image with the tag `lesson-server:ci`.
- The build job starts a container from that image and checks the health endpoint and a lesson page.
- The build job verifies that the container runs as user ID 1000.
- The build job exports the image to a gzipped tar archive.
- The workflow uploads the tar archive as the `lesson-server-image` artifact.
- The `release` job downloads the artifact instead of rebuilding from source.
- A single build produces the image that is tested, pushed, and attached to the release.
- Rebuilding in the release job would create a second image that was not smoke-tested.

## When the push runs

- The `release` job declares a job condition:

```yaml
    if: github.event_name == 'push' && github.ref == 'refs/heads/main'
```

- A pull request event fails the first condition, so the release job does not run.
- A push to a feature branch fails the second condition, so the release job does not run.
- Only a push to `main` runs the release job.
- The `needs: build` dependency keeps the release job waiting for the build job.
- A failed test or failed build leaves the release job skipped.
- Pull requests still run the full test matrix and image build.
- Pull requests do not push an image or create a release.

## Image tags

- The image is tagged with the full commit SHA.
- The image is also tagged with `latest`.
- The SHA tag identifies the exact commit that produced the image.
- The `latest` tag moves to the newest image pushed from `main`.
- Tagging both lets a consumer choose between an immutable reference and the newest build.
- The `IMAGE` value is built from `github.repository`, for example `ghcr.io/owner/repository`.
- The `${IMAGE,,}` expansion converts the repository name to lowercase before tagging.

```yaml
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
```

- The `IMAGE` variable supplies the registry host and repository path.
- The `TAG` variable supplies the full commit SHA.
- The first `docker tag` gives the loaded image its immutable SHA reference.
- The second `docker tag` gives the same image the moving `latest` reference.
- Each `docker push` uploads the layers and manifest for one tag.
- The second push reuses layers already uploaded by the first push.

## Registry verification

- Open the repository page and select the Packages section.
- Confirm the package contains the SHA tag and the `latest` tag.
- Select the SHA tag and confirm the digest matches the pushed image.
- Pull the SHA tag on a machine with registry access.
- Run the container and request `/health` to confirm the published image starts.
- Confirm the package is linked to the repository so future workflow runs can push.
- An unlinked package produces a `denied` error after layer upload.
- To fix an unlinked package, open the package settings and add the repository under Manage Actions access with write access.

```bash
docker pull ghcr.io/<owner>/<repository>:<commit-sha>
docker run --rm -p 3000:3000 ghcr.io/<owner>/<repository>:<commit-sha>
curl -fsS http://127.0.0.1:3000/health
```

- Replace `<owner>`, `<repository>`, and `<commit-sha>` with values from the workflow run.
- The pull command verifies registry authentication and package visibility from the development machine.
- The run command verifies that the published image has a working process and health check.

## Workflow excerpts

- The [token login and image push in the CI workflow](/cases/token-login-and-push) page walks through the release job permissions, login step, tag commands, and verification checks from `.github/workflows/ci.yml`.
- The `release` job includes the `packages: write` permission, the registry login, and the tag and push commands shown above.
- The `build` job exports and uploads the image that the release job later loads.
