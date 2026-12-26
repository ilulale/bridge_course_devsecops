# DevSecOps Bridge Course Starter

This repository is the starter app for the three-day DevSecOps bridge course at TCET for third-year students. It is a small Bun and Express lesson server that also serves the course lessons as HTML. Over three days your group takes it from a locally built container to a gated CI/CD pipeline: containerize the app, automate the pipeline, then add security gates and remediate the findings.

Read the lessons at https://tcetbridge.hznlabs.cc/. The same lessons are in [lessons/](lessons/) in this repository. The site runs the same app as `main`.

> [!NOTE]
> This branch is the Day 3 homework starter. It contains a working Day 2 pipeline with `test`, `build`, `release`, and `deploy`. Security jobs are not present yet. The app contains a planted `eval` route in `src/routes/cases.js` and a vulnerable `minimist@1.2.5` dependency. The assignment is in [lessons/20-day-three-homework.md](lessons/20-day-three-homework.md).

> [!WARNING]
> This starter repository is intentionally flawed. The `day_one_hw`, `day_two_hw`, and `day_three_hw` branches pin a known-vulnerable dependency, and the open test pull requests contain planted secrets, unsafe code, and vulnerable packages so the Day 3 scanners have something to catch. Do not fix them before the Day 3 lessons. Lessons 15 to 20 explain each finding and its remediation.

## How the course uses this repository

- Form a group of three or four students.
- Fork this repository into one shared group GitHub account and add every member as a collaborator with write access. Do not push course work to the upstream repository.
- Clone the shared fork on each machine and work on branches with pull requests.
- `main` is the finished reference: the complete pipeline, all lessons, and the Day 3 security gates. Your homework starts from the checkpoint branches below, which omit the parts you are meant to build.

### Starter branches

| Branch | Starts with | You add |
|---|---|---|
| `day_one_hw` | App, tests, lessons 00 to 05, and case studies. No `Dockerfile`, `.dockerignore`, or workflow. | A multi-stage non-root `Dockerfile`, `.dockerignore`, a local image build, and a first image push to `ghcr.io`. |
| `day_two_hw` | Day 1 result plus a workflow with `test`, `build`, and `release` jobs: triggers, lint, tests, cache, Bun version matrix, JUnit artifacts, image build, GHCR push, and GitHub release. | The `deploy` job, `workflow_dispatch` trigger, Render web service, `production` environment with approval, required status checks, and failure debugging. |
| `day_three_hw` | Day 2 result plus lessons through 20. The workflow has `test`, `build`, `release`, and `deploy`. It has no security jobs. The app contains a planted `eval` route and a vulnerable `minimist` dependency. | Gitleaks, Semgrep, Trivy `fs` and `image` gates, SARIF uploads, required status checks, the failed-run evidence, and remediation of the planted findings. |
| `main` | Full reference implementation with all lessons, cases, and CI jobs below. | Nothing. Use it to check your work. |

### Course at a glance

| Day | Focus | What your group builds |
|---|---|---|
| 1 | Source control and containers | Feature branches, pull requests, protected `main`, a clean Dockerfile, a non-root container, and a tagged image in `ghcr.io`. |
| 2 | CI/CD automation | Lint and test matrix, dependency cache, JUnit artifacts, PR builds without pushes, GHCR push and GitHub release on `main`, Render deployment behind a `production` approval, and required checks. |
| 3 | Security gates | Gitleaks, Semgrep, and Trivy checks that fail the build on findings, SARIF uploads to GitHub code scanning and PR comments, and remediation of the planted secret, unsafe query, vulnerable base image, and vulnerable dependencies. |

## What is in this repository

| Part | Location | Notes |
|---|---|---|
| Course lessons | `lessons/` | Markdown files served by the site. Lessons cover Day 1 to Day 3, scanner gates, and remediation. |
| Lesson server | `src/`, `views/`, `public/` | Express 5 with EJS templates, Markdown rendering, fuzzy lesson search, and a GitHub Actions workflow validator. |
| Case studies | `cases/` | Walkthroughs for Docker optimization, CI workflows, scanner configuration, SARIF alerts, and the security scan matrix, linked from the lessons. |
| Reference image | `Dockerfile` | Multi-stage build, upgraded Alpine packages, production dependencies only, non-root `bun` user, and a `/health` check. |
| Reference pipeline | `.github/workflows/ci.yml` | Runs on pull requests and pushes to `main`. Jobs: `test` (lint, Bun 1.4.0 and 1.4.5 matrix, JUnit artifacts), `security` matrix (`gitleaks`, `semgrep`, and `dependency-scan` with Trivy fs, SARIF artifacts, and code scanning uploads), `semgrep-comment` and `trivy-comment` on pull requests, `build` (image, Trivy image scan with code scanning upload, smoke test, non-root check, image artifact), `release` (GHCR push and GitHub release on `main`), and `deploy` (Render hook behind the `production` environment on `main`). |
| Tests | `test/` | Bun tests for the loader, routes, search, and workflow validator. |

## Requirements

- Bun 1.4 or newer

## Run locally

```bash
bun install --frozen-lockfile
bun run dev
```

Open http://127.0.0.1:3000/. Set `HOST` and `PORT` to change the bind address. In dev mode lesson files are reloaded on every request.

```bash
bun run lint
bun test
```

## Run in Docker

```bash
docker build -t lesson-server:local .
docker run --rm -p 3000:3000 lesson-server:local
```

## Routes

| Route | Purpose |
|---|---|
| `/` | Lesson index |
| `/lessons` | Lesson index |
| `/search?q=` | Fuzzy lesson search JSON, used by the index search |
| `/lessons/:slug` | Rendered lesson |
| `/lessons/:slug/raw` | Raw markdown, used by the copy button |
| `/cases/:slug` | Case study |
| `/cases/:slug/raw` | Raw case markdown |
| `/validators/github-actions` | Interactive GitHub Actions workflow validator |
| `POST /validators/github-actions/validate` | JSON validation endpoint for workflow YAML |
| `/health` | Liveness probe |

## Repository layout

```
.github/        CI workflow
lessons/        markdown lessons, one file per lesson
cases/          Docker, CI, and scanner case studies linked from lessons
src/            server, lesson loader, search, workflow validator, routes
views/          EJS templates
public/         CSS, browser scripts, fonts
test/           bun tests
```

Lesson files follow `NN-slug.md` with optional YAML frontmatter, documented in `lessons/_lesson_planning.md`.

## License

MIT. See [LICENSE](LICENSE).
