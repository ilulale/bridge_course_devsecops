---
title: "Layer cache after a source change"
order: 4
---

# Layer cache after a source change

## Setup

- Both Dockerfiles install the same dependencies.
- The generic Dockerfile copies the full context before the install.
- The ordered Dockerfile copies dependency manifests first and source files later.
- Measurements taken on 2026-12-10 with Docker 26.1.5 and BuildKit.

```dockerfile
FROM oven/bun:1-alpine
WORKDIR /app
COPY . .
RUN bun install --frozen-lockfile
CMD ["bun", "src/server.js"]
```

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
CMD ["bun", "src/server.js"]
```

A one byte change in `src/routes/lessons.js` was made before each rebuild.

```bash
printf '\n' >> src/routes/lessons.js
DOCKER_BUILDKIT=1 docker build --progress=plain -f Dockerfile.all -t app:all .
DOCKER_BUILDKIT=1 docker build --progress=plain -f Dockerfile.multi -t app:multi .
```

## Measurements

| Dockerfile | Install step on rebuild | Source copy step |
|---|---|---|
| Generic `COPY . .` | 11.1 seconds | Cached |
| Ordered manifests first | Cached | 2.3 seconds |

- The generic build reruns `bun install` because the copied context changed.
- The ordered build keeps the install layer and copies only the changed source.
- Install time depends on network speed and registry latency.
- Keep the lockfile and manifest copies before any `COPY . .` or source copy.
