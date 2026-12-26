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

- The excerpt is the complete `semgrep` job from `.github/workflows/ci.yml`.
- The job has no `needs` key, so it starts in parallel with the `test` matrix, `gitleaks`, and `build`.
- The workflow triggers on `pull_request` to `main` and on `push` to `main`.

## Container and options

- `container.image` runs every step inside `semgrep/semgrep:1.190.0`, which pins the Semgrep CLI version and provides the `semgrep` command on the path.
- The top-level `permissions` block grants `contents: read`, which allows checkout in the container.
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
