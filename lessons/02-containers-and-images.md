---
title: "Containers, Docker, and a clean image"
order: 2
---

# Containers, Docker, and a clean image

## What containerization is

Containerization packages an application with its dependencies into a single image. The image runs as an isolated process on a host kernel.

- The image is a read-only template built from ordered layers.
- A container is a running instance of an image with a thin writable layer on top.
- Isolation comes from Linux namespaces for processes, mounts, and networking.
- Resource limits come from cgroups for CPU, memory, and I/O.
- The application sees its own filesystem, hostname, and process tree.
- The host kernel is shared. There is no guest operating system to boot.

### VMs and containers compared

| Property | Virtual machine | Container |
|---|---|---|
| Startup | Guest OS boot, seconds to minutes | Process start, sub-second |
| Kernel | Its own kernel | Shares the host kernel |
| Size | Gigabytes | Megabytes |
| Isolation | Hardware virtualization | Namespaces and cgroups |
| Density | A few per host | Many per host |
| Artifact | Disk image and OS configuration | Image layers |

### Images, layers, and containers

- Every Dockerfile instruction creates a layer. Docker caches each layer by its inputs.
- A changed early layer invalidates every layer after it. Copy dependency files before source files to keep installs cached.
- An image digest identifies exact content. A tag is a movable name that points at a digest.
- Containers are disposable. Data that must survive a container belongs in a volume or an external service.
- Environment drift disappears when the same image digest runs on a laptop, in CI, and in production.

## Docker basics

Docker is a toolchain for building, running, and distributing container images.

- The Docker daemon builds and runs containers. The CLI talks to the daemon.
- `docker build` turns a Dockerfile and a build context into an image.
- `docker run` starts a container from an image.
- `docker push` and `docker pull` move images through a registry.
- `docker exec` runs a command inside a running container.
- `docker logs` reads the container's stdout and stderr.

```bash
docker build -t lesson-server:dev .
docker run --rm -p 3000:3000 lesson-server:dev
docker ps
docker logs <container-id>
docker exec -it <container-id> sh
docker pull oven/bun:1-alpine
```

- Image names follow `registry/namespace/name:tag`.
- The default tag is `latest`, which is a moving target. Pin a version for anything shared.
- `--rm` deletes the container when it exits.
- `-p 3000:3000` publishes container port 3000 on host port 3000.

### Dockerfile instructions

| Instruction | Role |
|---|---|
| `FROM` | Selects the base image and starts a build stage |
| `WORKDIR` | Sets the working directory for later instructions |
| `COPY` | Copies files from the build context or another stage |
| `RUN` | Executes a command during the build and creates a layer |
| `ENV` | Sets environment variables in the image |
| `USER` | Sets the user for the remaining instructions and the container process |
| `EXPOSE` | Documents the listening port. It does not publish the port |
| `HEALTHCHECK` | Defines a command that reports container health |
| `CMD` | Provides the default command for the container |
| `ENTRYPOINT` | Fixes the executable. Arguments from `CMD` or `docker run` are appended |

## Why Docker matters

- One image digest removes differences between developer machines, CI runners, and production hosts.
- Layer caching makes rebuilds fast after a dependency install layer is stable.
- Process startup is fast, so scaling and replacement are cheap.
- Images are immutable build outputs that can be tagged, scanned, signed, and stored in a registry.
- The image becomes the unit of testing. The artifact that passed the pipeline is the artifact that runs.
- Isolation limits the blast radius of a compromised process.
- Small images pull faster and expose a smaller package surface for vulnerability scanning.

## Writing a clean Dockerfile

- Start from a [pinned base image](/cases/base-image). A floating tag can change under the build.
- Install only [production dependencies](/cases/production-dependencies) in the final image.
- Use a [multi-stage build](/cases/multi-stage) to keep build tools out of the runtime image.
- Copy dependency manifests before source code so the [install layer stays cached](/cases/layer-cache).
- Run the process as a [non-root user](/cases/runtime-hardening).
- Declare the listening port and add a [health check](/cases/runtime-hardening).
- Keep [one process](/cases/runtime-hardening) per container.

The repository ships this Dockerfile at its root: [Dockerfile](https://github.com/ilulale/bridge_course_devsecops/blob/main/Dockerfile).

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
HEALTHCHECK CMD wget -qO- http://127.0.0.1:3000/health || exit 1
CMD ["bun", "src/server.js"]
```

- `--frozen-lockfile` fails the build when the lockfile does not match the manifest.
- `USER bun` drops root privileges. The `oven/bun` image ships that user.
- `HEALTHCHECK` gives Docker and orchestrators a readiness signal.
- Exec form `CMD` passes arguments directly without a shell.

## Build context and ignore files

The build context is the file tree sent to the Docker daemon. `.dockerignore` filters that tree. `.gitignore` filters what Git tracks. They serve different tools and need different contents.

| File | Controls | Effect when it works |
|---|---|---|
| `.gitignore` | Files Git tracks and commits | Keeps secrets, dependencies, and local artifacts out of history |
| `.dockerignore` | Files sent into the build context | Keeps the same files out of the image and speeds up builds |

```text
.git
.github
node_modules
data
coverage
test
.env
.env.*
*.log
```

```text
node_modules/
data/
*.sqlite
*.db
.env
.env.*
!.env.example
coverage/
dist/
*.log
.DS_Store
```

- `node_modules` is rebuilt inside the image. Copying it from the host can ship the wrong platform binaries.
- `.env` files hold local secrets. Excluding them from both files keeps values out of commits and images.
- `.git` and `.github` add size and history to the context. Neither is needed at runtime.
- `test` is not needed in the runtime image when tests run in CI.
- A wide `COPY . .` obeys `.dockerignore`. Missing an entry sends the file into the image.
- Excluding a secret from `.gitignore` is not enough if the Dockerfile copies it later. Both files need the entry.

## Building and testing locally

- Build the image and tag it with a local name.
- Run it with a published port and inspect the logs.
- Check the health endpoint before testing the application routes.
- Confirm the process user from the image configuration.
- Inspect layer sizes to find wasted space.

```bash
docker build -t lesson-server:dev .
docker run --rm -p 3000:3000 lesson-server:dev
curl http://127.0.0.1:3000/health
docker inspect --format '{{.Config.User}}' lesson-server:dev
docker history lesson-server:dev
```

### Image checks

- `docker inspect --format '{{.Config.User}}'` must print the non-root user, not an empty string.
- `docker history` shows the largest layers first. A large layer after source copy usually means a cache miss.
- `docker run --rm <image> id -u` must print a non-zero user id.
- The health endpoint must return 200 inside the container and through the published port.
- Container logs must show the application listening on the expected port.
