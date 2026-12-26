---
title: "Security scans in one matrix job"
order: 16
back: /lessons/caching-and-matrix-builds
---

# Security scans in one matrix job

## Why the scans share a matrix

- Gitleaks, Semgrep, and Trivy `fs` each scan a fresh checkout and need no build output.
- One `security` job definition expands into three legs instead of three separate job definitions.
- Each leg gets its own runner, workspace, and cache scope.
- `fail-fast: false` lets every scanner finish so one failing gate does not hide the results of the others.
- Each leg keeps the check name it had before the matrix was introduced.

## Matrix job excerpt

```yaml
  security:
    name: ${{ matrix.check }}
    runs-on: ubuntu-latest
    permissions:
      contents: read
      pull-requests: write
      security-events: write
    strategy:
      fail-fast: false
      matrix:
        include:
          - scan: gitleaks
            check: gitleaks
            fetch_depth: 0
          - scan: semgrep
            check: semgrep
            fetch_depth: 1
            sarif: semgrep.sarif
            artifact: semgrep-sarif
            category: semgrep
          - scan: trivy-fs
            check: dependency-scan
            fetch_depth: 1
            sarif: trivy-fs.sarif
            artifact: trivy-fs-sarif
            category: trivy-dependencies
    steps:
      - uses: actions/checkout@v6
        with:
          fetch-depth: ${{ matrix.fetch_depth }}
      - name: Run Gitleaks
        if: matrix.scan == 'gitleaks'
        uses: gitleaks/gitleaks-action@v3
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
          GITLEAKS_LICENSE: ${{ secrets.GITLEAKS_LICENSE }}
      - name: Scan source with Semgrep
        if: matrix.scan == 'semgrep'
        env:
          SEMGREP_SEND_METRICS: "off"
        run: |
          docker run --rm \
            -e SEMGREP_SEND_METRICS=off \
            -v "$PWD:/src" \
            -w /src \
            semgrep/semgrep:1.190.0 \
            semgrep scan --config p/javascript --config p/default --error --sarif --sarif-output=semgrep.sarif src public
      - name: Set cache date
        if: matrix.scan == 'trivy-fs'
        id: cache-date
        run: echo "date=$(date -u +%Y%m%d)" >> "$GITHUB_OUTPUT"
      - name: Restore Trivy vulnerability database cache
        if: matrix.scan == 'trivy-fs'
        uses: actions/cache@v6
        with:
          path: ~/.cache/trivy
          key: trivy-db-${{ runner.os }}-${{ steps.cache-date.outputs.date }}
          restore-keys: |
            trivy-db-${{ runner.os }}-
      - name: Scan dependencies with Trivy
        if: matrix.scan == 'trivy-fs'
        run: |
          mkdir -p "$HOME/.cache/trivy"
          docker run --rm \
            -v "$PWD:/repo" \
            -v "$HOME/.cache/trivy:/root/.cache/trivy" \
            aquasec/trivy:latest fs \
            --scanners vuln \
            --severity HIGH,CRITICAL \
            --format sarif \
            --output /repo/trivy-fs.sarif \
            --exit-code 1 \
            /repo
      - name: Upload SARIF artifact
        if: always() && matrix.scan != 'gitleaks'
        uses: actions/upload-artifact@v6
        with:
          name: ${{ matrix.artifact }}
          path: ${{ matrix.sarif }}
          if-no-files-found: warn
          retention-days: 7
      - name: Upload SARIF to code scanning
        if: always() && matrix.scan != 'gitleaks' && (github.event_name != 'pull_request' || github.event.pull_request.head.repo.full_name == github.repository)
        uses: github/codeql-action/upload-sarif@v4
        with:
          sarif_file: ${{ matrix.sarif }}
          category: ${{ matrix.category }}
```

- The excerpt is the complete `security` job from `.github/workflows/ci.yml`.
- The matrix uses `include` with no base variables, so each entry defines one complete leg.
- `scan` selects which steps run inside the leg.
- `check` sets the job `name` through `${{ matrix.check }}`, so the checks remain `gitleaks`, `semgrep`, and `dependency-scan`.
- Existing branch protection rules keep matching the same check names after the matrix replaces the separate jobs.
- `sarif`, `artifact`, and `category` exist only on the Semgrep and Trivy entries. Steps that read them are skipped for the Gitleaks leg.

## Permissions and checkouts

