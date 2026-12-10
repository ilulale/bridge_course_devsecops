# Dummy Stack: Lesson Server

Purpose: one small service to practice DevSecOps on. Serve lessons as HTML. Hold one deliberate bug per lesson. Boot fast. Rebuild fast.

## Decision

| Layer | Pick | Why |
|---|---|---|
| Runtime | Bun 1.4 (`oven/bun:1-alpine`) | One toolchain for app, tests, and scripts. Dec 2026 stable release. |
| Framework | Express 5 | Server-rendered. No JS build step. Every HTTP concept visible in code. |
| Templates | EJS 7 | Plain HTML plus `<%= %>`. No client bundle. |
| Lessons | Markdown files rendered with `marked` 18 | Write lesson, reload, done. |
| DB | SQLite via built-in `bun:sqlite` | File DB, zero services, zero native deps. |
| Tests | `bun test` | Built in. No jest, no ts-jest, no config. |
| Container | Multi-stage Alpine, non-root | Small image. Trivy has something real to scan. |
| Local run | `docker compose` | App + optional nginx proxy. One command. |
| Deploy target | Raw k8s manifests under `deploy/k8s/` | kubectl, kubeconform, Trivy config, kubesec all work. |

Deliberate picks that make scanning lessons work: one known-vulnerable dependency pinned, one old base image variant, fake secrets planted in repo, k8s manifests with real misconfigs.

## App Shape

Single process. Server-rendered pages. JSON API under `/api`. SQLite file in `data/`.

```
app/
  src/
    server.js          # express app, listen
    db.js              # bun:sqlite open + migrate
    seed.js            # demo users + progress
    routes/
      lessons.js       # list, detail, search
      auth.js          # login, jwt cookie
      files.js         # download, upload
      admin.js         # role-gated page
    views/*.ejs
    public/style.css
  lessons/*.md         # content source of truth, one file per lesson
  test/*.test.js       # bun test
  package.json
Dockerfile             # hardened
Dockerfile.vulnerable  # old base, root user (scanning lab)
compose.yml
deploy/k8s/*.yaml
.github/workflows/ci.yml
Makefile
```

## Lessons Folder

`lessons/` is the content source of truth. One markdown file per lesson. No DB rows for lesson content.

```
lessons/
  00-welcome.md
  01-threat-modeling.md
  _draft.md            # leading underscore: skipped
```

Naming:

- File name: `NN-slug.md`. `NN` sets order. `slug` is lowercase `[a-z0-9-]+`.
- URL: `/lessons/<slug>`. `NN` never appears in the URL, so renumbering keeps links stable.
- Frontmatter is optional and parsed with `Bun.YAML.parse`, no `gray-matter` dependency. `order` and `title` override the filename prefix and the first H1.

```markdown
---
title: Threat Modeling
summary: Assets, actors, and trust boundaries.
order: 10
---
```

Loading:

- Prod: build the index once at boot. Read each file, split frontmatter, sort, cache rendered HTML per slug.
- Dev: rebuild the index on every request. 50 files costs a few ms, and `bun --watch` does not see non-imported files.
- Boot fails on duplicate slug, duplicate order, bad file name, or unreadable frontmatter. Loud beats 404 in class.

```js
const DIR = new URL("../lessons/", import.meta.url);
const NAME = /^(\d+)-([a-z0-9-]+)\.md$/;

export async function loadLessons() {
  const files = (await readdir(DIR)).filter((f) => f.endsWith(".md") && !f.startsWith("_"));
  const out = [];
  for (const file of files) {
    const m = NAME.exec(file);
    if (!m) throw new Error(`bad lesson file name: ${file}`);
    const raw = await readFile(new URL(file, DIR), "utf8");
    const [meta, body] = splitFrontmatter(raw); // Bun.YAML.parse(meta)
    out.push({ slug: m[2], order: meta?.order ?? Number(m[1]), title: meta?.title, body });
  }
  return out.sort((a, b) => a.order - b.order);
}
```

`splitFrontmatter` returns `[{}, raw]` when the file does not start with `---`.

Serving:

- `/` and `/lessons` render the ordered list. `/lessons/:slug` renders `marked.parse(body)` inside `views/lesson.ejs`.
- Unknown slug returns 404.
- The route looks the slug up in the index. Never join a request value into a filesystem path.
- Lesson markdown is trusted content. Raw HTML in lesson files stays escaped, except `<br>`, which is allowed for line breaks inside table cells. XSS lessons live in request input (`/lessons?q=`), not in lesson files.
- `Dockerfile` already copies `lessons/` into the image.

Tests: loader rejects duplicate slug, duplicate order, and bad file names; route returns 200 for a known slug and 404 for an unknown one; index order follows `order`, then numeric prefix.

## Boot Targets

Measure, do not assume. Targets for a warm cache:

