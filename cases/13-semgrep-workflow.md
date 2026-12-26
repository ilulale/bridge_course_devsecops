---
title: "Semgrep in the CI workflow"
order: 13
back: /lessons/static-analysis-with-semgrep
---

# Semgrep in the CI workflow

## Job excerpt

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

- The excerpt is the complete `semgrep` job from `.github/workflows/ci.yml`.
- The job has no `needs` key, so it does not wait for the `test` matrix, `gitleaks`, or `build`.
- The workflow triggers on `pull_request` to `main` and on `push` to `main`.

## Container and options

- `container.image` runs every step inside `semgrep/semgrep:1.190.0`, which pins the Semgrep CLI version and provides the `semgrep` command on the path.
- The job-level `permissions` block replaces the top-level block with `contents: read` for checkout in the container and `security-events: write` for the code scanning upload.
- `SEMGREP_SEND_METRICS` set to `off` disables usage metrics upload for the registry rulesets.
- `actions/checkout@v6` places the pull request or branch commit in the container working directory.

## Scan step

- `semgrep scan` runs the rules selected by the two `--config` flags.
- `--config p/javascript` loads the JavaScript and TypeScript ruleset.
- `--config p/default` loads the broader community ruleset that includes the `eval` detection rule.
- The targets `src` and `public` limit the scan to the application JavaScript source.
- `--error` makes `semgrep scan` finish with exit code 1 when any finding is reported.
- Without `--error`, `semgrep scan` finishes with exit code 0 when the scan completes even if it reports findings.
- `--sarif` selects SARIF output and `--sarif-output=semgrep.sarif` writes the report in the container workspace.
- A non-zero exit fails the step, fails the job, and reports a failed `semgrep` check on the commit.
- A scan error such as an invalid configuration also exits non-zero and fails the job.

## Artifact upload

- `actions/upload-artifact@v6` uploads `semgrep.sarif` under the artifact name `semgrep-sarif`.
- The upload step runs with `if: always()`, so the SARIF report is kept even when the scan step fails.
- The artifact path equals the `--sarif-output` file written by the scan step.
- `if-no-files-found: warn` keeps the upload step from masking the original scan failure when no report was written.
- `retention-days: 7` matches the other report and image artifacts in the workflow.

## Code scanning upload

- `github/codeql-action/upload-sarif@v4` uploads `semgrep.sarif` to GitHub code scanning with the category `semgrep`.
- The upload step runs after the artifact step with `if: always()`, so the SARIF report uploads even when the scan step failed.
- The condition `always() && (github.event_name != 'pull_request' || github.event.pull_request.head.repo.full_name == github.repository)` skips pull requests from forks and runs on same-repository pull requests and pushes to `main`.
- The `semgrep-sarif` artifact upload remains in place as a fallback when the code scanning upload is skipped or fails.
- Code scanning alerts from the job appear under Security -> Code scanning alerts for same-repository pull requests and `main`.

## Pull request comment job

- The `semgrep-comment` job runs after `semgrep` with `needs: semgrep`.
- `if: always() && github.event_name == 'pull_request'` runs the comment job even when the scan failed and skips it on pushes.
- `actions/download-artifact@v7` downloads the `semgrep-sarif` artifact to `semgrep-report`.
- `actions/github-script@v9` reads `semgrep-report/semgrep.sarif` and builds one comment with severity, file and line, rule link, message, and code snippet.
- The comment starts with the hidden marker `<!-- semgrep-report -->`.
- The script updates an existing bot comment with the marker instead of posting a new comment on every push.
- A clean scan removes the existing comment. A missing SARIF report leaves a comment pointing to the failed `semgrep` job log.
- `pull-requests: write` permits creating, updating, and deleting the pull request comment.
- The comment lists up to 25 findings and points to the `semgrep-sarif` artifact when the report has more.
- The [workflow file](https://github.com/ilulale/bridge_course_devsecops/blob/main/.github/workflows/ci.yml) contains the complete script.

## Required check and verification

- The job key `semgrep` and `name: semgrep` produce the check name `semgrep`.
- Branch protection on `main` can require the `semgrep` check before a pull request merges.
- The check appears in the branch protection list after the workflow runs once with the job present.
- A failing `semgrep` check blocks the merge button even when other checks pass.
- Open a pull request and confirm the Actions graph shows `semgrep` beside `test (1.4.0)`, `test (1.4.5)`, `gitleaks`, and `build` with no dependency edge.
- Open the `semgrep` job and confirm `Scan source with Semgrep` ran after checkout.
- A planted `eval` on a test branch fails the job. Read the failed step log and the `semgrep-sarif` artifact and confirm the finding names the rule, file, and line.
