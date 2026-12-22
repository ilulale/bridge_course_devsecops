---
title: "Day 1 homework: repository setup and first pipeline"
order: 5
---

# Day 1 homework: repository setup and first pipeline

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
| Workflow | `.github/workflows/ci.yml` runs tests, builds the image, and pushes it to `ghcr.io` on every push | [Continuous integration, delivery, and deployment](/lessons/cicd-concepts) |
| Registry access | GHCR package accepts pushes from the repository workflow | [Registry login and the first image push](/lessons/registry-and-first-push) |

## Container image requirements

- Use a pinned base image version tag such as `oven/bun:1.4.5-alpine`.
- Install production dependencies in a build stage and copy them into a clean runtime stage.
- Run the process as the non-root `bun` user.
- Listen on `0.0.0.0` and expose port `3000`.
- Add a `HEALTHCHECK` that requests `http://127.0.0.1:3000/health`.
- Use exec form for `CMD`.
- Exclude `.git`, `node_modules`, `.env` files, `data/`, and log files in `.dockerignore`.
- Commit `Dockerfile` and `.dockerignore` to the repository.

## Pipeline requirements

- Trigger the workflow with `on: push` and no branch filter, so every branch runs it.
- Set top-level `permissions: contents: read`.
- Job `test` runs on `ubuntu-latest` with these steps.
  - Checkout the repository with `actions/checkout@v5`.
  - Install Bun with `oven-sh/setup-bun@v2` and `bun-version: 1.4.5`.
  - Run `bun install --frozen-lockfile`.
  - Run `bun test`.
- Job `build` declares `needs: test`, so it runs only after the test job passes.
- Job `build` sets `packages: write` permission.
- Job `build` builds the image from the root `Dockerfile`.
- Job `build` logs in to `ghcr.io` with `github.actor` and `github.token` through `docker login --password-stdin`.
- Job `build` pushes the image to `ghcr.io/<owner>/<repository>`.
- Lowercase the image name before tagging, because GHCR rejects uppercase repository paths.
- Tag every pushed image with the full commit SHA.
- Push the `latest` tag only from `main`.

## Registry access

- The first successful push creates a package under the repository owner.
- Open the package settings and link it to the repository under Manage Actions access.
- Grant the repository Write access if the workflow fails with `denied` after layers upload.
- Deleting the package lets the next workflow run create it again with the correct link.

## Acceptance checks

- A push to a feature branch triggers a workflow run for that branch.
- The `test` job passes with the existing test suite.
- The `build` job passes and the image appears under Packages with a commit SHA tag.
- A push or merge to `main` also updates the `latest` tag.
- `docker pull ghcr.io/<owner>/<repository>:<commit-sha>` succeeds on a fresh machine.
- `docker run --rm ghcr.io/<owner>/<repository>:<commit-sha> id -u` prints `1000`.
- A container started from the pushed image answers `200` on `/health`.
- `main` rejects a direct push and requires a pull request with one approval.

## Submission

- Shared group repository URL.
- Link to the green workflow run for a feature branch push.
- Link to the green workflow run for a `main` push.
- Full image name and digest of the pushed image.
