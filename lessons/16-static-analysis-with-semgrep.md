---
title: "Static analysis with Semgrep"
order: 16
---

# Static analysis with Semgrep

## What static analysis checks

- Static application security testing (SAST) reads source code without running it.
- A SAST tool parses code into a syntax tree and matches it against security rules.
- Rules can match single expressions, multi-line call patterns, and data flowing from an input to a dangerous sink.
- Static analysis finds unsafe code paths even when no test exercises those paths.
- Static analysis reports a finding with a rule identifier, severity, message, file path, line number, and matching code.
- Static analysis can report false positives when code is safe in context but matches the rule pattern.
- Semgrep is a SAST tool that runs YAML rules against source in many languages, including JavaScript and TypeScript.

## Static analysis compared with secret scanning and dependency checks

- Secret scanning looks for credentials, API keys, and tokens committed to the repository.
- SAST looks at how the program handles data, for example passing user input into `eval` or building a SQL query with string concatenation.
- Dependency scanning looks for known vulnerable package versions in the dependency manifest and lockfile.
- A hardcoded token can be a secret scanning finding while the code around it has no injection flaw.
- An injection flaw can exist with no secret and no vulnerable dependency.
- The checks answer different questions, so the workflow runs each check as its own job with its own status result.

## Why the pull request gate needs static analysis

- Linting checks code style and common JavaScript mistakes.
- Unit tests check behavior that the tests cover.
- Code review depends on a reviewer noticing a dangerous pattern in the diff.
- A dynamic expression passed to `eval` or an unparameterized SQL query can pass lint, tests, and review.
- The vulnerability becomes exploitable when the code reaches production.
- A Semgrep job on every pull request scans the changed code before merge and reports a failing check when a rule matches.

## Semgrep rules and languages

- A Semgrep rule is a YAML file with an `id`, a `message`, a `severity`, one or more `languages`, and one or more patterns.
- The `languages` key tells Semgrep which parsers to use, so a JavaScript rule applies only to JavaScript and TypeScript files when configured for those languages.
- Semgrep analyses each file with the parser for its detected language.
- A ruleset is a named collection of rules stored in the Semgrep Registry.
- The `p/javascript` ruleset contains rules for JavaScript and TypeScript code.
- The `p/default` ruleset contains rules across supported languages, including JavaScript and TypeScript.
- Passing `--config` more than once loads each ruleset in the same scan.
- The scan uses `--config p/javascript` and `--config p/default`.
- Explicit registry rulesets need no Semgrep account, token, or language detection.
- Semgrep skips files matched by `.gitignore` and its default ignore patterns, including `node_modules/`, `dist/`, `build/`, `test/`, and `tests/`.
- The `semgrep/semgrep:1.190.0` container image pins the Semgrep CLI version, so the CI job needs no Python or Semgrep installation on the runner.
- The `semgrep scan` command runs rules supplied with `--config` and needs no account or token.
- Setting `SEMGREP_SEND_METRICS` to `off` disables usage metrics upload during the scan.
- The `semgrep ci` command loads organization policy from Semgrep AppSec Platform and needs a platform token.

## Injection patterns in the source

- Injection happens when untrusted input becomes code or query structure instead of remaining data.
- Semgrep rules match the source pattern where input reaches an execution or query sink.
- Two common JavaScript patterns are dynamic code execution through `eval` and SQL query text built by concatenation.

### Dynamic code execution

- `eval` parses and executes a string as JavaScript in the current scope.
- When the string contains request data, an attacker can execute arbitrary JavaScript with the process permissions.
- A rule such as `javascript.browser.security.eval-detected.eval-detected` flags dynamic `eval` calls.
- The pattern below passes the `expression` query parameter directly into `eval`.

```js
const value = eval(req.query.expression);
```

- `new Function` and `vm.runInContext` can execute dynamic code in the same way and have their own Semgrep rules.

### SQL query concatenation

- A SQL query string built from user input lets the input change the query structure.
- The example below inserts a request value into a query with a template literal and runs the concatenated text.

```js
const sql = `SELECT * FROM lessons WHERE slug = '${slug}'`;
db.query(sql);
```

- The same flaw exists with `+` string concatenation.
- Parameterized queries keep query structure and values separate.
- The database driver binds each placeholder value as data, so input cannot add SQL syntax.

```js
await db.query("SELECT * FROM lessons WHERE slug = ?", [slug]);
```

- The placeholder character depends on the database driver. PostgreSQL drivers commonly use `$1` instead of `?`.
- Semgrep has SQL injection rules for common database drivers that match concatenated input flowing into the query call.

## Semgrep in the CI workflow

