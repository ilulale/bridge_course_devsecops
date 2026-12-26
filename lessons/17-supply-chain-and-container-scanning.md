---
title: "Supply chain risks and container scanning with Trivy"
order: 17
---

# Supply chain risks and container scanning with Trivy

## Supply chain risk in a container application

- A software supply chain is every artifact and process that contributes code to a running container, including direct dependencies, transitive dependencies, build tools, base images, and operating system packages.
- A direct dependency is a package listed in `package.json`. A transitive dependency is a package installed because another package depends on it.
- A supply chain vulnerability enters an application when a dependency version, base image, or operating system package contains a known flaw.
- Common supply chain risks include vulnerable package versions, compromised maintainer accounts, typosquatted package names, abandoned packages, and mutable image tags that change content without a visible diff.
- The `bun.lock` file records the exact resolved version and integrity hash of every direct and transitive dependency.
- A lockfile turns dependency inspection into a deterministic check. The scanner evaluates the exact versions that `bun install --frozen-lockfile` installs.
- The `Dockerfile` copies `package.json` and `bun.lock` from the build stage and copies `node_modules` into the final image, so a vulnerable package in the lockfile is present in the running container even when application code never imports it.
- The base image `oven/bun:1-alpine` supplies the Bun runtime, Alpine Linux packages, and system libraries. A flaw in any of those packages is part of the image even when no application code changes.
- A vulnerability scanner compares installed package versions against a vulnerability database of known advisories. A finding means the version is affected by a published advisory. It does not prove that the vulnerable function is reachable from application code.
- A finding with a fixed version has a published upgrade path. The installed version and fixed version in the report identify the minimum version that resolves the advisory.

## SAST, SCA, and image scanning compared

- Static application security testing reads source code and finds unsafe code patterns. Semgrep in the `semgrep` job covers this category.
- Software composition analysis (SCA) reads dependency manifests and lockfiles and compares package versions against known advisories. Trivy `fs` covers this category.
- Container image scanning reads the built image filesystem, including operating system packages, system libraries, and application dependencies copied into layers. Trivy `image` covers this category.
- Each check reads a different artifact and answers a different question. Clean source can depend on a vulnerable package, and a clean lockfile can sit on a base image with vulnerable system libraries.
- SCA does not need an image build. It reads the lockfile from the checkout and runs in parallel with tests and source analysis.
- Image scanning needs the built image. It catches operating system packages from the base image and confirms which dependency files and packages actually reached the final image.

| Check | Tool | Artifact | Example finding |
|---|---|---|---|
| Secret scanning | Gitleaks | Commit history and pull request diff | Committed API token |
| SAST | Semgrep | Source files | Request input passed to `eval` |
| SCA | Trivy `fs` | Manifest and lockfile | Vulnerable version of a dependency |
| Image scanning | Trivy `image` | Built image layers and package databases | Vulnerability in a base image OS package or bundled dependency |

## Severity levels and exit code gating

- A scanner assigns each finding a severity from the advisory, such as CRITICAL, HIGH, MEDIUM, LOW, or UNKNOWN.
- Trivy accepts a comma-separated list in `--severity`. The filter controls both which findings are reported and which findings count toward a non-zero exit code.
- `--severity HIGH,CRITICAL` reports only high and critical findings and ignores lower severities.
- Trivy exits with code `0` after a completed scan when `--exit-code` is not set, regardless of findings.
- `--exit-code 1` makes Trivy exit with code `1` when at least one finding remains after all filters are applied.
- A step fails on a non-zero exit code. A failed step fails its job, and the job reports a failed status check on the commit.
- A failed required check blocks the merge on a pull request and blocks dependent jobs through `needs`.
- A severity threshold turns the scan into a gate. The report still shows the findings that matter, and lower severity findings outside the threshold do not fail the job.
- `--ignore-unfixed` excludes findings that have no fixed version. Without that flag, a base image advisory with no upstream fix fails every run until the image vendor publishes a patch, which blocks unrelated changes.
- The threshold and ignore settings are policy decisions. High and critical findings with available fixes form a clear blocking gate. Lower severity findings can be reported without blocking.

## Scanning dependencies with Trivy fs

