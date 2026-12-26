# Bridge Course: DevSecOps

Lesson server for a three-day DevSecOps bridge course. The app serves course lessons as HTML and exists to be built, scanned, and shipped through a CI/CD pipeline.

## Live instance

The lesson site is available at https://tcetbridge.hznlabs.cc/.

## Status

Early scaffold. Working today: lesson loading and rendering, the reader controls, case pages, the reference Dockerfile, the test suite, Biome linting, and the CI workflow with lint, tests, image build, registry push, and release artifact. Kubernetes manifests and the planted security labs are planned, not built yet.

## Requirements

- Bun 1.4 or newer

## Run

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
| `/lessons/:slug` | Rendered lesson |
| `/lessons/:slug/raw` | Raw markdown, used by the copy button |
| `/cases/:slug` | Docker optimization case study |
| `/cases/:slug/raw` | Raw case markdown |
| `/validators/github-actions` | Interactive GitHub Actions workflow validator |
| `/validators/github-actions/validate` | JSON validation endpoint for workflow YAML |
| `/health` | Liveness probe |

## Layout

```
.github/        CI workflow
lessons/        markdown lessons, one file per lesson
cases/          Docker case studies linked from lesson 2
src/            server, lesson loader, routes
views/          EJS templates
public/         CSS, browser scripts, fonts
test/           bun tests
```

Lesson files follow `NN-slug.md` with optional YAML frontmatter, documented in `lessons/_lesson_planning.md`.

## License

MIT. See [LICENSE](LICENSE).
