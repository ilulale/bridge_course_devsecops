---
title: "Bun install cache in the CI workflow"
order: 8
back: /lessons/caching-and-matrix-builds
---

# Bun install cache in the CI workflow

## Workflow excerpt

```yaml
      - uses: actions/checkout@v5
      - uses: oven-sh/setup-bun@v2
        with:
          bun-version: ${{ matrix.bun }}
      - name: Restore Bun install cache
        uses: actions/cache@v6
        with:
          path: ~/.bun/install/cache
          key: ${{ runner.os }}-bun-${{ matrix.bun }}-${{ hashFiles('**/bun.lock') }}
          restore-keys: |
            ${{ runner.os }}-bun-${{ matrix.bun }}-
      - name: Install dependencies
        run: bun install --frozen-lockfile
```

- This excerpt is from the `test` job in `.github/workflows/ci.yml`.
- The cache step runs after checkout and Bun setup.
- The cache step runs before `bun install`.
- Each matrix leg runs this sequence on a fresh runner.

## Step roles

| Step | What it does | Why the order matters |
|---|---|---|
| `actions/checkout@v5` | Places the repository at the triggering commit on the runner | `hashFiles('**/bun.lock')` and `bun install` need `bun.lock` in the workspace |
| `oven-sh/setup-bun@v2` | Installs the Bun version from `matrix.bun` | The cache key records the runtime version and install uses that version |
| `actions/cache@v6` | Restores a matching cache archive before the job continues | The package cache exists at `~/.bun/install/cache` before the install step starts |
| `bun install --frozen-lockfile` | Links dependencies into `node_modules` and downloads missing packages | A partial cache restores reusable packages and the install fetches the rest |

- `actions/cache@v6` saves a new cache archive after the job finishes when the exact key was not restored.
- A cache restore does not erase packages required by a changed lockfile.
- `bun install --frozen-lockfile` fails when `package.json` and `bun.lock` disagree, regardless of cache state.
- A cache hit skips package downloads. The install step still links `node_modules` and validates the lockfile.

## Cache key fields

```yaml
key: ${{ runner.os }}-bun-${{ matrix.bun }}-${{ hashFiles('**/bun.lock') }}
```

| Field | Example value | Purpose |
|---|---|---|
| `runner.os` | `Linux` | Keeps operating-system packages separate because binaries differ by platform |
| `matrix.bun` | `1.4.5` | Separates cache archives for each runtime version in the test matrix |
| `hashFiles('**/bun.lock')` | a SHA-256 digest | Changes the exact key whenever the dependency lockfile changes |

- The exact key identifies one dependency state for one runner OS and one Bun version.
- A change to `bun.lock` produces a new exact key and prevents an old archive from being treated as an exact match.
- A change to `package.json` that updates the lockfile also changes the key.
- The hash is computed from files in the checkout, so checkout must run first.

## Restore keys

```yaml
restore-keys: |
  ${{ runner.os }}-bun-${{ matrix.bun }}-
```

- `restore-keys` is used only when no archive matches the exact key.
- The prefix includes the runner OS and Bun version.
- The trailing hyphen keeps the prefix from matching a different OS or version prefix.
- A prefix match restores an older archive for the same OS and Bun version.
- The older archive is a partial cache hit. Bun reuses matching packages and downloads the changed versions.
- A partial cache hit sets `cache-hit` to `false`. Only an exact key match sets `cache-hit` to `true`.
- Cache archives are immutable. The exact key is saved once and later jobs read that archive.

## Cache path

```yaml
path: ~/.bun/install/cache
```

- Bun stores downloaded package archives in its global install cache under the runner home directory.
- The cache stores package archives, not project `node_modules`.
- `node_modules` contains links and platform-specific installed state. Caching it can restore stale or wrong-platform packages.
- `bun install` reconstructs `node_modules` from the package cache and the lockfile.
- Cache contents are compressed and uploaded after the job succeeds when the exact key missed.

## Cache scope and verification

- Cache entries are scoped to the branch that created them.
- A branch can restore its own caches and caches from the default branch.
- A pull request can restore caches from its base branch and its own merge ref.
- A cache published from a pull request merge ref is available only to reruns of that pull request.
- A pull request cannot publish a cache that the default branch restores.
- GitHub evicts old cache entries when repository storage reaches its limit or entries stay unused.
- A cache is an optimization. A failed install, lint, or test result fails the job even with a cache hit.

### Reading the cache log

- A first run prints `Cache not found for input keys` in `Restore Bun install cache`.
- The same run prints a save message at the end of the job for the new exact key.
- A later run with the same lockfile prints `Cache restored from key` and reports `cache-hit` as `true`.
- A changed lockfile reports an exact key miss and may report a restore-key match with `cache-hit` as `false`.
- Both matrix legs print separate keys because each key contains `matrix.bun`.

## Example check

- The cache key changes when `bun.lock` changes.
- The cache key changes when the matrix Bun version changes.
- The cache key does not include the commit SHA, so commits with the same dependencies reuse the cache.
- The install step still runs on a cache hit.
- The cache directory is outside the repository, so it does not appear in `git status`.
