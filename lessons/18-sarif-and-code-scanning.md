---
title: "SARIF and GitHub code scanning"
order: 18
---

# SARIF and GitHub code scanning

## Structured findings and SARIF

- A scanner log is written for a person reading the job output. The rule name, file, line, and severity are text in the log, and another tool cannot reliably parse that text.
- Structured output records the same finding as typed fields. A field has a fixed name and meaning, such as `ruleId`, `level`, `uri`, and `startLine`.
- SARIF, the Static Analysis Results Interchange Format, is an OASIS standard JSON schema for static analysis and security tool results.
- GitHub code scanning reads SARIF version `2.1.0`. Other SARIF versions are rejected on upload.
- A SARIF file contains a `runs` array. Each run describes one execution of one tool against one set of files.
- Inside a run, `tool.driver` names the scanner and its version and lists the rules under `rules`.
- The `results` array lists each finding. A result names its `ruleId`, its `level`, a `message`, and one or more `locations`.
- A location contains `physicalLocation.artifactLocation.uri` for the file path and `region.startLine` for the line number. A region can also include the end line, column, and a code excerpt.
- A rule entry can carry a `properties` object. Code scanning reads properties such as `security-severity` to classify alert severity.
- Results can include `partialFingerprints`, which are hashes of the finding context. Code scanning uses them to keep an alert tied to the same finding when surrounding lines move.

The excerpt below shows the fields code scanning uses from a Semgrep result. The rule identifier matches the `eval` rule from [Static analysis with Semgrep](/lessons/static-analysis-with-semgrep).

```json
{
  "version": "2.1.0",
  "runs": [
    {
      "tool": {
        "driver": {
          "name": "Semgrep",
          "rules": [
            {
              "id": "javascript.lang.security.detect-eval-with-expression.detect-eval-with-expression"
            }
          ]
        }
      },
      "results": [
        {
          "ruleId": "javascript.lang.security.detect-eval-with-expression.detect-eval-with-expression",
          "level": "error",
          "message": { "text": "Detected the use of eval()." },
          "locations": [
            {
              "physicalLocation": {
                "artifactLocation": { "uri": "src/routes/cases.js" },
                "region": { "startLine": 42 }
              }
            }
          ]
        }
      ]
    }
  ]
}
```

- The `level` field uses the SARIF values `error`, `warning`, and `note`. Semgrep maps its severity labels onto these values.
- Trivy writes its vulnerability results in the same SARIF structure. Each CVE becomes a result whose rule identifier is the vulnerability identifier and whose location names the affected manifest, lockfile, or package.
- Structured findings let one interface ingest findings from different scanners, link each finding to a file and line, and track the finding across runs.
- The scanner exit code remains the gate decision. Structured output adds reporting and tracking around that decision.

## How GitHub code scanning stores alerts

- Code scanning imports SARIF results and stores them as code scanning alerts in the repository Security tab.
- An alert records the tool, rule, severity, location, message, and every run where the result appeared.
- Uploading the same result again updates the existing alert and adds an occurrence entry instead of creating a duplicate.
- A result uploaded from a pull request appears in the pull request annotations and on the pull request branch. After merge, the run on `main` creates the default-branch alert.
- When a scan of the default branch no longer reports a finding, code scanning closes the matching alert automatically.
- The Security tab does not block merges by itself. The scan step still exits non-zero on policy findings, and the job check blocks the merge when branch protection requires it.
- Code scanning is available on public repositories. Private repositories need a GitHub Code Security or GitHub Advanced Security license before SARIF uploads create alerts.
- Uploading SARIF also needs the `security-events: write` permission, which the scanning jobs in the earlier lessons do not request.

## Permissions for SARIF uploads

- The workflow top-level `permissions` block grants `contents: read` to every job.
- A job that defines its own `permissions` block replaces the top-level block for that job. The job must list every scope it needs, including `contents: read`.
- `security-events: write` lets the job upload SARIF and create or update code scanning alerts.
- `github/codeql-action/upload-sarif` reads the SARIF file from the job workspace and uploads it with the workflow token.
- Adding `security-events: write` only to scan jobs keeps other jobs with the narrower read-only token.
- Pull requests from forks receive a read-only token even when a job requests `security-events: write`, so the upload step fails on those runs.
- A job that only uploads a SARIF artifact with `actions/upload-artifact` needs no `security-events` permission because the artifact belongs to the workflow run, not to code scanning.

## Semgrep SARIF job

