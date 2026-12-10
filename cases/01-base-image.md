---
title: "Base image size: Debian and Alpine"
order: 1
---

# Base image size: Debian and Alpine

## Setup

- Measurements taken on 2026-12-10.
- Docker 26.1.5 on x86_64.
- Both images ship the same Bun 1 runtime.
- Sizes come from `docker image inspect`, which reports the unpacked image size.

```bash
docker pull oven/bun:1
docker pull oven/bun:1-alpine
docker image inspect oven/bun:1 --format '{{.Size}}'
docker image inspect oven/bun:1-alpine --format '{{.Size}}'
```

## Measurements

| Image | Unpacked size | Difference |
|---|---|---|
| `oven/bun:1` | 232,241,424 bytes | Baseline |
| `oven/bun:1-alpine` | 115,463,737 bytes | 116,777,687 bytes smaller |

- The Alpine image is 50.3 percent smaller.
- The difference comes from the Debian userland and package set in the base image.
- Alpine uses musl libc. Native modules must ship a musl build.
- Smaller layers pull faster and leave fewer OS packages for a container scan to report.

## Pinning

- A tag such as `1-alpine` floats across Bun minor releases.
- A version tag such as `1.4.5-alpine` fixes the Bun version and the Alpine line.
- Version tags stay readable in the Dockerfile and narrow the change surface.
- A digest reference fixes the exact content, even if the tag is republished.
- Use a version tag for normal builds and a digest when the build must be byte-identical.

```dockerfile
FROM oven/bun:1.4.5-alpine
```

```bash
docker image inspect oven/bun:1.4.5-alpine --format '{{index .RepoDigests 0}}'
```

```dockerfile
FROM oven/bun:1.4.5-alpine@sha256:<digest>
```
