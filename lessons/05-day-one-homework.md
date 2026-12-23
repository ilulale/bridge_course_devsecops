---
title: "Day 1 homework: repository setup and first image"
order: 5
---

# Day 1 homework: repository setup and first image

## Starting repository

- Fork the [bridge_course_devsecops](https://github.com/ilulale/bridge_course_devsecops) repository.
- Select the `day_one_hw` branch and create one shared group repository from it.
- Add every member as a collaborator with write access.
- Clone the shared repository on each machine.
- Confirm every member can push a branch before starting the tasks.

The `day_one_hw` branch contains the application, lessons, and tests. It does not contain `Dockerfile`, `.dockerignore`, or `.github/workflows/ci.yml`.

## Required repository state

| Requirement | Finish state | Reference |
| --- | --- | --- |
| Protected `main` | Pull request and one approval required, direct pushes blocked | [Branching, pull requests, and a protected main](/lessons/git-workflows) |
| Container image | Root `Dockerfile` builds and runs the server | [Containers, images, and Dockerfiles](/lessons/containers-and-images) |
| Build context | `.dockerignore` excludes local state and secrets | [Containers, images, and Dockerfiles](/lessons/containers-and-images) |
| Local tests | `bun install --frozen-lockfile` and `bun test` pass | [Continuous integration, delivery, and deployment](/lessons/cicd-concepts) |
| Registry login | Docker CLI authenticates to `ghcr.io` with a token that has `write:packages` | [Registry login and the first image push](/lessons/registry-and-first-push) |
| Pushed image | A tagged image is visible under the group package in `ghcr.io` | [Registry login and the first image push](/lessons/registry-and-first-push) |

## Container image requirements

- Use a pinned base image version tag such as `oven/bun:1.4.5-alpine`.
- Install production dependencies in a build stage and copy them into a clean runtime stage.
- Run the process as the non-root `bun` user.
- Listen on `0.0.0.0` and expose port `3000`.
- Add a `HEALTHCHECK` that requests `http://127.0.0.1:3000/health`.
- Use exec form for `CMD`.
- Commit `Dockerfile` and `.dockerignore` to the repository.

## Build context requirements

- Exclude `.git`, `node_modules`, `.env` files, `data/`, and log files in `.dockerignore`.
- Keep the lockfile and `package.json` in the context so the dependency stage can install from them.
- Verify the build works after the ignore file is in place.

```bash
docker build -t lesson-server:day1 .
```

## Local test run

- Install dependencies from the lockfile with `bun install --frozen-lockfile`.
- Run `bun test`.
- Confirm the command exits with code `0` and every test passes.

```bash
bun install --frozen-lockfile
bun test
echo $?
```

## Registry login

- Create a classic personal access token with `write:packages` and `read:packages`.
- Keep the token out of shell history and out of committed files.
- Pass the token to `docker login` through standard input.

```bash
export CR_PAT=<token>
printf '%s' "$CR_PAT" | docker login ghcr.io -u <github-username> --password-stdin
```

- Use the lowercase repository owner in the image path. GHCR rejects uppercase path segments.

## Manual image build and push

- Build the image from the root `Dockerfile`.
- Tag it with the full commit SHA and with `day1`.
- Push both tags to `ghcr.io/<owner>/<repo>`.
- Record the full commit SHA with `git rev-parse HEAD`.

```bash
git rev-parse HEAD
docker build -t lesson-server:day1 .
docker tag lesson-server:day1 ghcr.io/<owner>/<repo>:<commit-sha>
docker tag lesson-server:day1 ghcr.io/<owner>/<repo>:day1
docker push ghcr.io/<owner>/<repo>:<commit-sha>
docker push ghcr.io/<owner>/<repo>:day1
```

## Verification

- A fresh machine can pull the pushed tag with `docker login ghcr.io` first.
- The image reports the non-root user as uid `1000`.
- A container started from the image answers `200` on `/health` and serves a lesson page.
- The commit SHA tag resolves to the pushed image digest under Packages.
- `main` rejects a direct push and requires a pull request with one approval.

```bash
docker pull ghcr.io/<owner>/<repo>:<commit-sha>
docker run --rm ghcr.io/<owner>/<repo>:<commit-sha> id -u
docker run -d --name lesson-test -p 3000:3000 ghcr.io/<owner>/<repo>:<commit-sha>
curl -i http://127.0.0.1:3000/health
curl -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3000/lessons/course-overview
docker rm -f lesson-test
docker inspect --format '{{index .RepoDigests 0}}' ghcr.io/<owner>/<repo>:<commit-sha>
```

## Submission

- Shared group repository URL.
- Link to the merged pull request that added `Dockerfile` and `.dockerignore`.
- Output of `bun test` and its exit code.
- Full image name and digest of the pushed image.
- Command output showing a direct push to `main` was rejected.