- The `semgrep` job from the static analysis lesson runs `semgrep scan --config p/javascript --config p/default --error --sarif --sarif-output=semgrep.sarif src public` inside the pinned `semgrep/semgrep:1.190.0` container.
- `--sarif` selects SARIF output, and `--sarif-output=semgrep.sarif` writes the report to that file in the workspace.
- `--error` still makes the scan step exit with code 1 when any rule matches, so the job fails as a gate.
- The upload step uses `if: always()` so the SARIF report uploads even when the scan step exited non-zero. Without that condition, a failed scan would skip the upload and the finding would never appear in the Security tab.
- The `category` input labels the uploaded analysis. It separates this Semgrep upload from other uploads and appears with the tool name in the Security tab.
- The `sarif_file` input is the path relative to the workspace.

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
        if: always()
        uses: github/codeql-action/upload-sarif@v4
        with:
          sarif_file: semgrep.sarif
          category: semgrep
```

- The scan step fails the job when a rule matches. The upload step runs after the failure and sends the same result to code scanning.
- A clean scan writes a SARIF file with an empty `results` array. The upload still runs and confirms that no alerts remain for this analysis.
- If the scan step fails before writing a file, such as on an invalid configuration or a missing checkout, the upload step also fails because `semgrep.sarif` does not exist.
- The SARIF file remains a normal workflow file that can be inspected in the job workspace or uploaded as an artifact.

## Trivy SARIF scans

- The Trivy dependency scan reads the manifest and lockfile with `trivy fs`. The image scan reads the built container image with `trivy image`.
- `--format sarif` selects SARIF output for either Trivy command, and `--output` names the report file.
- `--exit-code 1` with `--severity CRITICAL` keeps the failing gate on critical vulnerabilities while the SARIF report contains every severity level that Trivy reports.
- Trivy scans dependencies from the repository checkout and can run in its own job beside `test`.
- Trivy 0.50 and later enable secret scanning for `trivy fs` by default. Adding `--scanners vuln` limits the dependency scan to vulnerable packages, leaving credential detection to Gitleaks.
- Each Trivy job uses its own `category` value because both jobs report under the same Trivy tool name.
- The dependency job writes `trivy-fs.sarif` to the workspace through a bind mount of the repository at `/repo`.

```yaml
  trivy-dependencies:
    name: trivy (dependencies)
    runs-on: ubuntu-latest
    permissions:
      contents: read
      security-events: write
    steps:
      - uses: actions/checkout@v6
      - name: Scan dependencies with Trivy
        run: |
          docker run --rm -v "$PWD:/repo" aquasec/trivy:latest fs \
            --scanners vuln --exit-code 1 --severity CRITICAL \
            --format sarif --output /repo/trivy-fs.sarif /repo
      - name: Upload Trivy dependency SARIF
        if: always()
        uses: github/codeql-action/upload-sarif@v4
        with:
          sarif_file: trivy-fs.sarif
          category: trivy-dependencies
```

- The image scan belongs in the `build` job after `docker build -t lesson-server:ci .` and before the image artifact is exported.
- The Trivy container reaches the host Docker daemon through the mounted Docker socket, so it can inspect the image that the previous step built.
- The report directory mount writes `trivy-image.sarif` into the workspace for the upload step.
- The `build` job has no job-level `permissions` block today, so it inherits the top-level `contents: read`. Adding `permissions` requires listing both `contents: read` and `security-events: write`.

```yaml
  build:
    needs: test
    runs-on: ubuntu-latest
    permissions:
      contents: read
      security-events: write
    steps:
      - uses: actions/checkout@v5
      - name: Build image
        run: docker build -t lesson-server:ci .
      - name: Scan image with Trivy
        run: |
          docker run --rm \
            -v /var/run/docker.sock:/var/run/docker.sock \
            -v "$PWD:/reports" \
            aquasec/trivy:latest image \
            --exit-code 1 --severity CRITICAL \
            --format sarif --output /reports/trivy-image.sarif \
            lesson-server:ci
      - name: Upload Trivy image SARIF
        if: always()
        uses: github/codeql-action/upload-sarif@v4
        with:
          sarif_file: trivy-image.sarif
          category: trivy-image
