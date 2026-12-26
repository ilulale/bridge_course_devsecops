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
- A pull request from the same repository receives a write token, so its SARIF upload succeeds. The findings appear as annotations on the pull request and as alerts on the pull request branch in the Security tab.
- After merge, the run on `main` creates the default-branch alert. The default branch scan controls automatic closure.
- When a scan of the default branch no longer reports a finding, code scanning closes the matching alert automatically.
- The Security tab does not block merges by itself. The scan step still exits non-zero on policy findings, and the job check blocks the merge when branch protection requires it.
- Code scanning is available on public repositories. Private repositories need a GitHub Code Security or GitHub Advanced Security license before SARIF uploads create alerts.
- Uploading SARIF needs the `security-events: write` permission. The `security` matrix job and the `build` job in `.github/workflows/ci.yml` request it.
- The `test/sarif-alert` branch adds an eval finding and exercises the code scanning upload on its pull request. The pull request shows the Semgrep annotation on the changed source and an open alert in the Security tab under the `semgrep` analysis.

## Permissions for SARIF uploads

- The workflow top-level `permissions` block grants `contents: read` to every job.
- A job that defines its own `permissions` block replaces the top-level block for that job. The job must list every scope it needs, including `contents: read`.
- `security-events: write` lets the job upload SARIF and create or update code scanning alerts.
- `github/codeql-action/upload-sarif@v4` reads the SARIF file from the job workspace and uploads it with the workflow token.
- Adding `security-events: write` only to scan jobs keeps other jobs with the narrower read-only token.
- Pull requests from forks receive a read-only token even when a job requests `security-events: write`, so the upload step fails on those runs.
- The upload steps guard against that failure with `if: always() && (github.event_name != 'pull_request' || github.event.pull_request.head.repo.full_name == github.repository)`. The condition runs the upload on push events and same-repository pull requests, skips it on fork pull requests, and still runs it after a failed scan.
- A job that only uploads a SARIF artifact with `actions/upload-artifact` needs no `security-events` permission because the artifact belongs to the workflow run, not to code scanning.

## SARIF uploads in the CI workflow

- The [SARIF uploads in the CI workflow](/cases/sarif-alerts) page walks through the upload steps and complete job excerpts from `.github/workflows/ci.yml`.
- The `security` matrix job runs the Semgrep and Trivy `fs` scans, and one shared `Upload SARIF to code scanning` step uploads each leg through `matrix.sarif` and `matrix.category`.
- The `build` job runs `github/codeql-action/upload-sarif@v4` after the image scan.
- The uploads use the categories `semgrep`, `trivy-dependencies`, and `trivy-image`, which label the three analyses in the Security tab.
- The Semgrep scan writes `semgrep.sarif` with `--sarif --sarif-output=semgrep.sarif`. The dependency scan writes `trivy-fs.sarif` and the image scan writes `trivy-image.sarif` with `--format sarif`.
- The scan exit codes remain the gate. Semgrep keeps `--error`, and both Trivy scans keep `--exit-code 1`.
- The upload steps use `if: always()` with the fork guard, so findings reach code scanning even when the scan step fails. Without that condition, a failed scan would skip the upload.
- The `sarif_file` input is the path relative to the workspace, and the `category` input labels the uploaded analysis.
- A clean scan writes a SARIF file with an empty `results` array. The upload still runs and confirms that no alerts remain for that analysis.
- If the scan step fails before writing a report file, such as on an invalid configuration or missing checkout, the upload step also fails because the file does not exist.
- The `semgrep` leg scans source with Semgrep rules, the `dependency-scan` leg reads manifests and lockfiles from its checkout, and the image scan runs in `build` after `docker build`. Each leg produces a separate SARIF report from a different artifact.
- The `security` matrix runs beside `test` without a `needs` key. The image scan runs in `build` before image export, so a critical vulnerability fails `build` and stops `release` and `deploy`.
- The `release` job declares `needs: [build, security]`, so a failing Semgrep or dependency scan leg also stops the image from being pushed or deployed.
- Trivy 0.50 and later enable secret scanning for `trivy fs` by default. `--scanners vuln` limits the dependency scan to vulnerable packages, leaving credential detection to Gitleaks. The image scan uses `--ignore-unfixed` to skip advisories with no fixed version.
- The Semgrep and Trivy `fs` legs upload their SARIF files through one shared `Upload SARIF artifact` step with `actions/upload-artifact@v6`. The image scan uploads its report in `build`. The artifacts remain alongside the code scanning uploads.

## Alert categories and duplicates

- A SARIF upload is stored under the tool name and the category supplied by the workflow.
- Two Trivy uploads without distinct categories share the same tool name. Findings from dependency and image scans then appear under one combined analysis and cannot be filtered as separate scans.
- The `category` input sets the analysis category for the whole uploaded SARIF file. A single upload cannot split results into several categories.
- Re-running the same job for the same commit and category replaces that analysis with the new upload and updates its alerts in place.
- A result with the same tool, rule, and code location as an existing alert updates that alert. GitHub does not open a second alert for the same finding in the same analysis.
- SARIF `partialFingerprints` help code scanning follow a result when lines shift in a later commit. Without a matching fingerprint, a moved finding can appear as a new alert and the previous alert closes.
- Pull request uploads and `main` branch uploads are separate refs. The same finding can appear on both, with the pull request alert visible in the pull request and the default-branch alert visible in the repository alert list.
- A matrix job that uploads once per matrix value needs a category per value. Otherwise the uploads overwrite each other under the same tool and category.

## Viewing and triaging alerts

- Open the repository Security tab and select Code scanning alerts in the sidebar.
- The alert list can be filtered by branch, tool, rule, severity, state, and assignee.
- The code scanning alerts page filters to the default branch by default. An alert uploaded from a pull request branch appears only when the alert filter includes that branch or pull request, such as `branch:test/sarif-alert` or `pr:10`.
- A pull request check page shows the annotations introduced by the pull request. The "View all branch alerts" link applies the pull request filter to the code scanning alerts page.
- The [Semgrep OSS check run on pull request #10](https://github.com/ilulale/bridge_course_devsecops/pull/10/checks?check_run_id=160536166836) shows the annotations uploaded from the Semgrep SARIF report.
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
- Pull requests from forks run with a read-only token. The fork guard skips the upload-sarif step on those runs even when the repository has code scanning enabled.
- An organization policy or an older GitHub Enterprise Server version can also disable SARIF upload.
- In these cases the scanner step still exits non-zero and the required check still blocks the merge. Only the alert tracking is lost.
- Uploading the SARIF file as a workflow artifact keeps the structured report available for download from the run page.
- The artifact step uses `actions/upload-artifact@v6` with `if: always()`, so the report is kept even when the scan step failed and the job shows a red check.
- An artifact is not indexed by code scanning. It creates no alert, no pull request annotation, and no automatic closure. Triage happens by opening the downloaded SARIF file against the failing job log.
- The workflow keeps the artifact step alongside the upload-sarif step in each scan job, so the report is available on push runs, same-repository pull requests, and fork pull requests.
- The `if-no-files-found: warn` setting keeps the upload step from masking the original scan failure when no report was written.
- The `retention-days: 7` value matches the test report and image artifacts in the CI workflow.
- The guard condition compares the pull request head repository with the base repository. A pull request from the same repository has a write token and uploads to code scanning. A fork pull request skips the upload-sarif step and keeps only the artifact.
- Push runs on `main` match the `github.event_name != 'pull_request'` side and upload normally.
- Code scanning on the default branch tracks the fixed state of alerts only when uploads keep running on `push` to `main`.
