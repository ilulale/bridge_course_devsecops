---
title: "Token login and image push in the CI workflow"
order: 11
back: /lessons/token-auth-and-automated-docker-builds
---

# Token login and image push in the CI workflow

- The `release` job runs only on a push to `main`.
- The job receives a `GITHUB_TOKEN` scoped to the repository.
- The job declares `contents: write` and `packages: write` for its own steps.
- Pull request runs download no image artifact and push no image.
- The image built and smoke-tested in the `build` job is passed to the release job as an artifact.
- The release job loads the image, logs in to GHCR, tags it twice, and pushes both tags.

## Release job condition and permissions

```yaml
  release:
    if: github.event_name == 'push' && github.ref == 'refs/heads/main'
    needs: [build, security]
    runs-on: ubuntu-latest
    permissions:
      contents: write
      packages: write
    steps:
```

- The `if` condition requires both a push event and the `main` branch.
- A pull request event or a push to another branch skips the job.
- `needs: [build, security]` makes the job wait for the build job and every security matrix leg to succeed.
- `permissions` applies only to this job and overrides the top-level `contents: read`.
- `contents: write` lets the job create a release.
- `packages: write` lets the job push to GitHub Container Registry.

## Logging in to GHCR

```yaml
      - name: Log in to GHCR
        env:
          REGISTRY: ghcr.io
          GH_TOKEN: ${{ github.token }}
        run: echo "$GH_TOKEN" | docker login "$REGISTRY" -u "${{ github.actor }}" --password-stdin
```

- The `GH_TOKEN` environment variable receives the workflow token.
- The token value is not written into the workflow file.
- `docker login` receives the password over standard input because `--password-stdin` is present.
- The username is the workflow actor.
- A wrong token, missing permission, or expired credential makes this step exit non-zero.
- The job stops at the login step when authentication fails.

## Pushing the image tags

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

- The image is loaded from the `lesson-server-image` artifact before this step.
- `IMAGE` points at the GHCR repository for the current GitHub repository.
- `${IMAGE,,}` converts the repository path to lowercase because GHCR image references are lowercase.
- The commit SHA tag is immutable for that commit.
- The `latest` tag moves on each push to `main`.
- Two `docker push` commands publish both tags for the same image.
- A push error exits non-zero and blocks the release step.

## Registry access failure

- A push can upload layers and still fail with `denied` when an existing package is not linked to the repository.
- The package settings control which repositories may publish to the package.
- Add the repository under Manage Actions access with write permission to link an existing package.
- Deleting the package lets the workflow token recreate it under the same repository.

## Registry checks after the run

- Open the repository Packages page and select the package.
- Confirm both the full commit SHA tag and the `latest` tag are present.
- Select the SHA tag and copy the digest for the release check.
- Pull the SHA tag on a machine with registry access.
- Start the container and request `/health`.
