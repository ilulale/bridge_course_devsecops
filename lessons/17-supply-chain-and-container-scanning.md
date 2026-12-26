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

- `package.json` pins `"lodash": "4.17.20"`, and `bun.lock` resolves the same version.
- Lodash 4.17.20 is affected by CVE-2021-23337, a high severity command injection in the `template` function, and CVE-2020-28500, a medium severity regular expression denial of service in `toNumber`, `trim`, and `trimEnd`.
- Both advisories are fixed in lodash 4.17.21.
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
bun add lodash@4.17.21
```

- The command changes the dependency entry to `4.17.21` and rewrites the lockfile entry with the new version and integrity hash.
- Rerunning `trivy fs` with the same flags reports no high or critical findings and exits with code `0`.
- A dependency with no direct vulnerable code path still needs the upgrade. Upgrading to the fixed version removes the advisory from the scan and from every image built from the commit.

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
- A base image finding with a fixed version requires rebuilding on an updated `oven/bun:1-alpine` digest or moving to a newer base image tag.

## Trivy in the CI workflow

- The dependency scan joins `.github/workflows/ci.yml` as a `dependency-scan` job beside `test` and `gitleaks`.
- The job needs no `needs` key because it reads the lockfile from its own checkout and does not wait for tests or a build.
- The job uses the top-level `contents: read` permission for checkout.
- The image scan is a step in the existing `build` job directly after `docker build` and before the smoke tests and artifact export.
- A failure in either scan fails its job and reports a failed check. The `dependency-scan` check can be added to the required checks for `main` in branch protection, and `build` is already a required check in the repository.
- Because `release` and `deploy` run only on a push to `main` and depend on `build`, a pull request runs both scans, and a failing `build` check stops the merge. On `main`, a failing image scan stops the build job before the image reaches GHCR or Render.

```yaml
jobs:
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

  build:
    needs: test
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - name: Download test reports
        uses: actions/download-artifact@v7
        with:
          pattern: test-report-*
          path: test-reports
          merge-multiple: true
      - name: Verify test reports
        run: |
          test -s test-reports/junit-1.4.0.xml
          test -s test-reports/junit-1.4.5.xml
          ls -lh test-reports
      - name: Build image
        run: docker build -t lesson-server:ci .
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
      - name: Start container and smoke test
        run: |
          docker run -d --name lesson-server -p 127.0.0.1:3000:3000 lesson-server:ci
          for attempt in $(seq 1 30); do
            curl -fsS http://127.0.0.1:3000/health > /dev/null 2>&1 && break
            sleep 1
          done
          curl -fsS http://127.0.0.1:3000/health
          curl -fsS http://127.0.0.1:3000/lessons/containers-and-images > /dev/null
      - name: Verify container user
        run: test "$(docker run --rm lesson-server:ci id -u)" = "1000"
      - name: Stop container
        if: always()
        run: docker rm -f lesson-server
```

- The scan step sits before the smoke tests, so a vulnerable image fails fast without spending time starting the container.
- `actions/checkout@v5` matches the checkout version already used by `build`.
- The `aquasec/trivy:latest` tag tracks the current Trivy release. Pinning a specific version tag makes the vulnerability database and CLI behavior reproducible between runs.
- Docker socket access is available on GitHub-hosted Ubuntu runners, so the Trivy container can query the image built in the previous step.
- The existing `test`, `gitleaks`, `release`, and `deploy` jobs stay unchanged.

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