- Trivy is a vulnerability scanner that reads lockfiles, filesystems, repositories, and container images.
- The `trivy fs` subcommand scans a directory tree. It discovers manifests and lockfiles and matches the package versions against the vulnerability database.
- `--scanners vuln` limits the scan to vulnerability detection. Trivy also supports secret and misconfiguration scanners, and an explicit scanner list keeps the job focused on dependency advisories.
- Trivy downloads or updates its vulnerability database on the first run. The database lookup needs network access.
- The `aquasec/trivy` image includes the `trivy` command, so the scan needs no host installation.
- Mounting the repository into the container at `/repo` lets Trivy read `package.json` and `bun.lock` from the working tree.

```bash
docker run --rm -v "$PWD:/repo" aquasec/trivy:latest fs \
  --scanners vuln \
  --severity HIGH,CRITICAL \
  --exit-code 1 \
  /repo
echo $?
```

- The scan reads the lockfile, prints a table for each detected manifest or lockfile, and exits with code `1` when a high or critical finding exists.
- The report table lists Library, Vulnerability, Severity, Status, Installed Version, Fixed Version, and Title.
- `Status` is `fixed` when the advisory has a published fixed version. The `Fixed Version` column names the minimum version that removes the finding.
- Running the command from the repository root gives the same input as the checkout in CI.
- `bun audit` is an alternative local check wired to the `audit` script in `package.json`. The Trivy command in the workflow provides the CI gate and uses the same database source for dependency and image scans.

## Vulnerable dependency example in this application

- A manifest pinned to `"lodash": "4.17.20"` and its `bun.lock` entry resolve that version.
- Lodash 4.17.20 is affected by CVE-2021-23337, a high severity command injection in the `template` function, and CVE-2020-28500, a medium severity regular expression denial of service in `toNumber`, `trim`, and `trimEnd`.
- Both advisories are fixed in lodash 4.17.21.
- Trivy also reports CVE-2026-4800, a high severity arbitrary code execution flaw in template imports, fixed in lodash 4.18.0.
- The high severity CVE-2021-23337 passes the `HIGH,CRITICAL` threshold, so `trivy fs` exits with code `1`.
- CVE-2020-28500 is medium severity and is excluded by the severity filter, so the gated run reports only the high finding.

```text
bun.lock (bun)
==============
Total: 1 (HIGH: 1)

┌─────────┬────────────────┬──────────┬────────┬───────────────────┬───────────────┬─────────────────────────────────────┐
│ Library │ Vulnerability  │ Severity │ Status │ Installed Version │ Fixed Version │ Title                               │
├─────────┼────────────────┼──────────┼────────┼───────────────────┼───────────────┼─────────────────────────────────────┤
│ lodash  │ CVE-2021-23337 │ HIGH     │ fixed  │ 4.17.20           │ 4.17.21       │ command injection via template      │
└─────────┴────────────────┴──────────┴────────┴───────────────────┴───────────────┴─────────────────────────────────────┘
```

- The finding names the package, advisory, severity, installed version, and fixed version, which is enough to choose the upgrade target.
- Upgrading with Bun updates both `package.json` and `bun.lock`.

```bash
bun add lodash@4.18.1
```

