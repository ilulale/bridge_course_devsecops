---
title: "Production dependencies only"
order: 2
---

# Production dependencies only

## Setup

- One image installs every dependency.
- One image installs production dependencies only.
- Both use `oven/bun:1-alpine` and the same source files.
- Measurements taken on 2026-12-10 with Docker 26.1.5.

```dockerfile
FROM oven/bun:1-alpine
WORKDIR /app
COPY . .
RUN bun install --frozen-lockfile
CMD ["bun", "src/server.js"]
```

```dockerfile
FROM oven/bun:1-alpine
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production
COPY src ./src
COPY lessons ./lessons
COPY views ./views
COPY public ./public
USER bun
CMD ["bun", "src/server.js"]
```

## Measurements

| Image | Unpacked size | Difference |
|---|---|---|
| Every dependency | 171,031,430 bytes | Baseline |
| Production dependencies | 169,271,805 bytes | 1,759,625 bytes smaller |

- The saving is 1.03 percent for this repository.
- The dev dependencies here are three variable font packages, so the gap is small.
- A repository with a test runner, compiler, or bundler saves more.
- The lockfile stays identical. `--production` changes what gets installed, not what gets resolved.
