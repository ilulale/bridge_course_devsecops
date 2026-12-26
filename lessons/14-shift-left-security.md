---
title: "Shift-left security and DevSecOps gates"
order: 14
---

# Shift-left security and DevSecOps gates

## Cost of fixing defects later

- A defect is any behavior, missing control, or exposed value that violates an intended requirement.
- A security defect includes hardcoded credentials, vulnerable dependencies, injection flaws, and overprivileged runtime configuration.
- The cost of a defect grows with each stage it survives because each later stage adds detection delay, rework, and exposure.
- A defect fixed at commit time stays local to the developer. The code is still loaded, the test command runs in seconds, and no shared artifact contains the flaw.
- A defect fixed at pipeline time has already reached the pull request. The failure blocks the required check, but the runner must rerun and the author must push another commit.
- A defect fixed in production has already affected users or data. Remediation includes incident triage, rollback or hotfix, redeployment, and credential rotation when a secret was exposed.
- Every container image or release built from a vulnerable commit carries the same defect. A later fix requires rebuilding and republishing artifacts from a clean commit.
- Moving a check left means running it earlier in the change lifecycle, before the code merges and before a release is built.
- A check that runs before merge gives the author direct feedback while the change is still easy to edit.
- Some controls only make sense against a built image or a deployed environment. Those controls still run in the pipeline or after deploy, and they report to the same gate model.

## Security gates and blocking outcomes

- A security gate is an automated control that evaluates an artifact against a defined rule set and returns a pass or fail result.
- The artifact can be a commit, a pull request diff, source files, a lockfile, or a container image.
- A gate needs three properties to enforce policy. It scans a defined input, it runs automatically on every relevant change, and a failure stops progression.
- In a pull request workflow, a gate is effective when its job reports a status check that branch protection marks as required.
- A required check that fails, stays pending, or never reports keeps the merge button blocked even after approval.
- A check that is not listed in the branch protection rule can fail while the merge remains available.
- A gate that only prints a finding and exits zero does not stop progression. It records a report without enforcing the policy.
- The existing `test` job in `.github/workflows/ci.yml` is a quality gate. Its lint and test steps exit non-zero on failure, the job reports a status check, and branch protection can require that check.
- Security tools run as additional jobs or steps in the same pull request workflow. They use the same required-check mechanism to block merges.
- The `release` and `deploy` jobs run only on a push to `main`, so security gates belong on the `pull_request` path before a change reaches `main`.
- Required checks and branch protection are covered in [Required checks and debugging failed workflows](/lessons/required-checks-and-debugging).

## Warnings and failing gates

- A warning reports a finding without changing the process exit code.
- A step passes when its command exits `0` and fails when the command exits with a non-zero status.
- A scanner that exits `0` after printing findings leaves the workflow job green even when the findings are serious.
- A failing gate maps selected findings to a non-zero exit code, so the step fails, the job fails, and the required check fails.
- Severity thresholds decide which findings fail the gate. A gate can fail on high and critical findings while reporting lower severity findings as warnings.
- Warning mode is useful while a team measures a baseline or tunes rules on an existing codebase.
- A warning does not enforce policy until the workflow promotes it to a failing gate and branch protection requires the check.
- A finding severity and a process outcome are separate settings. The scan result describes the defect, and the gate policy decides whether that result blocks the change.

## Fail fast and feedback quality

- Fail fast means stopping at the earliest reliable signal instead of waiting for a long build or a later job to report a preventable failure.
- Cheap deterministic checks such as secret scanning, lint, and source analysis can run early or in parallel with tests.
- A failing early job stops dependent jobs through `needs`, which prevents spending build time on a commit that already violates policy.
- Independent jobs can run in parallel so a failure in one check does not hide results from another check that started at the same time.
- Feedback quality determines whether a gate helps. A useful failure names the file, line, rule, and the reason the finding failed policy.
- Secret scanners mask or truncate exposed values in logs, but a detected secret must still be treated as compromised.
- False positives erode trust. Repeated noisy findings teach developers to ignore or bypass gates instead of fixing causes.
- Baseline configuration, rule tuning, and documented exceptions keep a gate credible while preserving coverage of real defects.
- A gate that fails without an actionable message produces blind retries and slows debugging.

