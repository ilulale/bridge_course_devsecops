---
title: "Matrix builds in the CI workflow"
order: 9
back: /lessons/caching-and-matrix-builds
---

# Matrix builds in the CI workflow

## Workflow excerpt

```yaml
  test:
    name: test (${{ matrix.bun }})
    runs-on: ubuntu-latest
    strategy:
      fail-fast: false
      matrix:
        bun: [1.4.0, 1.4.5]
    steps:
      - uses: actions/checkout@v5
      - uses: oven-sh/setup-bun@v2
        with:
          bun-version: ${{ matrix.bun }}
```

- This excerpt is the `test` job from `.github/workflows/ci.yml`.
- The matrix defines one variable named `bun`.
- The variable holds two values, `1.4.0` and `1.4.5`.
- GitHub Actions expands the single job definition into one job for each value.

## Expanded jobs

| Job name in Actions | `matrix.bun` | Bun installed | Cache key prefix |
|---|---|---|---|
| `test (1.4.0)` | `1.4.0` | `1.4.0` | `Linux-bun-1.4.0-` |
| `test (1.4.5)` | `1.4.5` | `1.4.5` | `Linux-bun-1.4.5-` |

- `name: test (${{ matrix.bun }})` puts the runtime version in each job name.
- Each expanded job runs on its own fresh `ubuntu-latest` runner.
- Each leg checks out the same commit.
- Each leg runs install, lint, and tests with its own Bun version.
- Each leg computes its own cache key because the key includes `matrix.bun`.
- A leg that passes does not cause another leg to pass. Every leg reports its own status.

## Matrix context in steps

```yaml
      - uses: oven-sh/setup-bun@v2
        with:
          bun-version: ${{ matrix.bun }}
```

- The `matrix` context exposes the current combination inside the job.
- `${{ matrix.bun }}` resolves to `1.4.0` in the first job and `1.4.5` in the second.
- `setup-bun` installs the resolved version and adds it to `PATH`.
- The cache key uses the same `${{ matrix.bun }}` value so each runtime has a separate cache archive.
- The job name uses the same value so the Actions UI identifies the failing runtime.

## Failure behavior

```yaml
    strategy:
      fail-fast: false
```

- `fail-fast: false` keeps both legs running when one leg fails.
- Without it, the default is `fail-fast: true`, which cancels in-progress legs after a failure.
- With `fail-fast: false`, logs and status for both runtime versions stay available.
- A matrix job is successful only when every expanded leg succeeds.
- A failed leg marks the matrix job failed even if the other leg passes.

## Downstream dependencies

```yaml
  build:
    needs: test
```

- `build` waits for every expanded `test` job.
- Both `test (1.4.0)` and `test (1.4.5)` must succeed before `build` starts.
- A failure in either leg skips `build`.
- `release` declares `needs: build`, so it is skipped when `build` is skipped.
- The build image is built once after the matrix passes. The matrix does not multiply image builds.

## Matrix fields not used

- This workflow does not define `include`, `exclude`, or `max-parallel`.
- Every listed `bun` value produces one job.
- `include` would add extra combinations or extra variables to selected jobs.
- `exclude` would remove a combination from the matrix.
- `max-parallel` would cap how many matrix legs run at the same time.
- The two-value matrix uses default parallel scheduling and no exclusions.

## Verification

- Open the workflow run from a pull request targeting `main`.
- Confirm the Actions graph shows `test (1.4.0)`, `test (1.4.5)`, `build`, and `release`.
- `release` does not run on a pull request because its `if` condition accepts only pushes to `main`.
- Open each `test` job and confirm `oven-sh/setup-bun@v2` installed the version in the job name.
- Confirm each leg prints its own cache key in `Restore Bun install cache`.
- Confirm `build` starts only after both matrix legs succeed.
- Break one assertion on a branch and confirm only the affected job logs matter for that failure while both legs finish.
- Fix the assertion and confirm both matrix legs pass before `build` starts.
