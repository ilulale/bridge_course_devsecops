---
title: "Trivy in the CI workflow"
order: 14
back: /lessons/supply-chain-and-container-scanning
---

# Trivy in the CI workflow

## Dependency scan job

```yaml
  dependency-scan:
    name: dependency-scan
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - name: Scan dependencies with Trivy
        run: >-
          docker run --rm
          -v "$PWD:/repo"
          aquasec/trivy:latest fs
          --scanners vuln
          --severity HIGH,CRITICAL
          --format sarif
          --output /repo/trivy-fs.sarif
          --exit-code 1
          /repo
      - name: Upload dependency SARIF artifact
        if: always()
        uses: actions/upload-artifact@v6
        with:
          name: trivy-fs-sarif
          path: trivy-fs.sarif
          if-no-files-found: warn
          retention-days: 7
```

- The excerpt is the complete `dependency-scan` job from `.github/workflows/ci.yml`.
- The job sits after `semgrep-comment` and before `build` in the workflow file.
- The job has no `needs` key. It starts independently and reads the lockfile from its own checkout without waiting for tests or the image build.
- `actions/checkout@v5` places the commit under test in the workspace. The top-level `permissions` block grants `contents: read` for checkout.
- The step runs `trivy fs` in the `aquasec/trivy:latest` container and mounts the workspace at `/repo` as the scan target.
- `--scanners vuln` limits the scan to language and operating system package vulnerabilities found through manifests and lockfiles.
- `--severity HIGH,CRITICAL` filters the report and the exit code gate to high and critical findings.
- `--format sarif` selects the SARIF report format.
- `--output /repo/trivy-fs.sarif` writes the report into the mounted workspace so later steps and artifacts can read it.
- `--exit-code 1` makes Trivy exit non-zero when any finding passes the severity filter, which fails the step and the job.
- A failed job reports a failed `dependency-scan` check on the commit.
- `actions/upload-artifact@v6` uploads the SARIF file as the `trivy-fs-sarif` artifact.
- The upload step uses `if: always()` so the report is kept even when the scan fails.

## Image scan steps in the build job

```yaml
      - name: Scan image with Trivy
        run: >-
          docker run --rm
          -v /var/run/docker.sock:/var/run/docker.sock
          -v "$PWD:/repo"
          aquasec/trivy:latest image
          --scanners vuln
          --severity HIGH,CRITICAL
          --ignore-unfixed
          --format sarif
          --output /repo/trivy-image.sarif
          --exit-code 1
          lesson-server:ci
      - name: Upload image SARIF artifact
        if: always()
        uses: actions/upload-artifact@v6
        with:
          name: trivy-image-sarif
          path: trivy-image.sarif
          if-no-files-found: warn
          retention-days: 7
```

- The excerpt is the complete Trivy scan and SARIF upload steps from the `build` job in `.github/workflows/ci.yml`.
- The scan step sits directly after `Build image` and before `Start container and smoke test`, `Verify container user`, and the artifact export steps.
- The mount of `/var/run/docker.sock` lets the Trivy container query the local Docker daemon and read the `lesson-server:ci` image built in the previous step.
- The mount of the workspace at `/repo` lets Trivy write `trivy-image.sarif` into the job workspace.
- `trivy image` scans the image layers, including the `oven/bun:1-alpine` base image packages and the dependencies copied from the build stage.
- `--severity HIGH,CRITICAL` sets the same threshold as the dependency scan.
- `--ignore-unfixed` excludes findings that have no published fixed version so vendor advisories without an upgrade path do not block every run.
- `--format sarif` and `--output /repo/trivy-image.sarif` write the SARIF report for the pull request comment job.
- `--exit-code 1` fails the step when at least one fixed high or critical finding remains.
- Because the scan runs before the smoke tests, a vulnerable image fails the job before container startup.
- Because the scan runs before the export and upload steps, a failed scan prevents the image tar artifact from being produced.
- The upload step uses `if: always()` so the image SARIF report is kept even when the scan fails.

## Release and deploy gating

- The `release` job has `needs: build`, and the deploy job depends on `release`.
- A failing image scan fails `build`, so `release` and `deploy` do not run and the image is never pushed to GHCR or deployed to Render.
- On a pull request, a failing `dependency-scan` or `build` check reports failure on the commit. Requiring both checks in branch protection blocks the merge.
- On `main`, a failed `dependency-scan` check blocks the merge before a push trigger reaches release. A failed image scan in `build` stops the push pipeline before release and deploy.
- Both scans use the same `HIGH,CRITICAL` threshold, so the gate accepts and rejects the same severities for dependencies and image contents.

## Pull request comment job

- The `trivy-comment` job runs after `dependency-scan` and `build` with `needs: [dependency-scan, build]`.
- `if: always() && github.event_name == 'pull_request'` runs the comment job even when either scan failed or `build` was skipped.
- The job downloads the `trivy-fs-sarif` and `trivy-image-sarif` artifacts into `trivy-reports`.
- `actions/github-script@v9` reads `trivy-reports/trivy-fs.sarif` and `trivy-reports/trivy-image.sarif` and combines their findings into one comment.
- The comment starts with the hidden marker `<!-- trivy-report -->`.
- Each finding shows severity, package and installed version, file and line, vulnerability link, description, and fixed version.
- Findings are grouped under `Dependencies (trivy fs)` and `Container image (trivy image)` headings and sorted from critical to low.
- The script updates an existing bot comment with the marker instead of posting a new comment on every push.
- A clean scan removes the existing comment. If neither report exists, the job leaves a comment pointing to the scan job logs.
- `pull-requests: write` permits creating, updating, and deleting the pull request comment.
- The comment lists up to 25 findings and points to both report artifacts when the reports contain more.
- The [workflow file](https://github.com/ilulale/bridge_course_devsecops/blob/main/.github/workflows/ci.yml) contains the complete script.
