---
title: "Registry login and the first image push"
order: 4
---

# Registry login and the first image push

## Environment and authentication checks

- Run `docker info` to confirm the CLI reaches the Docker daemon.
- Run `docker run --rm hello-world` to confirm the daemon can pull and start a container.
- Run `ssh -T git@github.com` to confirm SSH access to GitHub.
- Switch to GitHub Codespaces when the host blocks Docker or Git configuration.

### Docker daemon permissions

The error `permission denied while trying to connect to the Docker daemon socket` means the current user cannot access `/var/run/docker.sock`.

```bash
getent group docker
sudo usermod -aG docker "$USER"
newgrp docker
docker info
```

- `getent group docker` shows whether the docker group exists on the host.
- `usermod` adds the user to the docker group.
- A new login session or `newgrp docker` applies the group membership to the current shell.
- `sudo docker` works around a group misconfiguration during diagnosis. It does not fix the permission setup.
- Rootless Docker or GitHub Codespaces avoids the socket permission issue entirely.

### Git authentication

SSH authentication uses a key pair registered with the GitHub account.

```bash
ssh -T git@github.com
```

- A successful check prints `Hi <user>! You've successfully authenticated, but GitHub does not provide shell access`.
- `Permission denied (publickey)` means the key is missing from the agent or the account. Check `ssh-add -l` and the registered SSH keys.
- HTTPS authentication uses a personal access token in place of the account password.
- `remote: Support for password authentication was removed` means Git attempted an account password over HTTPS. Use an SSH key or a PAT.
- `gh auth login` configures GitHub CLI authentication and the Git credential helper for HTTPS.
- GitHub Codespaces provides GitHub authentication and a Docker daemon without local setup.

## GitHub Container Registry

GitHub Container Registry stores OCI container images under the `ghcr.io` hostname.

- Image references follow `ghcr.io/<owner>/<repo>:<tag>`.
- The owner and repository path must use lowercase letters.
- A tag is a movable name that points at a manifest digest.
- A package created by a push starts private unless the package visibility changes.

### Personal access token

- Open GitHub account settings, then Developer settings, then Personal access tokens.
- Create a classic token with `write:packages` for pushes and `read:packages` for pulls.
- Select the `repo` scope when the package links to a private repository.
- Authorize the token for the organization when organization single sign-on is enabled.
- Treat the token as a password. Do not commit it or place it in a Dockerfile.

### Docker login

```bash
read -rs GHCR_PAT
echo "$GHCR_PAT" | docker login ghcr.io -u <github-username> --password-stdin
unset GHCR_PAT
```

- `read -rs` reads the token without echoing it or adding it to shell history.
- `--password-stdin` passes the token over standard input. It avoids a token in the process argument list.
- `<github-username>` is the GitHub account name, not the email address.
- A successful login prints `Login Succeeded`.
- Docker writes the credential to `~/.docker/config.json` or to the configured credential helper.
- `docker logout ghcr.io` removes the stored credential for `ghcr.io`.

## Tagging and pushing

Build the local image before tagging it for the registry.

```bash
TAG="$(git rev-parse --short HEAD)"
IMAGE="ghcr.io/<owner>/<repo>"

docker build -t lesson-server:local .
docker tag lesson-server:local "$IMAGE:$TAG"
docker tag lesson-server:local "$IMAGE:dev"
docker push "$IMAGE:$TAG"
docker push "$IMAGE:dev"
```

- `docker tag` creates a new name that points at the same local image id.
- The commit SHA tag identifies the exact source revision.
- The `dev` tag is movable and can point at a newer commit later.
- `docker push` uploads missing layers and then the manifest.
- Pushing two tags from one image reuses the uploaded layers.
- The first push creates the package in the repository namespace and links it when the package name matches the repository name.
- The registry package settings page shows the package, tags, digests, and visibility.

## Verifying the pushed image

```bash
docker manifest inspect "$IMAGE:$TAG" > /dev/null
docker pull "$IMAGE:$TAG"
docker image inspect --format '{{index .RepoDigests 0}}' "$IMAGE:$TAG"
docker run --rm -p 127.0.0.1:3000:3000 "$IMAGE:$TAG"
curl http://127.0.0.1:3000/health
```

