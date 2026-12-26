---
title: "Gitleaks in the CI workflow"
order: 12
back: /lessons/secret-scanning-with-gitleaks
---

# Gitleaks in the CI workflow

## Matrix entry

```yaml
          - scan: gitleaks
            check: gitleaks
            fetch_depth: 0
```

- This entry is from the `security` matrix in `.github/workflows/ci.yml`.
- The `security` job expands into three legs: `gitleaks`, `semgrep`, and `dependency-scan`.
- `name: ${{ matrix.check }}` keeps the check name `gitleaks` after the move into the shared matrix.
- `scan: gitleaks` guards the Gitleaks step so the other legs do not run it.
- `fetch_depth: 0` passes full history to checkout for this leg only.

## Gitleaks step

```yaml
      - name: Run Gitleaks
        if: matrix.scan == 'gitleaks'
        uses: gitleaks/gitleaks-action@v3
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
          GITLEAKS_LICENSE: ${{ secrets.GITLEAKS_LICENSE }}
```

- This excerpt is the complete Gitleaks step from the `security` job.
- The step runs only when `matrix.scan` is `gitleaks`.
- The action scans the pull request commit range or the pushed commits on `main`.
- The action exits non-zero when Gitleaks reports a leak, so the `gitleaks` leg fails and reports a failed `gitleaks` check.
- Other legs keep running because the matrix sets `fail-fast: false`.
- The [security scan matrix](/cases/security-scan-matrix) page walks through the complete `security` job, including checkout, permissions, and the shared SARIF steps.

## Job permissions

- The matrix job sets `contents: read`, `pull-requests: write`, and `security-events: write`.
- Job-level `permissions` apply to every matrix leg.
- `contents: read` allows checkout to read the repository.
- `pull-requests: write` allows the Gitleaks action to post review comments on pull requests with `GITHUB_TOKEN`.
- `security-events: write` is present for the Semgrep and Trivy legs that upload SARIF to code scanning. The Gitleaks leg shares the same job permissions.

## Full history checkout

- `actions/checkout@v6` checks out the repository with `fetch-depth: ${{ matrix.fetch_depth }}`.
- The Gitleaks leg sets `fetch_depth: 0` in the matrix.
- The default checkout is a shallow clone with only the latest commit.
- Gitleaks needs the commits in the pull request range around the base and head, so the full history must be present.
- Checkout v6 runs on Node 24, matching the Gitleaks Action v3 runtime.

## Gitleaks action behavior

- `gitleaks/gitleaks-action@v3` runs Gitleaks in the job.
- The action installs its own Gitleaks binary and scans the pull request commit range or the pushed commits on `main`.
- The action writes a job summary and, when a finding is present, uploads `gitleaks-results.sarif` as an artifact.
- The action posts a review comment on a pull request that contains a finding.
- `GITHUB_TOKEN` lets the action list pull request commits and post review comments.
- `GITLEAKS_LICENSE` is required for organization repositories and not for personal accounts.
- When `secrets.GITLEAKS_LICENSE` is unset, the environment variable is empty. Personal accounts ignore the empty value.

## Required check and verification

- The `gitleaks` leg appears as the check `gitleaks` because the matrix entry sets `check: gitleaks`.
- The matrix leg name uses `name: ${{ matrix.check }}`, so existing branch protection rules continue to match.
- Add `gitleaks` to the required checks beside `test (1.4.0)`, `test (1.4.5)`, `semgrep`, `dependency-scan`, and `build`.
- A failed `gitleaks` check blocks the merge even when the other checks pass and a reviewer approves.
- Open a pull request and confirm the Actions graph shows `gitleaks`, `semgrep`, and `dependency-scan` as legs of the `security` matrix.
- Open the `gitleaks` leg and confirm `Run Gitleaks` ran after checkout.
- A fake key on a test branch fails the leg. Read the failed step log and confirm the finding uses `REDACTED` in place of the value.
