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

## What you build

- Day 1, source control and containers.
  - Branching, pull requests, and a protected `main`.
  - A clean Dockerfile with a pinned base image and a non-root user.
  - A first image pushed to `ghcr.io`.
- Day 2, CI/CD with GitHub Actions.
  - Dependency caching and a build that runs only on pull requests.
  - Tagged pushes on `main`.
  - Secrets, a production environment, and a manual approval gate.
- Day 3, security gates.
  - Gitleaks for secrets.
  - Semgrep for source patterns.
  - Trivy for dependencies and the image.
  - Remediation of every finding and a live end-to-end demonstration.

Every stage runs on the same starter app. The app is the constant. The pipeline around it is what you are learning.

## How you are graded

| Criterion | Points | What earns them |
|---|---|---|
| CI/CD automation | 25 | Clean workflow YAML, correct triggers, tests, caching, automated image push |
| Security gate integration | 25 | Gitleaks, Semgrep, and Trivy fail the build on findings, not just log them |
| End-to-end walkthrough | 25 | Commit to merge explained clearly, every group member speaks |
| Remediation and defense | 25 | A failed run, its root cause, the exact fix, and correct answers to questions |

- The security gate row is the one groups lose.
- A scan job with `exit-code: 0` or no threshold produces a green pipeline and zero points for that row.

## The starter repository is deliberately broken

- A hardcoded credential in source.
- A SQL query built by string concatenation.
- An outdated base image.
- A dependency with a known CVE.

Each flaw exists so a gate has something to catch.

- Do not fix a flaw before the lab that scans for it.
- The failing run is your evidence in the final demonstration.
- Removing the flaw early destroys that evidence.

## Your first task

- Form groups of three or four.
- Fork or clone the starter repository into one shared group repository.
- Confirm every member can push a branch to it.

The next lab starts with your first feature branch and pull request.
