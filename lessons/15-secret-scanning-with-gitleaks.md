---
title: "Secret scanning with Gitleaks"
order: 15
---

# Secret scanning with Gitleaks

## Secret detection in version control

- A secret is a credential that grants access to a system or data, such as an API key, access token, password, private key, or webhook URL.
- Secret detection scans source files, configuration, and commit history for strings that look like credentials.
- A committed secret is readable by anyone who can clone the repository, open a pull request, browse a commit, or read a fork.
- Workflow logs, build artifacts, and container layers built from the commit can also copy the value.
- Deleting the line or file in a later commit removes the value from the current tree only.
- Git keeps the earlier commit object in the history, and that commit remains reachable from the branch, tags, clones, and forks.
- `git log -p` and `git show <commit>` reproduce the deleted value from history at any time.
- A secret scanner that reads git history sees the earlier commit even when the current file is clean.
- A pull request that adds a secret in one commit and deletes it in a second commit still contains both commits. A scan of the pull request commit range finds the addition.
- Removing the value from disk does not revoke access. Copies can remain in shells, CI logs, artifacts, backups, forks, and earlier clones held by others.
- A leaked credential must be rotated at the provider that issued it. Rotation invalidates the old value and issues a replacement.
- Rewriting history changes commit identifiers and removes the value from updated refs. It does not recall copies already taken and does not replace rotation.

## How Gitleaks finds secrets

- Gitleaks is a secret scanner with a library of default rules and support for custom rules.
- A rule combines a regular expression with an optional minimum Shannon entropy value and keywords that must appear near a match.
- The regular expression matches the format of a known credential type, such as the `AKIA` prefix and sixteen following characters of an AWS access key.
- Entropy measures the randomness of a matched string. A minimum entropy threshold filters out low-entropy placeholders such as `AKIAXXXXXXXXXXXXXXXX`.
- Some rules match known prefixes such as `ghp_` for GitHub tokens or headers such as `-----BEGIN PRIVATE KEY-----` for private keys.
- A match produces a finding with a rule identifier, file, line, commit, author, entropy score, and fingerprint.
- A finding means a value matches a rule. It does not prove that the credential is valid, so the value still needs review.
- The default `aws-access-token` rule allowlists values ending in `EXAMPLE`, so the AWS documentation placeholder `AKIAIOSFODNN7EXAMPLE` does not trigger a finding.
- `gitleaks git` scans patches from the repository commit history by running `git log -p`.
- `gitleaks dir` scans files in a directory without reading commit history.
- `gitleaks stdin` scans text from standard input.
- History scanning reads each commit diff, so a value added and later removed remains detectable in the commit that added it.
- On a pull request, the Gitleaks GitHub Action scans the commits in the pull request range. It does not scan the entire repository history on every pull request.

## Gitleaks job in the CI workflow

- The `gitleaks` job runs in `.github/workflows/ci.yml` beside the `test` and `build` jobs.
- The job has no `needs` key, so it starts in parallel with the test matrix and does not wait for lint, tests, or the image build.
- The workflow triggers on `pull_request` to `main` and on `push` to `main`, so the job reports on every pull request and scans pushes after merge.
- The top-level `permissions` block grants `contents: read`. The job adds `pull-requests: write` because the action posts review comments on pull requests with `GITHUB_TOKEN`.
- `actions/checkout@v6` checks out the repository with `fetch-depth: 0`.
- The default checkout is a shallow clone with only the latest commit. Gitleaks needs the commit range around the pull request base and head, so the full history must be present.
- `gitleaks/gitleaks-action@v3` is the current major version of the action. Version 3.0.0 moves the runtime from Node 20 to Node 24 and keeps the same inputs and environment variables.
- The action installs its own Gitleaks binary, runs it with redaction enabled, writes a SARIF report, writes a job summary, uploads the report as the `gitleaks-results.sarif` artifact, and comments on pull requests.
- `GITHUB_TOKEN` passes the workflow token into the action. The action uses it to list pull request commits and post review comments. A pull request scan exits with an error when the variable is missing.
- `GITLEAKS_LICENSE` is required for repositories owned by an organization account. Personal accounts do not need a license key. An organization obtains a free key from gitleaks.io and stores it as the `GITLEAKS_LICENSE` secret.

```yaml
  gitleaks:
    name: gitleaks
    runs-on: ubuntu-latest
    permissions:
      contents: read
      pull-requests: write
    steps:
      - uses: actions/checkout@v6
        with:
          fetch-depth: 0
      - name: Run Gitleaks
        uses: gitleaks/gitleaks-action@v3
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
          GITLEAKS_LICENSE: ${{ secrets.GITLEAKS_LICENSE }}
```