- The `semgrep` job is added to `.github/workflows/ci.yml` beside the existing `test`, `gitleaks`, and `build` jobs.
- The workflow already runs on `pull_request` to `main` and on `push` to `main`, so the job reports a check on every pull request and scans the default branch after merge.
- The top-level `permissions` block grants `contents: read`. The job needs that permission for checkout and no write permission for a community edition scan.
- The job has no `needs` dependency, so it runs in parallel with the other jobs.
- The job uses the pinned `semgrep/semgrep:1.190.0` container image and runs `semgrep scan --config p/javascript --config p/default --error --sarif --sarif-output=semgrep.sarif src public`.

```yaml
  semgrep:
    name: semgrep
    runs-on: ubuntu-latest
    container:
      image: semgrep/semgrep:1.190.0
    env:
      SEMGREP_SEND_METRICS: "off"
    steps:
      - uses: actions/checkout@v6
      - name: Scan source with Semgrep
        run: semgrep scan --config p/javascript --config p/default --error --sarif --sarif-output=semgrep.sarif src public
      - name: Upload Semgrep SARIF artifact
        if: always()
        uses: actions/upload-artifact@v6
        with:
          name: semgrep-sarif
          path: semgrep.sarif
          if-no-files-found: warn
          retention-days: 7
```

- The excerpt shows the complete `semgrep` job from `.github/workflows/ci.yml`.
- `container.image` starts the job inside the official Semgrep image at version `1.190.0` with the `semgrep` command on the path.
- `SEMGREP_SEND_METRICS` set to `off` disables metrics upload for the registry rulesets.
- `actions/checkout@v6` clones the pull request commit into the container working directory.
- `--config p/javascript` loads the JavaScript and TypeScript ruleset.
- `--config p/default` loads the broader community ruleset that includes the `eval` detection rule.
- The targets `src` and `public` limit the scan to the application JavaScript source.
- `--error` makes `semgrep scan` finish with exit code 1 when any finding is reported.
- Without `--error`, `semgrep scan` finishes with exit code 0 when the scan completes even if it reports findings.
- `--sarif` selects SARIF output and `--sarif-output=semgrep.sarif` writes the report to that file in the container workspace.
- A non-zero exit fails the step, fails the job, and reports a failed `semgrep` check on the commit.
- The `Upload Semgrep SARIF artifact` step runs with `if: always()`, so the report is uploaded even when the scan fails.
- The artifact is named `semgrep-sarif` and remains available for seven days.
- A scan error such as an invalid config also exits non-zero and fails the job.
- Semgrep findings appear in the `Scan source with Semgrep` step log of the failed job and in the uploaded `semgrep.sarif` file.
- The [first CI workflow](/lessons/first-ci-workflow) lesson covers the existing workflow structure that the job joins.

## Required status check

- The job reports a check named `semgrep` because the job `name` is `semgrep`.
- Branch protection on `main` can require the `semgrep` check before a pull request merges.
- The check appears in the branch protection list after the workflow runs once with the job present.
- A failing `semgrep` check blocks the merge button even when other checks pass.
- The job must keep running on `pull_request` for the check to report on pull request commits.
- Adding the check uses the same branch protection flow described in [required checks and debugging](/lessons/required-checks-and-debugging).

## Running Semgrep locally

- Run the same pinned container image from the repository root.

```bash
docker run --rm -e SEMGREP_SEND_METRICS=off -v "$PWD:/src" -w /src semgrep/semgrep:1.190.0 semgrep scan --config p/javascript --config p/default --error src public
echo $?
```

- The volume mount makes the repository available at `/src` inside the container.
- The command uses the same image version, rulesets, metrics setting, targets, and `--error` flag as the CI job.
- A clean result exits with code 0 and prints no findings.
- A finding prints the rule, severity, message, file, line, and code, then exits with code 1.
- To scan one file while iterating, pass the path as the target.

```bash
docker run --rm -e SEMGREP_SEND_METRICS=off -v "$PWD:/src" -w /src semgrep/semgrep:1.190.0 semgrep scan --config p/javascript --config p/default --error src/routes/cases.js
```

- Local runs and CI runs can differ if the rulesets change or the local image version differs from the job image. Compare `semgrep --version` output inside the container with the job log when results differ.
- The CLI can also run a single rule file with `--config path/to/rule.yaml`.

## Planted vulnerability on a branch

- The repository has no database connection, so a planted `eval` in an Express handler gives a reliable finding with the JavaScript ruleset.
- Start from an updated `main` branch and create a feature branch.

```bash
git switch main
git pull
git switch -c feature/planted-eval
```

- Open `src/routes/cases.js` and add a route that evaluates a query parameter.

```js
cases.get("/cases/evaluate", (req, res) => {
  const value = eval(req.query.expression);
  res.json({ value });
});
```

- The handler passes `req.query.expression` directly to `eval`, which matches the dynamic `eval` rule.
- Run the scan locally before committing to confirm the finding and the exit code.

