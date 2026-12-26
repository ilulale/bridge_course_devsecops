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
          --exit-code 1
          /repo
```

- The excerpt is the complete `dependency-scan` job from `.github/workflows/ci.yml`.
- The job sits after `semgrep-comment` and before `build` in the workflow file.
- The job has no `needs` key. It starts independently and reads the lockfile from its own checkout without waiting for tests or the image build.
- `actions/checkout@v5` places the commit under test in the workspace. The top-level `permissions` block grants `contents: read` for checkout.
- The step runs `trivy fs` in the `aquasec/trivy:latest` container and mounts the workspace at `/repo` as the scan target.
- `--scanners vuln` limits the scan to language and operating system package vulnerabilities found through manifests and lockfiles.
- `--severity HIGH,CRITICAL` filters the report and the exit code gate to high and critical findings.
- `--exit-code 1` makes Trivy exit non-zero when any finding passes the severity filter, which fails the step and the job.
- A failed job reports a failed `dependency-scan` check on the commit.

## Image scan step in the build job

```yaml
      - name: Scan image with Trivy
        run: >-
          docker run --rm
          -v /var/run/docker.sock:/var/run/docker.sock
          aquasec/trivy:latest image
          --scanners vuln
          --severity HIGH,CRITICAL
          --ignore-unfixed
          --exit-code 1
          lesson-server:ci
```

- The excerpt is the complete Trivy step from the `build` job in `.github/workflows/ci.yml`.
- The step sits directly after `Build image` and before `Start container and smoke test`, `Verify container user`, and the artifact export steps.
- The mount of `/var/run/docker.sock` lets the Trivy container query the local Docker daemon and read the `lesson-server:ci` image built in the previous step.
- `trivy image` scans the image layers, including the `oven/bun:1-alpine` base image packages and the dependencies copied from the build stage.
- `--severity HIGH,CRITICAL` sets the same threshold as the dependency scan.
- `--ignore-unfixed` excludes findings that have no published fixed version so vendor advisories without an upgrade path do not block every run.
- `--exit-code 1` fails the step when at least one fixed high or critical finding remains.
- Because the scan runs before the smoke tests, a vulnerable image fails the job before container startup.
- Because the scan runs before the export and upload steps, a failed scan prevents the image tar artifact from being produced.

## Release and deploy gating

- The `release` job has `needs: build`, and the deploy job depends on `release`.
- A failing image scan fails `build`, so `release` and `deploy` do not run and the image is never pushed to GHCR or deployed to Render.
- On a pull request, a failing `dependency-scan` or `build` check reports failure on the commit. Requiring both checks in branch protection blocks the merge.
- On `main`, a failed `dependency-scan` check blocks the merge before a push trigger reaches release. A failed image scan in `build` stops the push pipeline before release and deploy.
- Both scans use the same `HIGH,CRITICAL` threshold, so the gate accepts and rejects the same severities for dependencies and image contents.
