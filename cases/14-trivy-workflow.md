---
title: "Trivy in the CI workflow"
order: 14
back: /lessons/supply-chain-and-container-scanning
---

# Trivy in the CI workflow

## Dependency scan matrix entry

```yaml
          - scan: trivy-fs
            check: dependency-scan
            fetch_depth: 1
            sarif: trivy-fs.sarif
            artifact: trivy-fs-sarif
            category: trivy-dependencies
```

- This entry is from the `security` matrix in `.github/workflows/ci.yml`.
- `check: dependency-scan` keeps the existing check name after the move into the shared matrix.
- `fetch-depth: 1` checks out the commit under test. Trivy reads `package.json` and `bun.lock`, not git history.
- `sarif`, `artifact`, and `category` feed the shared upload steps at the end of the `security` job.

## Dependency scan cache and scan steps

```yaml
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
```

- This excerpt contains the complete Trivy cache and dependency scan steps from the `security` job.
- `Set cache date` writes the UTC date as `YYYYMMDD` to the step output.
- `Restore Trivy vulnerability database cache` restores `~/.cache/trivy` with the key `trivy-db-<os>-<date>` and falls back to the newest matching prefix.
- Mounting `$HOME/.cache/trivy` at `/root/.cache/trivy` makes the Trivy container write its database into the cached host directory.
- `--scanners vuln` limits the scan to language and operating system package vulnerabilities found through manifests and lockfiles.
- `--severity HIGH,CRITICAL` filters the report and the exit code gate to high and critical findings.
- `--format sarif` selects the SARIF report format.
- `--output /repo/trivy-fs.sarif` writes the report into the mounted workspace so later steps and artifacts can read it.
- `--exit-code 1` makes Trivy exit non-zero when any finding passes the severity filter, which fails the step and the `dependency-scan` leg.
- A failed leg reports a failed `dependency-scan` check on the commit.
- `actions/upload-artifact@v6` uploads the SARIF file as the `trivy-fs-sarif` artifact.
- The artifact upload uses `if: always() && matrix.scan != 'gitleaks'`, so the report is kept even when the scan fails.

## Image scan and cache steps in the build job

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

- These cache steps are from the `build` job in `.github/workflows/ci.yml`.
- They use the same key scheme as the dependency scan leg, so both jobs share one daily database cache entry.

```yaml
      - name: Scan image with Trivy
        run: |
          mkdir -p "$HOME/.cache/trivy"
          docker run --rm \
            -v /var/run/docker.sock:/var/run/docker.sock \
            -v "$PWD:/repo" \
            -v "$HOME/.cache/trivy:/root/.cache/trivy" \
            aquasec/trivy:latest image \
            --scanners vuln \
            --severity HIGH,CRITICAL \
            --ignore-unfixed \
            --format sarif \
            --output /repo/trivy-image.sarif \
            --exit-code 1 \
            lesson-server:ci
```

- This excerpt is the complete Trivy image scan step from the `build` job.
- The step sits directly after `Build image` and before `Start container and smoke test`, `Verify container user`, and the artifact export steps.
- The mount of `/var/run/docker.sock` lets the Trivy container query the local Docker daemon and read the `lesson-server:ci` image built in the previous step.
- The mount of the workspace at `/repo` lets Trivy write `trivy-image.sarif` into the job workspace.
- The mount of `$HOME/.cache/trivy` at `/root/.cache/trivy` reuses the cached vulnerability database.
- `--ignore-unfixed` excludes findings that have no published fixed version so vendor advisories without an upgrade path do not block every run.
- `--output /repo/trivy-image.sarif` writes the SARIF report for the pull request comment job.
- `--exit-code 1` fails the step when at least one fixed high or critical finding remains.
- Because the scan runs before the smoke tests, a vulnerable image fails the job before container startup.
- Because the scan runs before the export and upload steps, a failed scan prevents the image tar artifact from being produced.
- The upload step uses `if: always()` so the image SARIF report is kept even when the scan fails.

## Release and deploy gating

- The `release` job declares `needs: [build, security]` and the deploy job depends on `release`.
- A failing image scan fails `build`, so `release` and `deploy` do not run and the image is never pushed to GHCR or deployed to Render.
- A failing `dependency-scan`, `gitleaks`, or `semgrep` leg fails the `security` matrix, so `release` and `deploy` do not run.
- On a pull request, a failing `dependency-scan` or `build` check reports failure on the commit. Requiring those checks in branch protection blocks the merge.
- Both Trivy scans use the same `HIGH,CRITICAL` threshold, so the gate accepts and rejects the same severities for dependencies and image contents.

## Pull request comment job

- The `trivy-comment` job runs after the `security` matrix and `build` with `needs: [security, build]`.
- `if: always() && github.event_name == 'pull_request'` runs the comment job even when a scan failed or `build` was skipped.
- The job downloads the `trivy-fs-sarif` and `trivy-image-sarif` artifacts into `trivy-reports`.
- `actions/github-script@v9` reads `trivy-reports/trivy-fs.sarif` and `trivy-reports/trivy-image.sarif` and combines their findings into one comment.
- The comment starts with the hidden marker `<!-- trivy-report -->`.
- Each finding shows severity, package and installed version, file and line, vulnerability link, description, and fixed version.
- Findings are grouped under `Dependencies (trivy fs)` and `Container image (trivy image)` headings and sorted from critical to low.
- The script updates an existing bot comment with the marker instead of posting a new comment on every push.
- A clean scan removes the existing comment. If neither report exists, the job leaves a comment pointing to the scan job logs.
- `pull-requests: write` permits creating, updating, and deleting the pull request comment.
- The comment lists up to 25 findings and points to both report artifacts when the reports contain more.
- The [security scan matrix](/cases/security-scan-matrix) page documents the matrix structure and shared caching, and the [workflow file](https://github.com/ilulale/bridge_course_devsecops/blob/main/.github/workflows/ci.yml) contains the complete script.