- The job key `gitleaks` and the `name: gitleaks` value keep the reported check name stable.
- Job-level `permissions` replace the top-level permission set for this job, so `contents: read` is repeated.
- `pull-requests: write` allows the action to create review comments. The action also reads pull request commits through the GitHub API.
- `fetch-depth: 0` fetches all commits, branches, and tags so the action can resolve the pull request commit range.
- The action fails the step when Gitleaks reports leaks. The job fails and reports a failed `gitleaks` check on the commit.
- On a pull request, the action scans the commit range from the first pull request commit through the last one. On a push to `main`, it scans the pushed commits.
- A value matching a rule, including a value deleted later in the same pull request, causes the check to fail.
- The action redacts secret values in logs and reports. The finding still names the rule, file, line, commit, author, entropy, and fingerprint.
- When `secrets.GITLEAKS_LICENSE` is unset, the environment variable is empty. Personal accounts ignore the empty value. Organization accounts fail with a missing-license error.

## Required status check

- The `gitleaks` job reports a status check named `gitleaks` on each pull request commit.
- Branch protection on `main` adds `gitleaks` to the required status checks beside `test (1.4.0)`, `test (1.4.5)`, and `build`.
- The check appears in the branch protection list after the workflow runs once with the job present.
- A failed `gitleaks` check blocks the merge button even when the other checks pass and a reviewer approves.
- A pending or missing `gitleaks` check also blocks the merge.
- Renaming the job changes the check name, and the branch protection rule must be updated to the new name.
- The workflow must keep running on `pull_request` for the check to report on pull requests.
- Branch protection steps and check names are covered in [Required checks and debugging failed workflows](/lessons/required-checks-and-debugging).

## Running Gitleaks locally

- A local scan reproduces rule matching before a commit is pushed to a pull request.
- The Gitleaks container image includes the `gitleaks` command and `git`, so it needs no host installation.
- The local commands mount the repository at `/repo` inside the container.
- `gitleaks git /repo --redact -v` scans commit history and prints one block per finding.
- `--redact` replaces the matched secret with `REDACTED` in output and reports so a terminal or log does not receive the value.
- `-v` prints full finding details. Without `-v`, the log still reports the leak count.
- The command exits with code 0 when no leaks are found and code 1 when leaks are found.
- A local scan after a missed secret shows the finding before the pull request does.

```bash
docker run --rm -v "$PWD:/repo" ghcr.io/gitleaks/gitleaks:latest git /repo --redact -v
echo $?
```

- Run the command from the repository root after committing the change under test. The `git` command scans commits, not uncommitted files.
- To scan uncommitted files in the working tree, use the `dir` command.

```bash
docker run --rm -v "$PWD:/repo" ghcr.io/gitleaks/gitleaks:latest dir /repo --redact -v
```

- The action installs a pinned Gitleaks version that may differ from the image's `latest` tag. Compare the `gitleaks version:` line in the action log with the local version when results differ.

```bash
docker run --rm ghcr.io/gitleaks/gitleaks:latest version
```

## Triggering the gate on a test branch

- A test branch verifies that the gate fails on a matching value without exposing a real credential.
- The value below is a fake AWS access key ID used to trigger the default `aws-access-token` rule. It does not belong to an AWS account.
- The value is the prefix `AKIA` followed by the sixteen characters `Q7Z3M4X6W2K5P7R5`. The `printf` command joins the two parts into the test file.
- The default `EXAMPLE` allowlist does not match this test value, so Gitleaks reports it.

```bash
git switch main
git pull
git switch -c test/gitleaks-trigger
printf 'Fake test value only.\nAWS_ACCESS_KEY_ID=AKIA%s\n' Q7Z3M4X6W2K5P7R5 > fake-secret.txt
git add fake-secret.txt
git commit -m "Add fake test secret"
docker run --rm -v "$PWD:/repo" ghcr.io/gitleaks/gitleaks:latest git /repo --redact -v
echo $?
```

- The scan prints the finding, masks the value as `REDACTED`, and exits with code 1.
- The finding names `RuleID: aws-access-token`, `File: fake-secret.txt`, `Line: 2`, a commit hash, and a fingerprint made from commit, file, rule, and line.

```text
Finding:     AWS_ACCESS_KEY_ID=REDACTED
Secret:      REDACTED
RuleID:      aws-access-token
Entropy:     3.921928
File:        fake-secret.txt
Line:        2
Commit:      <commit-sha>
Fingerprint: <commit-sha>:fake-secret.txt:aws-access-token:2
```

- Push the test branch and open a pull request into `main`.

```bash
git push -u origin test/gitleaks-trigger
```

- The push alone does not start the workflow because the `push` trigger includes only `main`. Opening the pull request starts the `pull_request` run.
- The `gitleaks` check fails on the pull request. The `test` job runs in parallel and may pass independently. The merge button stays blocked while `gitleaks` is required.
- The test branch must not be merged.

### Reading the failed check

