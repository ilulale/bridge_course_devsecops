---
title: "Multi-stage builds"
order: 3
---

# Multi-stage builds

## Setup

- The single-stage image copies the source and installs every dependency.
- The multi-stage image installs production dependencies in a builder stage and copies only `node_modules` into the runtime stage.
- Both use `oven/bun:1-alpine`.
- Measurements taken on 2026-12-10 with Docker 26.1.5.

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

## Measurements

| Image | Unpacked size | Layers | Difference |
|---|---|---|---|
| Single stage | 171,031,430 bytes | 9 | Baseline |
| Multi stage | 169,271,808 bytes | 13 | 1,759,622 bytes smaller |

- The builder stage never reaches the final image.
- The saving matches the dev dependency set in this repository.
- The layer count rises because the Dockerfile has more instructions.
- Build tools such as a compiler or bundler would live in the builder stage and never reach the runtime image.