```bash
docker run --rm -e SEMGREP_SEND_METRICS=off -v "$PWD:/src" -w /src semgrep/semgrep:1.190.0 semgrep scan --config p/javascript --config p/default --error src/routes/cases.js
echo $?
```

- The command prints a finding for the `eval` line and `echo $?` prints `1`.
- Commit and push the branch, then open a pull request into `main`.

```bash
git add src/routes/cases.js
git commit -m "Add case evaluation route"
git push -u origin feature/planted-eval
```

- The `test` job may also fail its lint step because Biome flags `eval`, which is a separate check from the Semgrep finding.
- The `semgrep` job fails independently and reports the Semgrep rule that matched.

### Reading the failed scan

- Open the pull request Checks tab and select the failed `semgrep` job.
- Expand the `Scan source with Semgrep` step.
- The `semgrep-sarif` artifact upload holds the same finding in SARIF format.
- The finding names the rule identifier, the severity, and a message that describes the risk.
- The location points to the line in `src/routes/cases.js` containing `eval(req.query.expression)`.
- The code excerpt shows the matched expression.
- Semgrep severity comes from the rule author and uses four levels: Critical, High, Medium, and Low.
- Older rules use `ERROR`, `WARNING`, and `INFO`, which correspond to High, Medium, and Low.
- Severity indicates the risk of the issue class, while the finding message explains the specific risk in the matched code.
- The `--error` flag turns any finding, regardless of severity, into exit code 1. The job fails because of that exit code.

### Remediating the finding

- Confirm the data flow from the request parameter to `eval`.
- Replace dynamic evaluation with an operation that treats input as data.
- To read a number from the query string, parse it explicitly.

```diff
-cases.get("/cases/evaluate", (req, res) => {
-  const value = eval(req.query.expression);
-  res.json({ value });
-});
+cases.get("/cases/evaluate", (req, res) => {
+  const value = Number.parseInt(req.query.expression, 10);
+  res.json({ value: Number.isNaN(value) ? null : value });
+});
```

- To accept JSON data, use `JSON.parse` instead of `eval`. `JSON.parse` parses data and does not execute code.
- A route that only accepts a fixed set of operations maps input to allowed functions instead of evaluating a string.
- Run the local scan again after the edit.

```bash
docker run --rm -e SEMGREP_SEND_METRICS=off -v "$PWD:/src" -w /src semgrep/semgrep:1.190.0 semgrep scan --config p/javascript --config p/default --error src/routes/cases.js
```

- With the `eval` removed, the command exits with code 0 and reports no finding.
- Commit and push the fix to the same branch.

```bash
git add src/routes/cases.js
git commit -m "Parse evaluation input without eval"
git push
```

- The new commit starts a new workflow run on the pull request.
- The `semgrep` check passes and the merge block clears once every required check succeeds.
- For a SQL injection finding, the remediation replaces concatenated query text with a parameterized query and passes values in the driver's parameter array.
- Fix the unsafe data flow rather than hiding the line from the scanner.

## Handling false positives

- A finding is a false positive when the matched code cannot receive untrusted input or the input is validated before it reaches the sink.
- Trace the value from the matched line back to its source before deciding.
- If the code is unsafe, fix the code. A suppression leaves the vulnerability in place.
- If the finding is a false positive, prefer a narrow rule adjustment or a scoped inline suppression.
- An inline suppression is a comment containing `nosemgrep: RULE_ID` on the matching line or the line before it.
- The rule identifier in a multi-rule config must include its rule namespace, for example `javascript.browser.security.eval-detected.eval-detected`.
- Add a comment beside the suppression that states why the match is safe so reviewers can verify the decision.

```js
// nosemgrep: javascript.browser.security.eval-detected.eval-detected
const value = eval(CONSTANT_EXPRESSION);
```

- An inline `nosemgrep` comment still creates a finding record, and Semgrep marks that finding as ignored rather than open.
- A bare `// nosemgrep` suppresses every rule that matches the line and hides findings that may be real. Include the specific rule identifier.
- Suppression comments are reviewed in the diff like any other code change.
- To exclude a whole path such as generated code, add a pattern to `.semgrepignore` in the repository root. The file uses gitignore pattern syntax.

## SARIF output

- The `semgrep` job passes `--sarif --sarif-output=semgrep.sarif` to write findings in the SARIF format used by code scanning tools.
- The `Upload Semgrep SARIF artifact` step uploads `semgrep.sarif` as the `semgrep-sarif` workflow artifact with `if: always()`, so a failed scan still leaves a report for triage.
- The artifact is available for download from the workflow run page and needs no extra permission because it belongs to the workflow run.
- Uploading SARIF to GitHub code scanning requires the `security-events: write` permission, which the `semgrep` job does not request.
- SARIF file handling and code scanning upload are covered in the later SARIF lesson.
