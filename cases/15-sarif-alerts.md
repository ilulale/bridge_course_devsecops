---
title: "SARIF uploads in the CI workflow"
order: 15
back: /lessons/sarif-and-code-scanning
---

# SARIF uploads in the CI workflow

## Code scanning permissions

- The workflow top-level `permissions` block grants `contents: read`.
- A job-level `permissions` block replaces the top-level block for that job.
- The `security` matrix job and the `build` job set job-level permissions with `security-events: write`.
- The `security` matrix also requests `pull-requests: write` for the Gitleaks action and the pull request comment jobs use separate scopes.
- `contents: read` allows `actions/checkout` to read the repository in the job.
- `security-events: write` allows `github/codeql-action/upload-sarif` to write code scanning analyses and alerts.
- The `test`, comment, `release`, and `deploy` jobs keep their own scopes and do not request `security-events: write`.

```yaml
  security:
    name: ${{ matrix.check }}
    runs-on: ubuntu-latest
    permissions:
      contents: read
      pull-requests: write
      security-events: write
```

- The excerpt is the header of the `security` matrix job in `.github/workflows/ci.yml`.
- The Semgrep and Trivy `fs` legs run inside this job and inherit its permissions.
- The Gitleaks leg shares the same permissions even though it does not upload SARIF to code scanning.

## Analysis entries in the matrix

```yaml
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
```

- These entries are from the `security` matrix in `.github/workflows/ci.yml`.
- `sarif` names the report file produced by the leg and read by the upload steps.
- `artifact` names the workflow artifact that keeps the report as a fallback.
- `category` assigns the code scanning analysis name. Semgrep uses `semgrep` and Trivy `fs` uses `trivy-dependencies`.

## Shared SARIF steps

```yaml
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

- These excerpts are the shared upload steps at the end of the `security` job.
- `matrix.scan != 'gitleaks'` skips both steps on the Gitleaks leg, which uploads its own SARIF through the action.
- The artifact step reads `matrix.sarif` and uploads it as `matrix.artifact`. Semgrep produces `semgrep-sarif` and Trivy produces `trivy-fs-sarif`.
- `if: always()` runs both upload steps even when the scanner step failed.
- The code scanning upload uses `matrix.sarif` and `matrix.category`. Semgrep uploads under `semgrep` and Trivy under `trivy-dependencies`.
- The second condition skips pull requests from forks, where the workflow token is read-only.
- Same-repository pull requests have a writable token and the upload runs.
- Push runs on `main` match the `github.event_name != 'pull_request'` side of the condition and the upload runs.
- The artifact upload keeps a report available when code scanning is disabled, fork permissions block the upload, or the code scanning upload fails.

## Image scan in the build job

```yaml
  build:
    needs: test
    runs-on: ubuntu-latest
    permissions:
      contents: read
      security-events: write
    steps:
      - uses: actions/checkout@v5
```

- This excerpt is the start of the `build` job in `.github/workflows/ci.yml`.
- `build` runs after `test` through `needs: test`.
- The job-level `permissions` block applies to every step in `build`, including the image scan and the upload steps.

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
      - name: Upload image SARIF artifact
        if: always()
        uses: actions/upload-artifact@v6
        with:
          name: trivy-image-sarif
          path: trivy-image.sarif
          if-no-files-found: warn
          retention-days: 7
      - name: Upload Trivy image SARIF
        if: always() && (github.event_name != 'pull_request' || github.event.pull_request.head.repo.full_name == github.repository)
        uses: github/codeql-action/upload-sarif@v4
        with:
          sarif_file: trivy-image.sarif
          category: trivy-image
```

- This excerpt is the complete image scan and SARIF upload sequence from the `build` job.
- The image scan step runs after `Build image` and before `Start container and smoke test`, and writes `trivy-image.sarif` into the workspace through the `/repo` mount.
- The image scan mounts `$HOME/.cache/trivy` into the container so it reuses the cached vulnerability database.
- The artifact step uploads `trivy-image.sarif` as the `trivy-image-sarif` artifact before the code scanning upload.
- The `Upload Trivy image SARIF` step reads `trivy-image.sarif` and sends it to code scanning under the category `trivy-image`.
- The three upload categories remain `semgrep`, `trivy-dependencies`, and `trivy-image`, which label the three analyses in the Security tab.
- `--exit-code 1` fails `build` on a fixed high or critical finding. The upload steps with `if: always()` still run and keep the report available.

## Viewing pull request alerts

- The code scanning alerts page filters to the default branch by default, so an alert uploaded on a pull request branch does not appear in the initial list.
- Change the alert filter to `pr:<number>` or `branch:<branch>` to show the pull request alerts.
- The pull request Checks page shows the annotations introduced by the pull request.
- The `View all branch alerts` link on the pull request Checks page opens the code scanning alerts page with the pull request filter applied.