- The command changes the dependency entry to `4.18.1` and rewrites the lockfile entry with the new version and integrity hash.
- Rerunning `trivy fs` with the same flags reports no high or critical findings and exits with code `0`.
- A dependency with no direct vulnerable code path still needs the upgrade. Upgrading to the fixed version removes the advisory from the scan and from every image built from the commit.
- The open test [pull request #6](https://github.com/ilulale/bridge_course_devsecops/pull/6), "Add vulnerable minimist dependency for Trivy gate", adds `minimist` 1.2.5 to `package.json` and `bun.lock`. Both the dependency scan and the image scan in the `build` job fail on the finding.

## Scanning the built image

- A container image contains the base image filesystem, the OS package database, copied application files, and installed dependencies.
- `trivy image` inspects the image layers and reports vulnerabilities for both operating system packages and language packages.
- An image scan runs after `docker build` and before the image is exported as an artifact or pushed to a registry. The scan evaluates the artifact that would be deployed.
- The `build` job builds `lesson-server:ci`, runs smoke tests, and uploads the image tar artifact. The `release` job downloads that artifact and pushes it to GHCR on `main`.
- Scanning inside the `build` job after `docker build` means a failing scan stops the workflow before the artifact is uploaded, and the `release` job never runs because `release` needs `build`.
- A Trivy container reads the local Docker daemon image through the mounted Docker socket.

```bash
docker build -t lesson-server:ci .
docker run --rm \
  -v /var/run/docker.sock:/var/run/docker.sock \
  aquasec/trivy:latest image \
  --scanners vuln \
  --severity HIGH,CRITICAL \
  --ignore-unfixed \
  --exit-code 1 \
  lesson-server:ci
echo $?
```

- `--ignore-unfixed` drops advisories with no fixed version, such as operating system packages waiting on an Alpine update. Findings with a fixed version still fail the gate.
- With lodash 4.17.20 in the lockfile, the image scan reports the same CVE-2021-23337 finding under the application dependency section and exits with code `1`.
- The image scan also reports any high or critical findings in the Alpine packages of `oven/bun:1-alpine`.
- After the lodash upgrade and rebuild, the dependency finding disappears from the image report.
- A base image finding with a fixed version is cleared by running `apk upgrade --no-cache` in the `Dockerfile` before the image is built, or by moving to a newer base image tag that already includes the patch.

## Trivy in the CI workflow

- The [Trivy in the CI workflow](/cases/trivy-workflow) page walks through the dependency scan matrix leg and the Trivy image scan steps from `.github/workflows/ci.yml`.
- The dependency scan is a leg of the `security` matrix job with `scan: trivy-fs` and `check: dependency-scan`.
- The matrix job needs no `needs` key because it reads the lockfile from its own checkout and does not wait for tests or a build.
- The matrix uses `fail-fast: false`, so a failed dependency scan leg does not cancel the Gitleaks or Semgrep legs.
- The dependency scan leg uses the job-level `contents: read` permission for checkout and `security-events: write` for the SARIF upload.
- The dependency scan writes `trivy-fs.sarif` and uploads it as the `trivy-fs-sarif` artifact through the shared upload step.
- The dependency scan restores `~/.cache/trivy` from `actions/cache@v6` and mounts it into the Trivy container at `/root/.cache/trivy`.
- The cache key uses the runner OS and the UTC date, and the restore prefix falls back to an earlier day.
- The image scan is a step in the existing `build` job directly after `docker build` and before the smoke tests and artifact export.
- The image scan restores the same Trivy database cache and mounts it into the image scan container.
- The image scan writes `trivy-image.sarif` and uploads it as the `trivy-image-sarif` artifact.
- Both SARIF uploads use `if: always()` so findings remain available when a scan fails.
- The `trivy-comment` job runs on pull requests after the `security` matrix and `build` with `needs: [security, build]`.
- The comment job posts one sticky pull request comment with both dependency and image findings, grouped by scan and sorted by severity.
- Each finding in the comment includes severity, package and installed version, file and line, vulnerability link, description, and fixed version.
- A clean scan removes the old comment, and a repeated push updates the existing comment instead of adding another one.
- A failure in either scan fails its leg or job and reports a failed check. The `dependency-scan` check can be added to the required checks for `main` in branch protection, and `build` is already a required check in the repository.
- The `release` job declares `needs: [build, security]`, so a failing `dependency-scan`, `semgrep`, or `gitleaks` leg stops the image from reaching GHCR or Render.
- A pull request runs both scans, and a failing `build` or `dependency-scan` check stops the merge.
- On `main`, a failing image scan stops the build job before the image reaches GHCR or Render.
- The [security scan matrix](/cases/security-scan-matrix) page documents the matrix structure, conditional steps, and Trivy database caching in detail.

## Interpreting and clearing findings

- Read the package name, vulnerability identifier, severity, installed version, and fixed version from the report before changing code.
- A fixed version in the same major line is the smallest change. Update the dependency with `bun add package@fixed-version` and commit both `package.json` and `bun.lock`.
- A fixed version that requires a major upgrade can change APIs. Run lint and tests against the new version before pushing.
- For an image finding in an OS package, rebuild after pulling the current base image digest. If the base image vendor has not rebuilt with the patched package, the finding remains until the vendor publishes an update.
- A transitive dependency finding is cleared by upgrading the direct dependency that pulls it in or by adding a lockfile resolution override.
- `--ignore-unfixed` keeps unfixed vendor advisories from blocking the gate. The advisory still appears in an unfiltered scan and returns when a fix becomes available.
- Confirm the fix locally with the same Trivy command and severity flags as the workflow, then push the commit and wait for a new workflow run.
- The scan does not fail the job when only medium or low findings exist at the `HIGH,CRITICAL` threshold. Raising or lowering the threshold changes blocking policy for every future pull request.
- The scan reads the lockfile and image contents. It does not inspect source patterns like Semgrep or git history like Gitleaks, so the three checks complement each other as separate required checks.
