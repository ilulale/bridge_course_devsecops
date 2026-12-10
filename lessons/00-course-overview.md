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

## Shift left

- Found at the commit, a flaw is a one-line diff.
- Found after release, a flaw is an incident, a patch release, and a conversation with the service owner.
- Security gates keep the fix on the left side of that curve.
- A gate that only prints a warning is a notification.
- A gate must fail the build.

## What gets built

- **1** Source control and containers.
  - Create a feature branch for each change.
  - Open a pull request and request a peer review.
  - Protect `main` so it requires a review and blocks direct pushes.
  - Write a Dockerfile with a pinned base image.
  - Run the container as a non-root user.
  - Build the image locally and test the endpoints.
  - Push the tagged image to `ghcr.io`.
- **2** CI/CD with GitHub Actions.
  - Add a workflow that runs the linter and the unit tests.
  - Cache dependencies between workflow runs.
  - Build the image on every pull request without pushing it.
  - Push a tagged image only on merges to `main`.
  - Store credentials in repository secrets.
  - Create a production environment with required reviewers.
  - Require the CI and build jobs before a merge.
- **3** Security gates.
  - Run Gitleaks on every pull request.
  - Run Semgrep with the language security rulesets.
  - Run Trivy against the dependencies and the built image.
  - Fail the build on critical findings.
  - Remove the hardcoded credential.
  - Replace the vulnerable SQL query with a parameterized query.
  - Patch the base image and the vulnerable dependencies.

## How grading works

| Criterion | Points | What earns them |
|---|---|---|
| CI/CD automation | 25 | Clean workflow YAML, correct triggers, tests, caching, automated image push |
| Security gate integration | 25 | Gitleaks, Semgrep, and Trivy fail the build on findings, not just log them |
| End-to-end walkthrough | 25 | Commit to merge explained clearly, every group member speaks |
| Remediation and defense | 25 | A failed run, its root cause, the exact fix, and correct answers to questions |