- `docker manifest inspect` confirms the tag exists in the registry.
- `docker pull` downloads the pushed image from the registry.
- `RepoDigests` prints the immutable digest, such as `ghcr.io/<owner>/<repo>@sha256:<digest>`.
- The container check confirms the registry image starts and serves `/health`.
- The same digest can be pulled by another group member after `docker login ghcr.io`.

## Add the registry push to the CI workflow

The workflow in [`.github/workflows/ci.yml`](https://github.com/ilulale/bridge_course_devsecops/blob/main/.github/workflows/ci.yml) runs tests, builds the image, and publishes on a push to `main`. Extend its `release` job with the registry steps.

- The `release` job already runs only on a push to `main` and downloads the image archive from the `build` job.
- The registry push runs in that job after the archive loads.
- A pull request stops after the `build` job and never publishes to GHCR.

### Permissions

Add `packages: write` next to `contents: write` on the `release` job.

```yaml
    permissions:
      contents: write
      packages: write
```

- The job-level `permissions` block replaces the workflow default for that job.
- `contents: write` lets the job create a GitHub release.
- `packages: write` lets `GITHUB_TOKEN` push to GHCR.
- `GITHUB_TOKEN` replaces the manual PAT. The token expires when the job ends and is not stored in the repository.

### Load and log in

Add the load and login steps after the `Download image artifact` step.

```yaml
      - name: Load image
        run: docker load -i "lesson-server-${GITHUB_SHA}.tar.gz"
      - name: Log in to GHCR
        env:
          REGISTRY: ghcr.io
          GH_TOKEN: ${{ github.token }}
        run: echo "$GH_TOKEN" | docker login "$REGISTRY" -u "${{ github.actor }}" --password-stdin
```

- `docker load` restores the image as `lesson-server:ci` from the archive fetched by the download step.
- `docker login` uses `github.actor` as the username and reads the token from standard input.
- `GH_TOKEN` receives `github.token`, which has the job `packages: write` permission.

### Tag and push

Add the tag and push step after the login step.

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

- `IMAGE="${IMAGE,,}"` lowercases the owner and repository name because GHCR image paths must be lowercase.
- The full commit SHA tag identifies one commit and stays fixed.
- The `latest` tag moves to the newest push on `main`.
- Both tags point at the same image layers, so the second push uploads only metadata.
- The image package appears under the repository Packages page after the first successful run.

### Existing package access

- A package pushed manually with a PAT is not automatically linked to the repository.
- The first workflow push to an unlinked package fails after layer upload with `error from registry: denied`.
- Open the package page, then Package settings, then Manage Actions access, then Add repository.
- Select the repository and assign the Write role.
- Deleting the existing package also lets the workflow create and link a new package with `GITHUB_TOKEN`.

## Common errors

| Error | Cause | Resolution |
|---|---|---|
| `permission denied while trying to connect to the Docker daemon socket` | The user is not in the docker group or the daemon is stopped | Add the user to the docker group or start the daemon |
| `remote: Support for password authentication was removed` | Git used an account password over HTTPS | Use an SSH key or a PAT |
| `Permission denied (publickey)` | The SSH key is not loaded or not registered | Load the key with `ssh-add` and register it on GitHub |
| `unauthorized` | The PAT is missing, expired, or invalid | Login again with a fresh PAT |
| `denied: requested access to the resource is denied` | The token lacks `write:packages`, the username is wrong, or the namespace is wrong | Check the login user, token scope, and lowercase image path |
| `invalid reference format` | The image name contains uppercase letters or invalid characters | Use lowercase `ghcr.io/<owner>/<repo>:<tag>` |
| `manifest unknown` on pull | The tag does not exist or the package is private without a login | Check the tag and run `docker login ghcr.io` |
| `failed to authorize` with HTTP 403 | The organization requires SSO authorization for the PAT | Authorize the token for the organization |
| `error from registry: denied` after layers upload | The existing package is not linked to the repository or lacks Actions write access | Add the repository under Package settings, Manage Actions access with Write role, or delete the package and let the workflow recreate it |

## Local readiness checks

```bash
docker build -t lesson-server:local .
bun test
docker run --rm lesson-server:local id -u
docker image inspect --format '{{.Config.User}}' lesson-server:local
```

- A clean `docker build` confirms the Dockerfile still builds from the current tree.
- A passing `bun test` confirms the unit and route tests pass before the image push.
- `id -u` prints `1000` for the non-root `bun` user in the reference image.
- `docker image inspect` prints the configured `USER` value from the image metadata.
