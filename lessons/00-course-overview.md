---
title: "Course Overview: From SDLC to DevSecOps"
summary: Why security moved into the pipeline, what you build over three days, and how you are graded.
order: 0
---

# Course Overview: From SDLC to DevSecOps

Three days. One small web app. One pipeline that builds it, scans it, and refuses to ship it when something is wrong.

## How software delivery changed

| Era | Who owns security | When security runs | Typical failure |
|---|---|---|---|
| Waterfall | A separate security team | A penetration test before release | Flaw found after code freeze; fix spans teams and approvals |
| DevOps | Still mostly the security team | Periodic scans, outside the release path | Deploys outpace scanning; findings pile up |
| DevSecOps | Every engineer | Automated on every commit and pull request | A flawed change cannot merge, so the fix stays small |

The shift is not a new tool. It is a change in who runs the check and when it runs. In this course the check runs in CI, on the pull request, before anyone reviews the code.

## Shift left

A flaw costs what it touches. Found at the commit, it is a one-line diff. Found after release, it is an incident, a patch release, and a conversation with whoever owns the service. Security gates exist to keep the fix on the left side of that curve. A gate that only prints a warning is a notification, not a gate: it must fail the build.

## What you build

- **Day 1 - source control and containers.** Branching, pull requests, protected `main`, a clean Dockerfile, and a first image pushed to `ghcr.io`.
- **Day 2 - CI/CD.** GitHub Actions workflows, dependency caching, build-only on pull requests, tagged pushes on `main`, secrets, and a production environment with a manual approval gate.
- **Day 3 - security gates.** Gitleaks for secrets, Semgrep for source patterns, Trivy for dependencies and the image. Then you remediate the findings and demonstrate the whole lifecycle.

Every stage runs on the same starter app. The app is the constant; the pipeline around it is what you are learning.

## How you are graded

| Criterion | Points | What earns them |
|---|---|---|
| CI/CD automation | 25 | Clean workflow YAML, correct triggers, tests, caching, automated image push |
| Security gate integration | 25 | Gitleaks, Semgrep, and Trivy fail the build on findings, not just log them |
| End-to-end walkthrough | 25 | Commit to merge explained clearly, every group member speaks |
| Remediation and defense | 25 | A failed run, its root cause, the exact fix, and correct answers to questions |

The second row is the one groups lose. A scan job with `exit-code: 0` or no threshold produces a green pipeline and zero score for that criterion.

## The starter repository is deliberately broken

The app you receive contains flaws on purpose. You will meet at least these:

- a hardcoded credential in source
- a SQL query built by string concatenation
- an outdated base image
- a dependency with a known CVE

Each flaw exists so a gate has something to catch. Do not fix one before the lab that scans for it. The failing run is your evidence in the final demonstration, and you cannot get it back by removing the flaw early.

## Your first task

Form groups of three or four. Fork or clone the starter repository into one shared group repository, then confirm every member can push a branch to it. The next lab starts with your first feature branch and pull request.
