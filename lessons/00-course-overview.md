---
title: "From SDLC to DevSecOps"
order: 0
---

# From SDLC to DevSecOps

## How software delivery changed

| Era | Who owns security | When security runs | Typical failure |
|---|---|---|---|
| Waterfall | A separate security team | A penetration test before release | Flaw found after code freeze. The fix spans teams and approvals. |
| DevOps | Mostly the security team | Periodic scans, outside the release path | Deploys outpace scanning. Findings pile up. |
| DevSecOps | Every engineer | Automated on every commit and pull request | A flawed change cannot merge. The fix stays small. |

- The shift is about who runs the check and when it runs.
- The check runs in CI, on the pull request, before anyone reviews the code.

### Ownership and timing

- Security reviews in a traditional SDLC and in early DevOps setups sit at the end of a cycle or on a schedule separate from pull requests.
- Late discovery forces context switches across authors, reviewers, and security staff after the code is written or packaged.
- Checks on every commit and pull request catch defects while the change is still small.
- Automated feedback before human review keeps reviewers focused on logic and design.

## Shift left

- Found at the commit, a flaw is a one-line diff.
- Found after release, a flaw is an incident, a patch release, and a conversation with the service owner.
- Security gates keep the fix on the left side of that curve.
- A gate that only prints a warning is a notification.
- A gate must fail the build.

### Gate enforcement

- A warning in a log still allows a pull request to merge.
- A non-zero exit code stops the workflow and blocks the merge until the issue is resolved.
- Clear failure conditions work better than noisy low-severity alerts.
- Useful conditions include exposed credentials, unsafe code patterns, and high or critical vulnerabilities.

### Concrete flaw examples

- **Hardcoded secrets.** Committing a literal API key, token, or credential exposes the value even if a later commit deletes the line.
- **Unsafe code patterns.** Building SQL by string concatenation or evaluating untrusted input with `eval()` introduces injection or execution flaws.
- **Vulnerable dependencies and base images.** Outdated packages in manifests or unpatched OS packages in base images carry known CVEs.

## What gets built

| Day | Focus | Work |
|---|---|---|
| 1 | Source control and containers | • Introduce containerization, Docker, and image layers.<br>• Compare virtual machines with containers and explain environment drift.<br>• Create a feature branch for each change.<br>• Open a pull request and request a peer review.<br>• Protect `main` so it requires a review and blocks direct pushes.<br>• Write a Dockerfile with a pinned base image.<br>• Run the container as a non-root user.<br>• Build the image locally and test the endpoints.<br>• Push the tagged image to `ghcr.io`. |
| 2 | CI/CD with GitHub Actions | • Add a workflow that runs the linter and the unit tests.<br>• Cache dependencies between workflow runs.<br>• Build the image on every pull request without pushing it.<br>• Push a tagged image only on merges to `main`.<br>• Store credentials in repository secrets.<br>• Create a production environment with required reviewers.<br>• Require the CI and build jobs before a merge. |
| 3 | Security gates | • Run Gitleaks on every pull request.<br>• Run Semgrep with the language security rulesets.<br>• Run Trivy against the dependencies and the built image.<br>• Fail the build on critical findings.<br>• Remove the hardcoded credential.<br>• Replace the vulnerable SQL query with a parameterized query.<br>• Patch the base image and the vulnerable dependencies. |

## How grading works

| Criterion | Points | What earns them | Sample defense topics |
|---|---|---|---|
| CI/CD automation | 25 | Clean workflow YAML, correct triggers, tests, caching, automated image push | Why pushes happen only on `main` and not on pull requests, and how `GITHUB_TOKEN` authenticates to `ghcr.io` |
| Security gate integration | 25 | Gitleaks, Semgrep, and Trivy fail the build on findings, not just log them | What happens on a `CRITICAL` CVE in Trivy and why scanning occurs before pushing to the registry |
| End-to-end walkthrough | 25 | Commit to merge explained clearly, every group member speaks | The step-by-step flow from opening a pull request against `main` through checks, scans, build, and approval |
| Remediation and defense | 25 | A failed run, its root cause, the exact fix, and correct answers to questions | Differences between SAST and SCA, and why deleting a secret in a new commit still leaves it exposed |
