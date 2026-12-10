---
title: "Runtime hardening"
order: 5
---

# Runtime hardening

## Non-root user

- A container without `USER` runs the process as root.
- The `oven/bun` image ships a `bun` user with user id 1000.

```bash
docker run --rm app:generic id -u
docker run --rm app:hardened id -u
```

| Image | Process user id |
|---|---|
| No `USER` instruction | 0 |
| `USER bun` | 1000 |

```dockerfile
USER bun
```

## Health check

- A container without `HEALTHCHECK` reports no health state.
- A container with a passing health check reports `healthy`.

```bash
docker inspect --format '{{if .Config.Healthcheck}}present{{else}}absent{{end}}' app:generic
docker inspect --format '{{if .Config.Healthcheck}}present{{else}}absent{{end}}' app:hardened
docker run -d -p 3000:3000 app:hardened
docker inspect --format '{{.State.Health.Status}}' <container-id>
curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3000/health
```

| Check | Generic image | Hardened image |
|---|---|---|
| Health check configuration | Absent | Present |
| Container health status | No state | `healthy` |
| Health endpoint | Not checked | HTTP 200 |

```dockerfile
HEALTHCHECK --interval=2s --timeout=2s --retries=2 CMD wget -qO- http://127.0.0.1:3000/health || exit 1
```

## Process count

- Exec form passes the command directly to the process table.
- Shell form adds a shell process around the command.

```bash
docker run -d oven/bun:1-alpine sleep 30
docker run -d oven/bun:1-alpine sh -c "sleep 30; true"
docker top <container-id>
```

| Command form | Processes in the container |
|---|---|
| Exec form, `sleep 30` | 1 |
| Shell form, `sh -c "sleep 30; true"` | 2 |

- One process per container keeps signals and logs direct.
- Exec form is the default for `CMD ["bun", "src/server.js"]`.
