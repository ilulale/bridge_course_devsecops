---
title: "Dockerfile line by line"
order: 6
---

# Dockerfile line by line

The reference image uses two stages. The `deps` stage installs dependencies. The final stage carries only runtime files.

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
COPY cases ./cases
COPY views ./views
COPY public ./public
USER bun
ENV NODE_ENV=production PORT=3000
EXPOSE 3000
HEALTHCHECK CMD wget -qO- "http://127.0.0.1:${PORT:-3000}/health" || exit 1
CMD ["bun", "src/server.js"]
```

## Build stage

| Line | Instruction | Effect |
|---|---|---|
| 1 | `FROM oven/bun:1-alpine AS deps` | Starts the builder stage from the Alpine Bun image and names it `deps`. |
| 2 | `WORKDIR /app` | Sets `/app` as the working directory for later instructions in the stage. |
| 3 | `COPY package.json bun.lock ./` | Copies only the dependency manifests into the image. |
| 4 | `RUN bun install --frozen-lockfile --production` | Installs dependencies into `/app/node_modules`. `--frozen-lockfile` fails the build when the lockfile and manifest disagree. `--production` skips dev dependencies. |

- Line 3 has its own layer keyed to the manifests. A source change does not invalidate the install layer from line 4.
- The builder stage keeps its full filesystem. Only files copied with `COPY --from` reach the final image.

## Runtime stage

| Line | Instruction | Effect |
|---|---|---|
| 6 | `FROM oven/bun:1-alpine` | Starts a fresh stage from the same base image. Builder files are discarded. |
| 7 | `WORKDIR /app` | Sets `/app` as the working directory in the final image. |
| 8 | `COPY --from=deps /app/node_modules ./node_modules` | Copies installed dependencies from the `deps` stage. |
| 9 | `COPY package.json bun.lock ./` | Copies the manifests so runtime package metadata matches the installed tree. |
| 10 | `COPY src ./src` | Copies the server source. |
| 11 | `COPY lessons ./lessons` | Copies the markdown lessons read by the server. |
| 12 | `COPY cases ./cases` | Copies the case study pages read by the server. |
| 13 | `COPY views ./views` | Copies the EJS templates. |
| 14 | `COPY public ./public` | Copies CSS, browser scripts, and fonts served statically. |
| 15 | `USER bun` | Switches the process user to the non-root `bun` account shipped with the image. User id is 1000. |
| 16 | `ENV NODE_ENV=production PORT=3000` | Sets environment variables in the image. Production mode caches the lesson index. Port 3000 is the listen port. |
| 17 | `EXPOSE 3000` | Documents the listening port. `docker run -p 3000:3000` publishes it. |
| 18 | `HEALTHCHECK CMD wget -qO- "http://127.0.0.1:${PORT:-3000}/health" \|\| exit 1` | Runs the health command inside the container. The URL uses the `PORT` environment variable and falls back to 3000. Exit 0 marks the container healthy. A non-zero exit marks it unhealthy. The default interval is 30 seconds. |
| 19 | `CMD ["bun", "src/server.js"]` | Sets the default command in exec form. Bun runs as PID 1 and receives signals directly. |

## Build context

- Every `COPY` reads from the build context after `.dockerignore` filters it.
- Files excluded by `.dockerignore` cannot be copied by any instruction.
- `COPY src ./src` copies only the named path. A new top-level runtime directory needs its own `COPY` line.
- The final image does not contain test files, Git history, or environment files listed in `.dockerignore`.
