---
title: "Day 1 homework: first pull request and image push"
order: 5
---

# Day 1 homework: first pull request and image push

## Starting repository

- Fork the [bridge_course_devsecops](https://github.com/ilulale/bridge_course_devsecops) repository into the group account.
- Keep the fork under one shared group repository and add every member as a collaborator with write access.
- Clone the fork on each machine.
- Check out the `day_one_hw` branch.

```bash
git clone git@github.com:<group>/<repo>.git
cd <repo>
git switch day_one_hw
```

The `day_one_hw` branch contains the application, lessons, and tests. It does not contain `Dockerfile` or `.dockerignore`.

## Required changes

- Create a feature branch from `day_one_hw`.

```bash
git switch -c feature/day1-image
```

- Write a root `Dockerfile` that follows the container image requirements in [Containers, images, and Dockerfiles](/lessons/containers-and-images).
- Use a pinned base image version tag such as `oven/bun:1.4.5-alpine`.
- Install production dependencies in a build stage and copy them into a clean runtime stage.
- Run the process as the non-root `bun` user.
- Listen on `0.0.0.0` and expose port `3000`.
- Add a `HEALTHCHECK` that requests `http://127.0.0.1:3000/health`.
- Use exec form for `CMD`.
- Write a root `.dockerignore` that excludes `.git`, `node_modules`, `.env` files, `data/`, and log files.
- Run `bun install --frozen-lockfile` and `bun test` locally. Both commands must pass.
- Commit `Dockerfile` and `.dockerignore` with a short imperative message.

```bash
bun install --frozen-lockfile
bun test
git add Dockerfile .dockerignore
git commit -m "Add Day 1 container image"
git push -u origin feature/day1-image
```

## Pull request

- Open a pull request in the group fork from `feature/day1-image` into `day_one_hw`.
- Describe what changed and list the local test command and its result.
- Request a review from one group member.
- Review the diff against the requirements and the guidance in [Branching, pull requests, and a protected main](/lessons/git-workflows).
- Approve the pull request after confirming the tests pass and the Dockerfile meets the image requirements.
- Merge the pull request into `day_one_hw`.

- Optionally enable branch protection on `day_one_hw` or `main` in the group fork. Require a pull request and one approval, and block direct pushes.

## Manual image push

- Update the local `day_one_hw` branch after the merge.

```bash
git switch day_one_hw
git pull
```

- Create a classic personal access token with `write:packages` and `read:packages`.
- Keep the token out of shell history and out of committed files.
- Authenticate the Docker CLI to `ghcr.io` through standard input.

```bash
read -rs GHCR_PAT
printf '%s' "$GHCR_PAT" | docker login ghcr.io -u <github-username> --password-stdin
unset GHCR_PAT
```

- Build the image from the root `Dockerfile`.
- Tag the image with the full commit SHA and with `day1`.
- Use the lowercase fork owner and repository name in the image path.
- Push both tags to `ghcr.io/<group>/<repo>`.

```bash
git rev-parse HEAD
docker build -t lesson-server:day1 .
docker tag lesson-server:day1 ghcr.io/<group>/<repo>:<commit-sha>
docker tag lesson-server:day1 ghcr.io/<group>/<repo>:day1
docker push ghcr.io/<group>/<repo>:<commit-sha>
docker push ghcr.io/<group>/<repo>:day1
```

## Verification

- A fresh machine can pull the pushed tag after `docker login ghcr.io`.
- The image reports uid `1000` for the non-root user.
- A container from the pushed image answers `200` on `/health` and serves a lesson page.
- The commit SHA tag resolves to the pushed image digest under Packages.
- The merged pull request shows the review approval.

```bash
docker pull ghcr.io/<group>/<repo>:<commit-sha>
docker run --rm ghcr.io/<group>/<repo>:<commit-sha> id -u
docker run -d --name lesson-test -p 3000:3000 ghcr.io/<group>/<repo>:<commit-sha>
curl -i http://127.0.0.1:3000/health
curl -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3000/lessons/course-overview
docker rm -f lesson-test
docker inspect --format '{{index .RepoDigests 0}}' ghcr.io/<group>/<repo>:<commit-sha>
```

## Submission

- Fork repository URL and the `day_one_hw` branch.
- Link to the approved and merged pull request.
- Output of `bun test` and its exit code.
- Full image name and digest of the pushed image.
- Command output showing the container health check and non-root user check.