- Open the pull request Checks tab and select the failed `gitleaks` job.
- Expand the `Run Gitleaks` step in the job log.
- The log shows the Gitleaks command and the finding with `REDACTED` in place of the value, the rule identifier, file, line, commit, entropy, and fingerprint.
- The final lines report that leaks were detected, and the action exits non-zero.
- The job summary table lists Rule ID, Commit, Secret URL, Start Line, Author, Date, Email, and File.
- On a pull request, the action posts a review comment on the matching file and line. The comment names the rule ID, commit, and fingerprint, and prints a command that appends the fingerprint to `.gitleaksignore`.
- The action uploads `gitleaks-results.sarif` as a workflow artifact for download from the run page.
- The logs and reports are redacted. A real secret still must not be pushed to test the gate.

### Confirming history keeps the value

- Delete `fake-secret.txt` and commit the deletion on the same test branch.
- Push the new commit to the pull request.
- Gitleaks scans the full pull request commit range, which still includes the commit that added the file.
- The `gitleaks` check fails again because the addition commit remains in the range.
- A new commit that removes a secret does not clean a pull request. Removing the commit requires rewriting the branch history or opening a new branch from `main`.

```bash
git rm fake-secret.txt
git commit -m "Remove fake test secret"
git push
```

- The same retention applies after merge. A removal commit on `main` does not erase the earlier commit from repository history or clones.

### Cleaning up the test branch

- Close the pull request on GitHub without merging it.
- Delete the local and remote test branch.

```bash
git switch main
git branch -D test/gitleaks-trigger
git push origin --delete test/gitleaks-trigger
```

- The remote branch is deleted. The closed pull request and its commits may remain accessible by URL or commit SHA.
- The test value is fake and has no access to any system, so the remaining commit object is safe.
- Never use a real credential to test a failing gate. A real credential placed in a commit is exposed before the gate fails.

## False positives and baselines

- A false positive is a finding that points at a non-secret value, such as an example, a test fixture, or a random string that matches a rule.
- Confirm that the value is not a real credential before suppressing it. A real leaked credential must be removed and rotated.
- The narrowest suppression is an inline `gitleaks:allow` comment on the matching line. Gitleaks ignores that line, and the comment is visible in code review.
- A `.gitleaksignore` file in the repository root lists finding fingerprints in the form `<commit-sha>:<file>:<rule-id>:<line>`.
- The pull request comment from the action prints the exact `echo` command that appends the current fingerprint to `.gitleaksignore`.
- A fingerprint includes the commit SHA, so adding the same value in a later commit produces a new fingerprint that is not covered by the old entry.
- Review `.gitleaksignore` changes in the pull request like code. Do not append fingerprints for real secrets or values that could become real credentials.
- A baseline is a Gitleaks report of existing findings used during CLI scans to hide old findings and report only new ones.
- Create a baseline without storing real secret values by passing `--redact` and writing the report outside the repository.
- Apply the baseline with `--baseline-path` on later local scans.
- Review and regenerate the baseline when old findings are fixed. Never add a new finding to the baseline to make a check pass.
- The Gitleaks action does not accept `--baseline-path`. Use `.gitleaksignore` or inline `gitleaks:allow` for accepted findings in the pull request workflow.
- A broad allowlist rule in a custom `.gitleaks.toml` can hide future real secrets. Restrict any rule tuning to a specific path or value and review the configuration change.

```bash
mkdir -p /tmp/gitleaks-baseline
docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD:/repo" -v /tmp/gitleaks-baseline:/reports ghcr.io/gitleaks/gitleaks:latest git /repo --redact --report-format json --report-path /reports/baseline.json
docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD:/repo" -v /tmp/gitleaks-baseline:/reports ghcr.io/gitleaks/gitleaks:latest git /repo --redact --baseline-path /reports/baseline.json --report-path /reports/findings.json
```

- The first command writes the baseline report to `/tmp/gitleaks-baseline/baseline.json` on the host.
- The second command reports only findings that are not in the baseline.
- The `--user` and `HOME` settings keep the report files owned by the local user.

## Secret remediation

- Removing the file or rewriting commits does not make an exposed credential safe. The credential is compromised once another person or system can read it.
- Revoke or rotate the credential at the issuing provider first. The old value stops working, and the replacement is generated by the provider.
- Store the replacement as an encrypted repository secret or environment variable outside source, then update the code or workflow to read it. The [Secrets, environments, and Render deployment](/lessons/secrets-and-environments) lesson shows how workflow steps receive secrets.
- Remove the value from the current branch and replace hardcoded test values with placeholders or generated values that do not match credential rules.
- Remove the offending commits from a pull request branch before expecting the check to pass. An interactive rebase, reset, or squash that drops the commit followed by a force-push replaces the branch history and starts a new workflow run.
- If the secret reached `main` or another shared branch, rewriting history with a tool such as `git filter-repo` changes every affected commit SHA. Every clone and open pull request based on the old history must be updated or discarded.
- Rewriting history cannot recall clones, forks, logs, artifacts, or backups. Rotation remains required after a history rewrite.
- Check Actions logs and artifacts for the leaked value. Delete affected artifacts and rotate any credential that appeared in them.
- Push the clean branch and wait for a new workflow run. The `gitleaks` check passes when the commit range no longer contains a rule match, and the merge becomes available after every required check succeeds.
