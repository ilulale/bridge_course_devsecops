---
title: "SARIF uploads in the CI workflow"
order: 15
back: /lessons/sarif-and-code-scanning
---

# SARIF uploads in the CI workflow

## Code scanning permissions

- The workflow top-level `permissions` block grants `contents: read`.
- A job-level `permissions` block replaces the top-level block for that job.
- The `semgrep`, `dependency-scan`, and `build` jobs each set `permissions` with `contents: read` and `security-events: write`.
- `contents: read` allows `actions/checkout` to read the repository in the job.
- `security-events: write` allows `github/codeql-action/upload-sarif` to write code scanning analyses and alerts.
- The other jobs keep their existing scopes and do not request `security-events: write`.

## Code scanning upload conditions

- `github/codeql-action/upload-sarif@v4` reads the SARIF file from the job workspace and uploads it to GitHub code scanning.
- `sarif_file` names the report relative to the workspace.
- `category` assigns the upload to a named analysis, which separates uploads from different scanners or jobs.
- Each upload step uses `if: always() && (github.event_name != 'pull_request' || github.event.pull_request.head.repo.full_name == github.repository)`.
- `always()` runs the upload step even when the earlier scan step failed, so a failing scan still uploads its SARIF report.
- The second part of the condition skips pull requests from forks, where the workflow token is read-only.
- Same-repository pull requests have a writable token and the upload runs.
- Push runs on `main` match the `github.event_name != 'pull_request'` side of the condition and the upload runs.
- The condition applies only to the upload steps. The scan steps still decide the job result through their exit codes.

## Analysis categories

- The three upload steps use the categories `semgrep`, `trivy-dependencies`, and `trivy-image`.
- The two Trivy uploads share the Trivy tool name, so separate categories keep dependency findings and image findings in separate analyses.
- A category identifies the analysis in code scanning, and rerunning the same job and category replaces that analysis with the new upload.
- Code scanning alerts appear under Security -> Code scanning alerts for same-repository pull requests and `main`.

## Artifact fallback

- Each scan job first uploads its SARIF file with `actions/upload-artifact@v6` as `semgrep-sarif`, `trivy-fs-sarif`, or `trivy-image-sarif`.
- The artifact upload steps use `if: always()`, so the reports remain available when a scan step fails.
- Fork pull requests skip the code scanning upload and keep the artifact reports.
- A failing code scanning upload also leaves the artifact report available for download from the workflow run.
- The artifact steps keep the reports available when code scanning is not enabled on the repository.
- Artifacts are workflow files and do not create code scanning alerts.

## Semgrep job

The `semgrep` job uploads its SARIF report under the category `semgrep`.

```yaml
  semgrep:
    name: semgrep
    runs-on: ubuntu-latest
    permissions:
      contents: read
      security-events: write
    container:
      image: semgrep/semgrep:1.190.0
    env:
      SEMGREP_SEND_METRICS: "off"
    steps:
      - uses: actions/checkout@v6
      - name: Scan source with Semgrep
        run: semgrep scan --config p/javascript --config p/default --error --sarif --sarif-output=semgrep.sarif src public
      - name: Upload Semgrep SARIF artifact
        if: always()
        uses: actions/upload-artifact@v6
        with:
          name: semgrep-sarif
          path: semgrep.sarif
          if-no-files-found: warn
          retention-days: 7
      - name: Upload Semgrep SARIF
        if: always() && (github.event_name != 'pull_request' || github.event.pull_request.head.repo.full_name == github.repository)
        uses: github/codeql-action/upload-sarif@v4
        with:
          sarif_file: semgrep.sarif
          category: semgrep
```

- The scan step writes `semgrep.sarif` in the container workspace.
- The artifact step uploads `semgrep.sarif` as the `semgrep-sarif` artifact before the code scanning upload.
- The `Upload Semgrep SARIF` step reads `semgrep.sarif` and sends it to code scanning under the category `semgrep`.
- `--error` makes the scan step exit non-zero on findings. The upload steps with `if: always()` still run after that failure.
- The `semgrep` job has no `needs` key and does not wait for the `test` matrix, `gitleaks`, `dependency-scan`, or `build`.

## Dependency scan job

The `dependency-scan` job uploads its SARIF report under the category `trivy-dependencies`.

```yaml
  dependency-scan:
    name: dependency-scan
    runs-on: ubuntu-latest
    permissions:
      contents: read
      security-events: write
    steps:
      - uses: actions/checkout@v5
      - name: Scan dependencies with Trivy
        run: >-
          docker run --rm
          -v "$PWD:/repo"
          aquasec/trivy:latest fs
          --scanners vuln
          --severity HIGH,CRITICAL
          --format sarif
          --output /repo/trivy-fs.sarif
          --exit-code 1
          /repo
      - name: Upload dependency SARIF artifact
        if: always()
        uses: actions/upload-artifact@v6
        with:
          name: trivy-fs-sarif
          path: trivy-fs.sarif
          if-no-files-found: warn
          retention-days: 7
      - name: Upload Trivy dependency SARIF
        if: always() && (github.event_name != 'pull_request' || github.event.pull_request.head.repo.full_name == github.repository)
        uses: github/codeql-action/upload-sarif@v4
        with:
          sarif_file: trivy-fs.sarif
          category: trivy-dependencies
```

- The scan step writes `trivy-fs.sarif` into the workspace through the `/repo` mount.
- The artifact step uploads `trivy-fs.sarif` as the `trivy-fs-sarif` artifact before the code scanning upload.
- The `Upload Trivy dependency SARIF` step reads `trivy-fs.sarif` and sends it to code scanning under the category `trivy-dependencies`.
- The `dependency-scan` job has no `needs` key and does not wait for the `test` matrix, `gitleaks`, `semgrep`, or `build`.

## Image scan in the build job

The `build` job sets job-level permissions that cover the Trivy image scan and both SARIF upload steps.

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

- `build` runs after `test` through `needs: test`.
- The job-level `permissions` block applies to every step in `build`, including the image scan and the upload steps.

```yaml
      - name: Scan image with Trivy
        run: >-
          docker run --rm
          -v /var/run/docker.sock:/var/run/docker.sock
          -v "$PWD:/repo"
          aquasec/trivy:latest image
          --scanners vuln
          --severity HIGH,CRITICAL
          --ignore-unfixed
          --format sarif
          --output /repo/trivy-image.sarif
          --exit-code 1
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

- The image scan step runs after `Build image` and before `Start container and smoke test`, and writes `trivy-image.sarif` into the workspace through the `/repo` mount.
- The artifact step uploads `trivy-image.sarif` as the `trivy-image-sarif` artifact before the code scanning upload.
- The `Upload Trivy image SARIF` step reads `trivy-image.sarif` and sends it to code scanning under the category `trivy-image`.
- `--exit-code 1` fails `build` on a fixed high or critical finding. The upload steps with `if: always()` still run and keep the report available.

## Viewing pull request alerts

- The code scanning alerts page filters to the default branch by default, so an alert uploaded on a pull request branch does not appear in the initial list.
- Change the alert filter to `pr:<number>` or `branch:<branch>` to show the pull request alerts.
- The pull request Checks page shows the annotations introduced by the pull request.
- The `View all branch alerts` link on the pull request Checks page opens the code scanning alerts page with the pull request filter applied.
