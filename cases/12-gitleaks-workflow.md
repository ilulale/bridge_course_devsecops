---
title: "Gitleaks in the CI workflow"
order: 12
back: /lessons/secret-scanning-with-gitleaks
---

# Gitleaks in the CI workflow

## Job excerpt

```yaml
  gitleaks:
    name: gitleaks
    runs-on: ubuntu-latest
    permissions:
      contents: read
      pull-requests: write
    steps:
      - uses: actions/checkout@v6
        with:
          fetch-depth: 0
      - name: Run Gitleaks
        uses: gitleaks/gitleaks-action@v3
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
          GITLEAKS_LICENSE: ${{ secrets.GITLEAKS_LICENSE }}
```

- This excerpt is the complete `gitleaks` job from `.github/workflows/ci.yml`.
- The job key `gitleaks` and the `name: gitleaks` value produce the check name `gitleaks`.
- The job has no `needs` key, so it starts in parallel with the `test` matrix and does not wait for lint, tests, or the image build.
- The workflow triggers on `pull_request` to `main` and on `push` to `main`, so the job runs on both events.

## Job permissions

- Job-level `permissions` replace the top-level `contents: read` set for the workflow.
- `contents: read` is repeated so checkout can read the repository.
- `pull-requests: write` allows the action to post review comments on pull requests with `GITHUB_TOKEN`.

## Full history checkout

- `actions/checkout@v6` checks out the repository with `fetch-depth: 0`.
- The default checkout is a shallow clone with only the latest commit.
- Gitleaks needs the commits in the pull request range around the base and head, so the full history must be present.
- Checkout v6 runs on Node 24, matching the Gitleaks Action v3 runtime.

## Gitleaks action step

- `gitleaks/gitleaks-action@v3` runs Gitleaks in the job.
- The action installs its own Gitleaks binary and scans the pull request commit range or the pushed commits on `main`.
- The action writes a job summary and, when a finding is present, uploads `gitleaks-results.sarif` as an artifact.
- The action posts a review comment on a pull request that contains a finding.
- `GITHUB_TOKEN` lets the action list pull request commits and post review comments.
- The action exits non-zero when Gitleaks reports a leak, so the job fails and the `gitleaks` check fails.
- `GITLEAKS_LICENSE` is required for organization repositories and not for personal accounts.
- When `secrets.GITLEAKS_LICENSE` is unset, the environment variable is empty. Personal accounts ignore the empty value.

## Required check and verification

- The `gitleaks` check appears in branch protection after the workflow runs once with the job present.
- Add `gitleaks` to the required checks beside `test (1.4.0)`, `test (1.4.5)`, and `build`.
- A failed `gitleaks` check blocks the merge even when the other checks pass and a reviewer approves.
- Open a pull request and confirm the Actions graph shows `gitleaks` beside `test (1.4.0)` and `test (1.4.5)` with no dependency edge.
- Open the `gitleaks` job and confirm `Run Gitleaks` ran after checkout.
- A fake key on a test branch fails the job. Read the failed step log and confirm the finding uses `REDACTED` in place of the value.
