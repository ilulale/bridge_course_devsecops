# Bridge Course: DevSecOps

Lesson server for a three-day DevSecOps bridge course. The app serves course lessons as HTML and exists to be built, scanned, and shipped through a CI/CD pipeline.

## Status

Early scaffold. Working today: lesson loading and rendering, the reader controls, and the test suite. CI, Docker, Kubernetes manifests, and the planted security labs are planned and described in [STACK.md](STACK.md), not built yet.

## Requirements

- Bun 1.4 or newer

## Run

```bash
bun install --frozen-lockfile
bun run dev
```

Open http://127.0.0.1:3000/. Set `HOST` and `PORT` to change the bind address. In dev mode lesson files are reloaded on every request.

```bash
bun test
```

## Routes

| Route | Purpose |
|---|---|
| `/` | Lesson index |
| `/lessons` | Lesson index |
| `/lessons/:slug` | Rendered lesson |
| `/lessons/:slug/raw` | Raw markdown, used by the copy button |
| `/health` | Liveness probe |

## Layout

```
lessons/        markdown lessons, one file per lesson
src/            server, lesson loader, routes
views/          EJS templates
public/         CSS, browser scripts, fonts
test/           bun tests
STACK.md        stack decisions and planned pipeline
```

Lesson files follow `NN-slug.md` with optional YAML frontmatter, documented in `lessons/_lesson_planning.md`.

## License

MIT. See [LICENSE](LICENSE).