## Developer velocity tradeoff

- Every gate adds runtime and another possible failure to the pull request path.
- A gate that catches real defects with low false-positive noise earns a place in required checks.
- A slow scan that rarely finds issues fits better as a scheduled job or a later pipeline stage unless policy requires blocking it.
- A noisy required gate costs more developer time than the defects it prevents, so thresholds and rules need review like code.
- Same command, same configuration, and same tool version locally and in CI reduce surprises between `bun run lint` or `bun test` and the pipeline result.
- Reusable local checks let a developer fix a finding before pushing, while CI still provides the authoritative gate for the pull request.
- Required gates describe mandatory policy. Advisory reports stay informational until a team chooses a threshold and promotes them.

## Security gates in this repository

The repository pipeline currently runs lint, tests, an image build with smoke tests, and a non-root user check. Security gates extend that pipeline without replacing the existing quality checks.

| Gate | Tool | Artifact scanned | Failure outcome |
|---|---|---|---|
| Secret scanning | Gitleaks | Commit history and pull request diff | Non-zero exit and a failed required check |
| Source security analysis | Semgrep | Source files checked out on the runner | Non-zero exit for configured rule findings |
| Dependency vulnerabilities | Trivy | Manifest and lockfile dependencies | Non-zero exit for configured severities |
| Image vulnerabilities | Trivy | Container image layers and installed packages | Non-zero exit before image upload or release |
| Lint and tests | Biome and Bun test | JavaScript source and test suite | Existing required checks fail on errors |

- Gitleaks targets credentials committed to the repository, including tokens, private keys, and passwords.
- Semgrep evaluates source code patterns that indicate injection, unsafe deserialization, weak cryptography, and similar flaws.
- Trivy scans dependency metadata before an image exists and scans the built image after `docker build`.
- The current CI workflow builds the image in the `build` job after `needs: test`. An image scan runs after that build step and before the image is uploaded or released.
- A dependency scan can run in a `security` matrix leg alongside the test matrix because it reads the lockfile from the checkout.
- Gitleaks belongs early in the pull request workflow because a committed secret needs removal and rotation before more commits build on it.
- Semgrep reads source files and can run as another leg of the same `security` matrix in parallel with lint or tests.
- The `security` matrix keeps one job definition for all three source scanners and preserves each check name through `name: ${{ matrix.check }}`.
- Adding a job only reports a new status check. The check blocks merges after it is listed as required in branch protection for `main`.
- SARIF is a structured results format that security tools can upload to GitHub code scanning. Alerts appear in the repository Security tab, and a gate still needs a failing check or a matching branch protection rule to block a merge.

## Failing gate blocking a pull request

- A developer creates a branch from `main` and adds a configuration file that contains a GitHub token.
- The branch is pushed and a pull request targets `main`.
- The pull request run executes the `gitleaks` leg of the `security` matrix and the existing `test` job.
- Gitleaks finds the token in the added diff and exits non-zero.
- The secret-scan job fails and its check reports a failure on the pull request.
- Branch protection requires that check, so the merge button stays blocked even when a reviewer approves.
- Removing the token in a second commit does not remove it from the branch history. Gitleaks still sees it in the commit range.
- The exposed token must be revoked and replaced before the branch can pass. The developer then rewrites or removes the offending commit and pushes the clean branch.
- The next workflow run sees no secret in the history and the check passes. The required check turns green and the merge becomes available.
- The same flow applies to a Semgrep finding or a Trivy vulnerability. The developer fixes the source or upgrades the dependency, pushes the fix, and waits for a new workflow run.
- An existing failure example for the test gate is in [Required checks and debugging failed workflows](/lessons/required-checks-and-debugging). The pull request shows the failed check details, the job log shows the failing rule or assertion, and the merge stays blocked until a new commit passes.