| Step | Target |
|---|---|
| `bun install --frozen-lockfile` | under 1 s |
| `bun src/server.js` to ready | under 300 ms |
| `docker build` with cache | under 15 s |
| `docker compose up` to serving | under 2 s |
| `bun test` | under 2 s |

No bundler. No watcher daemon. `bun --watch src/server.js` for dev.

## Minimal Runtime

```json
{
  "name": "lesson-server",
  "type": "module",
  "scripts": {
    "start": "bun src/server.js",
    "dev": "bun --watch src/server.js",
    "seed": "bun src/seed.js",
    "test": "bun test",
    "audit": "bun audit"
  },
  "dependencies": {
    "ejs": "^7",
    "express": "^5",
    "marked": "^18",
    "lodash": "4.17.20"
  }
}
```

`lodash@4.17.20` is pinned on purpose. `bun audit` and OSV-Scanner flag it. Commit `bun.lock`: OSV-Scanner and Trivy both parse it. Put the fix in a `fix/` branch, not main.

`bun:sqlite` ships in the runtime. No native module, no build tools, no experimental flag. Do not switch to Postgres for the core path.

## Dockerfile

Multi-stage, prod deps only, non-root, explicit port.

```dockerfile
FROM oven/bun:1-alpine AS deps
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

FROM oven/bun:1-alpine
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json bun.lock ./
COPY src ./src
COPY lessons ./lessons
COPY views ./views
COPY public ./public
USER bun
ENV NODE_ENV=production PORT=3000
EXPOSE 3000
HEALTHCHECK CMD wget -qO- http://127.0.0.1:3000/health || exit 1
CMD ["bun", "src/server.js"]
```

`oven/bun` ships a non-root `bun` user. Verify the tag still does before relying on it. No `bun install` at runtime: deps come from the builder stage.

## Compose

```yaml
services:
  app:
    build: .
    ports: ["3000:3000"]
    volumes: ["app-data:/app/data"]
    environment:
      JWT_SECRET: dev-only-not-a-real-secret
volumes:
  app-data:
```

Add `nginx` and `postgres` only when a lesson needs them. Each service added is one more thing that can fail in class.

## Deliberate Defects, One Per Lesson

Keep every defect small, isolated, and documented in `labs/`. Baseline branch is intentionally vulnerable. Fixes are branches merged through PR, so branch protection and required checks get exercised.

| Lesson feature | Defect | Tool that finds it |
|---|---|---|
| `/lessons?q=` | Reflected XSS, SQL string concat | Semgrep, ZAP |
| `/api/lessons/:id` | IDOR, no ownership check | ZAP, manual |
| `/login` | Hardcoded JWT secret | Gitleaks, Semgrep |
| `/download?file=` | Path traversal | Semgrep |
| `/redirect?next=` | Open redirect | ZAP |
| `package.json` | Vulnerable lodash | OSV-Scanner, bun audit |
| `Dockerfile.vulnerable` | Old base, root user | Trivy |
| `deploy/k8s/*.yaml` | `latest` tag, no limits, privileged | Trivy config, kubesec |
| `.env.example` | Fake AWS key canary | Gitleaks |
| `/admin` | Missing auth check | Manual, Semgrep |

Do not stack many bugs in one file. One lesson, one diff, one finding. Otherwise students cannot tell which tool found what.

## Toolchain Fit

The stack must feed the pipeline. It does:

| Stage | Tool | Needs from stack |
|---|---|---|
| SAST | Semgrep | Real source, no minified bundle |
| SCA | bun audit, OSV-Scanner | `bun.lock` |
| Secrets | Gitleaks | Committed `.env` canary |
| Build | docker/buildx | Dockerfile |
| Image scan | Trivy | Real image |
| SBOM | Syft | Image or lockfile |
| Sign | cosign keyless | OIDC in CI |
| DAST | ZAP baseline | Running URL, login flow |
| IaC scan | Trivy config, Checkov | k8s YAML |
| Policy | Conftest / OPA | Manifest + policy files |
| Tests | `bun test` | No framework setup |

Static tools work on the repo alone. DAST needs a running instance: `docker compose up -d` inside CI, wait on `/health`, run ZAP, tear down.

## Rejected

| Option | Reject reason |
|---|---|
| Next.js / React SSR | 20-60 s build, large image, hides HTTP basics |
| Python FastAPI | Fine, but pip/venv cold start is slower and more brittle than `bun install --frozen-lockfile` |
| Go single binary | Instant boot, but thin dependency graph weakens SCA lessons |
| Java Spring | Slow build, slow boot, heavy image |
| Postgres core | Extra container and healthcheck for no lesson gain early |
| Kind/k3s in core path | Boot cost too high for every lesson; make it one optional lab |

## Open Questions

1. CI host: GitHub Actions assumed. GitLab CI changes only the workflow file.
2. Registry: GHCR assumed. Needed for image scan, sign, and deploy lessons.
3. Cloud: none in core path. Terraform plus LocalStack as optional module.
4. Lesson count per defect: one. Keep the app under ~800 lines total.
