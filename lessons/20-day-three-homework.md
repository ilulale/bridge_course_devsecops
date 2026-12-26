---
title: "Day 3 homework: security gates and remediation"
order: 20
---

# Day 3 homework: security gates and remediation

## Starting repository

- Fork the [bridge_course_devsecops](https://github.com/ilulale/bridge_course_devsecops) repository into the group account.
- Add every group member as a collaborator with write access.
- Clone the fork on each machine.
- Use the `day_three_hw` branch as the starting point for `main`. The workflow deploys only pushes to `main`.
- Enable GitHub Actions in the fork if the Actions tab shows workflows are disabled.

```bash
git clone git@github.com:<group>/<repo>.git
cd <repo>
git fetch origin day_three_hw
git switch main
git reset --hard origin/day_three_hw
git push --force-with-lease origin main
```

- The `day_three_hw` branch contains the lesson server, Dockerfile, tests, Day 2 pipeline jobs, and a Render deploy job.
- The pipeline runs `test`, `build`, `release`, and `deploy`.
- The workflow does not contain security jobs, required security checks, or SARIF uploads.
- The application contains a planted `eval` route in `src/routes/cases.js`.
- The dependency manifest pins `minimist@1.2.5` in `package.json` and `bun.lock`.
- The planted flaws exist so each scanner has a finding to catch.

## Why the hidden history and image need separate gates

- A source scanner reads files at the checked out commit. Semgrep finds the planted `eval` call.
- A dependency scanner reads `package.json` and `bun.lock`. Trivy `fs` finds CVE-2021-44906 in `minimist@1.2.5`.
- An image scanner reads the built image filesystem and package databases. Trivy `image` finds the same vulnerable package inside the image and checks the Alpine base packages.
- A secret scanner reads commit history and pull request patches. Gitleaks on a pull request scans the commits added by that pull request.
- A secret already present on the base branch is not part of a new pull request commit range. The Gitleaks failure therefore uses a temporary canary commit on the feature branch.

## Blocking gates

- A gate fails the workflow when the scanner exits with a non-zero code.
- A scanner that reports findings and exits with code `0` produces a warning, not a gate.
- A failed job reports a failed check on the commit.
- Branch protection blocks a merge only when the failed check is listed as required.
- A required check must run on `pull_request` to report on pull request commits.
- The `release` job must wait for both `build` and the security jobs with `needs: [build, security]`.
- The `deploy` job depends on `release`, so a failing security gate stops the image from reaching GHCR and Render.

## Secret scanning with Gitleaks

- Add a Gitleaks job that runs on `pull_request` and on `push` to `main`.
- Check out full history with `fetch-depth: 0`.
- Request `contents: read` and `pull-requests: write` for review comments.
- Run `gitleaks/gitleaks-action@v3`.
- The action exits non-zero when it finds a secret in the pull request range.
- The check name is `gitleaks`.
- The workflow example is in [Gitleaks in the CI workflow](/cases/gitleaks-workflow).

### Triggering the secret gate

- Create a feature branch for the gates.

```bash
git switch main
git pull
git switch -c feature/day3-gates
```

- Commit the workflow changes for the security gates first.
- Push the branch and open a pull request into `main`.
- Create a temporary file with a fake canary value and commit it as its own commit.

```bash
printf 'AWS_ACCESS_KEY_ID=AKIAQ7Z3M4X6W2K5P7R5\n' > canary.txt
git add canary.txt
git commit -m "Add temporary canary for Gitleaks"
git push
```

- Confirm the `gitleaks` check fails on the pull request.
- Open the failed job log and confirm the finding names the `aws-access-token` rule.
- Remove the canary commit from the branch history. A later commit that deletes the file leaves the secret in the pull request range.

```bash
git reset --hard HEAD~1
git push --force-with-lease
```

- Confirm the new workflow run no longer contains the canary commit and the `gitleaks` check passes.
- Do not merge the canary commit.
- Use only the fake canary value. Never use a real cloud credential.

## Static analysis with Semgrep

- Add a Semgrep job or matrix leg that runs on `pull_request` and on `push` to `main`.
- Run the pinned image `semgrep/semgrep:1.190.0` with `--config p/javascript`, `--config p/default`, and `--error`.
- Scan the `src` and `public` directories.
- Write SARIF with `--sarif --sarif-output=semgrep.sarif`.
- Upload the report as an artifact with `if: always()`.
- The `--error` flag makes findings exit non-zero and fail the check.
- The workflow example is in [Semgrep in the CI workflow](/cases/semgrep-workflow).

### Finding and fixing the planted eval

- Push the workflow changes and open a pull request.
- Confirm the `semgrep` check fails on the `eval` call in `src/routes/cases.js`.
- Open the `semgrep` job log and read the rule id, file, and line.
- Download the `semgrep-sarif` artifact and confirm the result matches the log.
- Replace the `eval` call with a safe parser.

```diff
-  const value = eval(req.query.expression);
-  res.json({ value });
+  const value = Number.parseInt(req.query.expression, 10);
+  if (Number.isNaN(value)) return res.status(400).json({ error: "invalid number" });
+  res.json({ value });
```

- Remove the `biome-ignore` comment that only existed for the planted `eval`.
- Run the linter and tests locally.

```bash
bun run lint
bun test
```

- Push the fix and confirm the `semgrep` check passes on the next run.

## Dependency scanning with Trivy

- Add a Trivy dependency scan that runs on `pull_request` and on `push` to `main`.
- Run `trivy fs` with `--scanners vuln`, `--severity HIGH,CRITICAL`, `--format sarif`, and `--exit-code 1`.
- Write `trivy-fs.sarif` and upload it as the `trivy-fs-sarif` artifact with `if: always()`.
- The check name is `dependency-scan`.
- Cache `~/.cache/trivy` with a key that includes the runner OS and the UTC date, and restore it before the scan.
- Mount the cache into the Trivy container at `/root/.cache/trivy`.
- The workflow example is in [Trivy in the CI workflow](/cases/trivy-workflow).

### Finding and fixing the vulnerable dependency

- Confirm the `dependency-scan` check fails on `minimist@1.2.5`.
- Read the finding and note the installed version and the fixed version.
- Upgrade the package and update both `package.json` and `bun.lock`.

```bash
bun add minimist@1.2.8
```

- Run lint and tests locally.
- Push the fix and confirm the dependency scan exits with code `0` on the next run.

## Image scanning with Trivy

- Add an image scan step to the `build` job after `docker build`.
- Run `trivy image` against `lesson-server:ci` with `--scanners vuln`, `--severity HIGH,CRITICAL`, `--ignore-unfixed`, `--format sarif`, and `--exit-code 1`.
- Mount `/var/run/docker.sock` so the Trivy container can read the local image.
- Mount `~/.cache/trivy` at `/root/.cache/trivy` to reuse the database cache.
- Run the scan before `Start container and smoke test`, `Export image artifact`, and `Upload image artifact`.
- Write `trivy-image.sarif` and upload it as the `trivy-image-sarif` artifact.
- A failing image scan must prevent the image artifact from being created.
- Confirm the check fails while `minimist@1.2.5` is still in the lockfile.
- After the dependency upgrade and rebuild, confirm the image scan passes.
- If the image scan reports an Alpine package finding with a fixed version, update the base image or run `apk upgrade --no-cache` in the Dockerfile before the build.

## SARIF uploads and code scanning

- SARIF is a structured report format that GitHub code scanning imports into alerts.
- Uploading SARIF needs the `security-events: write` permission.
- Upload Semgrep, Trivy `fs`, and Trivy `image` reports with `github/codeql-action/upload-sarif@v4`.
- Give each upload a distinct category: `semgrep`, `trivy-dependencies`, and `trivy-image`.
- Run upload steps with `if: always()` so a failed scan still publishes its report.
- Skip the upload on fork pull requests with the same-repository guard.
- Keep the artifact upload as a fallback for private repositories or fork pull requests.
- Open the Security and quality tab and confirm alerts appear for the failing findings.
- Confirm the alerts close after the fixed commit runs on the fixed branch or `main`.
- The workflow example is in [SARIF uploads in the CI workflow](/cases/sarif-alerts).

## Required checks and pipeline order

- Add `gitleaks`, `semgrep`, `dependency-scan`, `test (1.4.0)`, `test (1.4.5)`, and `build` to the required status checks for `main`.
- Enable Require a pull request before merging and require one approval.
- Enable Dismiss stale pull request approvals when new commits are pushed.
- Enable Do not allow bypassing the above settings.
- Update `release` so it waits for the security gates with `needs: [build, security]`.
- Confirm a failing security gate blocks the merge button.
- Confirm the `release` and `deploy` jobs do not run when a security gate fails.
- Confirm `deploy` still waits for the `production` environment approval.
- Carry over the Render web service and the `production` environment secret `RENDER_DEPLOY_HOOK_URL` from the Day 2 setup. If the service is not configured, follow [Day 2 homework](/lessons/day-two-homework) before the final merge.

## Final verification

- Open the pull request containing the gates and the remediation.
- Confirm every required check is green: `gitleaks`, `semgrep`, `dependency-scan`, `test (1.4.0)`, `test (1.4.5)`, and `build`.
- Approve the pull request and merge it into `main`.
- Open the workflow run for the merge commit.
- Confirm the `test`, security, `build`, and `release` jobs succeed before `deploy`.
- Approve the `production` deployment.
- Confirm the new image is pushed to `ghcr.io/<group>/<repo>` with the full commit SHA tag.
- Confirm the Render service serves the new image.
- Confirm `/health` returns `{"ok":true}` and a lesson route returns HTTP `200`.

```bash
curl -fsS https://<service>.onrender.com/health
curl -o /dev/null -w '%{http_code}\n' https://<service>.onrender.com/lessons/course-overview
```

- Confirm code scanning shows no open findings for the fixed code and dependencies.
- Confirm the `dependency-scan` and `semgrep` pull request comments update or disappear on the fixed run.

## Submission

- Group fork URL and `main` commit SHA.
- Link to the pull request with failed `gitleaks`, `semgrep`, `dependency-scan`, and image scan runs.
- Link to the final green pull request run and the merge commit run.
- Screenshot or log excerpt of the failed `gitleaks` check and the removed canary commit.
- Screenshot of the branch protection required checks.
- Screenshot of code scanning alerts before remediation and the clean state after remediation.
- GHCR image tag or digest for the fixed image.
- Render service URL, `/health` output, and lesson page status code.
- Short root cause and fix note for the secret canary, the `eval` route, the vulnerable dependency, and the image scan.