- A job-level `permissions` block applies to every leg of the matrix.
- The shared block grants `contents: read`, `pull-requests: write`, and `security-events: write`.
- Gitleaks uses `pull-requests: write` for review comments.
- Semgrep and Trivy use `security-events: write` for code scanning uploads.
- Each leg requests the union of the scopes used by the matrix. The cost is that Gitleaks also receives `security-events: write` and the scanners receive `pull-requests: write`.
- `actions/checkout@v6` reads `fetch-depth` from the matrix.
- The Gitleaks leg uses `fetch-depth: 0` because it scans the commit range around the pull request.
- The Semgrep and Trivy legs use `fetch-depth: 1` because they read the current files and lockfile only.
- Semgrep runs through `docker run` because a matrix job cannot change its job-level `container` per leg.
- The Semgrep command uses the same pinned image, rulesets, `--error`, SARIF output, and targets as the standalone job did.
- `matrix.scan` guards each scanner step, so one runner executes only the step for its leg.
- The artifact and code scanning upload steps are shared by the Semgrep and Trivy legs through `matrix.artifact`, `matrix.sarif`, and `matrix.category`.

## Cache reuse across scanners

- The `test` matrix already restores Bun package downloads from `~/.bun/install/cache`.
- The Trivy dependency scan and the Trivy image scan both download the same Trivy vulnerability database.
- The database lives in the Trivy container at `/root/.cache/trivy`.
- Each Trivy scan mounts `$HOME/.cache/trivy` on the runner into `/root/.cache/trivy`, so the downloaded database lands on the runner filesystem.
- `actions/cache@v6` restores `~/.cache/trivy` before the scan and saves it after a successful job when the exact key is missing.
- The key is `trivy-db-${{ runner.os }}-${{ steps.cache-date.outputs.date }}`.
- The `Set cache date` step writes the UTC date as `YYYYMMDD`.
- The date in the key creates one cache entry per day instead of one per run or one immutable entry forever.
- `restore-keys` is the prefix `trivy-db-${{ runner.os }}-`, so a new day restores the previous day's database before checking for updates.
- Trivy validates the database age and updates stale entries, so a restored database is a starting point, not a frozen copy.
- The cache is keyed per runner OS because the Trivy database and image are platform-independent in content, but keeping the OS in the key matches the other cache in the workflow.
- Cache entries from a branch are visible to that branch and the default branch. A pull request can restore a database cached by the default branch.
- The cache is an optimization only. The scan runs and exits non-zero with an empty cache or a stale cache.
- A failed scan does not save a new cache entry. The next successful run refills it.

## Image scan cache in the build job

- The `build` job performs the same Trivy database cache steps before `Scan image with Trivy`.
- The image scan mounts `$HOME/.cache/trivy` into `/root/.cache/trivy` in the same way as the dependency scan.
- Both scans use the same cache key prefix, so whichever runs first stores the database and the other restores it.
- The build job export, smoke test, and SARIF upload steps follow the image scan unchanged.

```yaml
      - name: Set cache date
        id: cache-date
        run: echo "date=$(date -u +%Y%m%d)" >> "$GITHUB_OUTPUT"
      - name: Restore Trivy vulnerability database cache
        uses: actions/cache@v6
        with:
          path: ~/.cache/trivy
          key: trivy-db-${{ runner.os }}-${{ steps.cache-date.outputs.date }}
          restore-keys: |
            trivy-db-${{ runner.os }}-
```

- The excerpt is from the `build` job in `.github/workflows/ci.yml`.

## Verification

- Open the workflow run and confirm the Actions graph shows `test (1.4.0)`, `test (1.4.5)`, `gitleaks`, `semgrep`, `dependency-scan`, and `build`.
- Confirm the three security legs run in parallel with each other and with the test matrix.
- Open the `dependency-scan` leg and confirm `Set cache date`, `Restore Trivy vulnerability database cache`, and `Scan dependencies with Trivy` ran.
- Confirm the first run prints a cache miss and saves an entry at the end of the job.
- Confirm a second run on the same UTC date prints `Cache restored from key` and reports shorter scan time.
- Open the `gitleaks` and `semgrep` legs and confirm only their scanner step ran.
- Confirm the matrix leg failure for one scanner does not cancel the other two legs because `fail-fast: false` is set.
- Confirm `release` waits for both `build` and the `security` matrix before pushing an image.