```

- The image scan step fails the `build` job on a critical vulnerability, so the export step, the `release` job, and the `deploy` job do not run for that commit.
- The upload step still runs after the failed scan and records the vulnerable image findings in the Security tab.
- The existing check and smoke test steps remain between the build and the scan, so an image that fails its tests never reaches Trivy.

## Alert categories and duplicates

- A SARIF upload is stored under the tool name and the category supplied by the workflow.
- Two Trivy uploads without distinct categories share the same tool name. Findings from dependency and image scans then appear under one combined analysis and cannot be filtered as separate scans.
- The `category` input sets the analysis category for the whole uploaded SARIF file. A single upload cannot split results into several categories.
- Re-running the same job for the same commit and category replaces that analysis with the new upload and updates its alerts in place.
- A result with the same tool, rule, and code location as an existing alert updates that alert. GitHub does not open a second alert for the same finding in the same analysis.
- SARIF `partialFingerprints` help code scanning follow a result when lines shift in a later commit. Without a matching fingerprint, a moved finding can appear as a new alert and the previous alert closes.
- Pull request uploads and `main` branch uploads are separate refs. The same finding can appear on both, with the pull request alert visible in the pull request and the default-branch alert visible in the repository alert list.
- A matrix job that uploads once per matrix value needs a category per value, such as `semgrep-bun-1.4.0`. Otherwise the uploads overwrite each other under the same tool and category.
- The `automationDetails.id` field inside SARIF can also carry an analysis identifier. The `category` input on the upload action is the simpler setting because it does not require editing the report.

## Viewing and triaging alerts

- Open the repository Security tab and select Code scanning alerts in the sidebar.
- The alert list can be filtered by branch, tool, rule, severity, state, and assignee.
- Selecting an alert shows the rule description, severity, the matched location with surrounding code, the full message, the workflow run that produced it, and the history of occurrences.
- Severity comes from the rule metadata. GitHub maps the SARIF level and any `security-severity` property on the rule to an alert severity. Trivy derives its severity from the advisory and CVSS score.
- Alert states are open, dismissed, and closed. An alert closes automatically when the default branch scan stops reporting the finding.
- Dismissing an alert requires a reason, such as false positive, used in tests, or won't fix. The reason is recorded on the alert timeline for reviewers.
- Dismissing an alert does not change the scanner exit code. A finding that still fails the scan step must be fixed or the rule configuration changed before the required check turns green.
- On a pull request, code scanning annotations appear in the Files changed tab and in the check summary beside the changed lines.
- A finding dismissed on the default branch stays visible in the alert history. Review dismissed alerts when rules change or code is refactored.
- Security alert access follows repository permissions. Public repositories show code scanning alerts to anyone, and private repositories require read access for viewing and write access or the security manager role for dismissal.

## Artifact fallback when code scanning is unavailable

- Code scanning is unavailable on a private repository without a Code Security or Advanced Security license. The upload action fails with a message stating that code scanning is not enabled, and no alerts appear in the Security tab.
- Pull requests from forks run with a read-only token. The upload action fails with a permissions error even when the repository has code scanning enabled.
- An organization policy or an older GitHub Enterprise Server version can also disable SARIF upload.
- In these cases the scanner step still exits non-zero and the required check still blocks the merge. Only the alert tracking is lost.
- Uploading the SARIF file as a workflow artifact keeps the structured report available for download from the run page.
- The artifact step uses `actions/upload-artifact@v6` with `if: always()`, so the report is kept even when the scan step failed and the job shows a red check.
- An artifact is not indexed by code scanning. It creates no alert, no pull request annotation, and no automatic closure. Triage happens by opening the downloaded SARIF file against the failing job log.
- Use the artifact step in place of the upload-sarif step on repositories without code scanning. Keeping both steps on the same repository adds a duplicate copy of every report to the workflow run.

```yaml
  semgrep:
    name: semgrep
    runs-on: ubuntu-latest
    permissions:
      contents: read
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
```

- The `if-no-files-found: warn` setting keeps the upload step from masking the original scan failure when no report was written.
- The `retention-days: 7` value matches the test report and image artifacts in the CI workflow.
- Apply the same pattern to each Trivy scan by changing the artifact name and the `path` to `trivy-fs.sarif` or `trivy-image.sarif`.
- On a repository with code scanning enabled, guard the upload-sarif step against fork pull requests and let the artifact step cover all runs.

```yaml
      - name: Upload Semgrep SARIF
        if: always() && (github.event_name != 'pull_request' || github.event.pull_request.head.repo.full_name == github.repository)
        uses: github/codeql-action/upload-sarif@v4
        with:
          sarif_file: semgrep.sarif
          category: semgrep
      - name: Upload Semgrep SARIF artifact
        if: always()
        uses: actions/upload-artifact@v6
        with:
          name: semgrep-sarif
          path: semgrep.sarif
          if-no-files-found: warn
          retention-days: 7
```

- The condition compares the pull request head repository with the base repository. A pull request from the same repository has a write token and uploads to code scanning. A fork pull request skips the upload-sarif step and keeps only the artifact.
- Push runs on `main` match the `github.event_name != 'pull_request'` side and upload normally.
- Code scanning on the default branch tracks the fixed state of alerts only when uploads keep running on `push` to `main`.
