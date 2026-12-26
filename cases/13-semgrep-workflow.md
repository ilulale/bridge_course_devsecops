---
title: "Semgrep in the CI workflow"
order: 13
back: /lessons/static-analysis-with-semgrep
---

# Semgrep in the CI workflow

## Matrix entry

```yaml
          - scan: semgrep
            check: semgrep
            fetch_depth: 1
            sarif: semgrep.sarif
            artifact: semgrep-sarif
            category: semgrep
```

- This entry is from the `security` matrix in `.github/workflows/ci.yml`.
- `check: semgrep` keeps the check name `semgrep` after the move into the shared matrix.
- `fetch-depth: 1` checks out only the commit under test because Semgrep reads files, not history.
- `sarif`, `artifact`, and `category` feed the shared upload steps at the end of the `security` job.
- The matrix sets `fail-fast: false`, so a Semgrep finding does not cancel the Gitleaks or Trivy leg.

## Scan step

```yaml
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
```

- This excerpt is the complete Semgrep step from the `security` job.
- `if: matrix.scan == 'semgrep'` limits the step to the Semgrep leg.
- The step runs Semgrep through `docker run` because a matrix job cannot change its job-level `container` image per leg.
- `semgrep/semgrep:1.190.0` pins the Semgrep CLI version and provides the `semgrep` command inside the container.
- `-v "$PWD:/src"` and `-w /src` mount the checkout and set the working directory inside the container.
- `SEMGREP_SEND_METRICS` set to `off` disables usage metrics upload in both the job environment and the container.
- `--config p/javascript` loads the JavaScript and TypeScript ruleset.
- `--config p/default` loads the broader community ruleset that includes the `eval` detection rule.
- The targets `src` and `public` limit the scan to the application JavaScript source.
- `--error` makes `semgrep scan` finish with exit code 1 when any finding is reported.
- Without `--error`, `semgrep scan` finishes with exit code 0 when the scan completes even if it reports findings.
- `--sarif` selects SARIF output and `--sarif-output=semgrep.sarif` writes the report in the mounted checkout.
- A non-zero exit fails the step, fails the `semgrep` leg, and reports a failed `semgrep` check on the commit.

## Artifact and code scanning upload

- The shared `Upload SARIF artifact` step uploads `semgrep.sarif` under the name `semgrep-sarif` for the Semgrep leg.
- The step runs with `if: always() && matrix.scan != 'gitleaks'`, so the report is kept even when the scan step fails and Gitleaks skips it.
- The shared `Upload SARIF to code scanning` step uploads the report under the category `semgrep`.
- `if-no-files-found: warn` keeps the upload step from masking the original scan failure when no report was written.
- `retention-days: 7` matches the other report and image artifacts in the workflow.
- The [security scan matrix](/cases/security-scan-matrix) page walks through the complete `security` job and the shared upload steps.

## Pull request comment job

- The `semgrep-comment` job runs after the `security` matrix with `needs: security`.
- `if: always() && github.event_name == 'pull_request'` runs the comment job even when the Semgrep leg failed and skips it on pushes.
- Because `needs` names the matrix job, the comment job waits for all three scanner legs, including Gitleaks and Trivy.
- `actions/download-artifact@v7` downloads the `semgrep-sarif` artifact to `semgrep-report`.
- `actions/github-script@v9` reads `semgrep-report/semgrep.sarif` and builds one comment with severity, file and line, rule link, message, and code snippet.
- The comment starts with the hidden marker `<!-- semgrep-report -->`.
- The script updates an existing bot comment with the marker instead of posting a new comment on every push.
- A clean scan removes the existing comment. A missing SARIF report leaves a comment pointing to the failed `semgrep` job log.
- `pull-requests: write` permits creating, updating, and deleting the pull request comment.
- The comment lists up to 25 findings and points to the `semgrep-sarif` artifact when the report has more.
- The [workflow file](https://github.com/ilulale/bridge_course_devsecops/blob/main/.github/workflows/ci.yml) contains the complete script.

## Required check and verification

- The matrix entry sets `check: semgrep` and the job uses `name: ${{ matrix.check }}`, which produces the check name `semgrep`.
- Branch protection on `main` can require the `semgrep` check before a pull request merges.
- A failing `semgrep` check blocks the merge button even when other checks pass.
- Open a pull request and confirm the Actions graph shows `semgrep` as a leg of the `security` matrix beside `gitleaks` and `dependency-scan`.
- Open the `semgrep` leg and confirm `Scan source with Semgrep` ran after checkout.
- A planted `eval` on a test branch fails the leg. Read the failed step log and the `semgrep-sarif` artifact and confirm the finding names the rule, file, and line.
