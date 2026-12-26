---
title: "Remediating secrets, code flaws, and dependencies"
order: 19
---

# Remediating secrets, code flaws, and dependencies

## Remediation sequence

- A failed security gate names a finding in an artifact. The scanner output gives the rule, the file or image layer, and the line or package version involved.
- Remediation changes the source, configuration, lockfile, or image build so the finding no longer exists. Adding a scanner ignore entry or an inline suppression leaves the defect in place.
- Credentials come first because an exposed value remains usable until the issuing provider revokes it.
- Code flaws come next because a parameterized query or safe parser removes the vulnerability from the application logic.
- Dependency and base image upgrades follow because they change the files used to build the image.
- The final step rebuilds the image from the fixed commit and verifies that every gate passes on the same artifact that is published.
- Fixes live on a branch. The pull request reruns the required checks, and a passing merge starts the release and deploy jobs on `main`.

## Credential removal and rotation

- A credential committed to a branch must be treated as compromised even when the branch is not merged.
- Deleting the line in a later commit does not remove the value from repository history. Clones, forks, pull request diffs, logs, and previously built images can keep the old value.
- Rotation replaces the credential at the provider that issued it. The provider generates a new value and invalidates the old value.
- Revoking or regenerating the exposed credential happens at the provider first. The replacement is then stored outside the repository and injected into the process that needs it.
- The storage location depends on the consumer. A process running in Render reads an environment variable set in the Render service settings. A workflow step reads a GitHub secret through the `secrets` context.
- GitHub Actions secrets are not automatically available inside the application container or a deployed Render service. Each runtime receives its own copy of the variable.
- A Docker build argument is not secret storage. Values passed with `--build-arg` can remain in image history and build metadata, so runtime credentials belong in the environment of the running container.

### Application configuration

- Code that embeds a token in a module keeps the value in source control. Reading the value from `process.env` keeps the source file free of credentials.
- The configuration module below contains a placeholder in the before version. The placeholder stands for the committed value that triggered the secret scan.

```diff
-// src/config.js
-export const config = {
-  port: Number(process.env.PORT ?? 3000),
-  reportApiKey: "<committed-credential>",
-};
+// src/config.js
+const reportApiKey = process.env.REPORT_API_KEY;
+
+if (!reportApiKey) {
+  throw new Error("REPORT_API_KEY is required");
+}
+
+export const config = {
+  port: Number(process.env.PORT ?? 3000),
+  reportApiKey,
+};
```

- The after version reads `REPORT_API_KEY` when the process starts.
- The explicit check fails startup when the variable is missing instead of falling back to a hardcoded value.
- For a local run, export the variable in the shell before starting the server. Bun also loads a local `.env` file automatically, and the repository `.gitignore` excludes `.env` and `.env.*`.
- `.env.example` lists variable names with empty values so other developers know which variables the process expects without storing a usable credential.

- The `read` command with the `-rsp` flags prompts for the value, reads it without echoing it to the terminal, and stores it in the shell variable. The `export` command passes the variable to the server process.

```bash
read -rsp "REPORT_API_KEY: " REPORT_API_KEY
echo
export REPORT_API_KEY
bun run dev
```

- The repository's `.gitignore` allows `.env.example` through the `!.env.example` exception and ignores `*.sqlite` and `*.db` database files.

### Workflow configuration

- A workflow that embeds a webhook URL or token in a `run` command stores the credential in a tracked file.
- GitHub repository secrets are entered under Settings, Secrets and variables, Actions. Environment secrets are entered under Settings, Environments for the named environment.
- The `gh secret set` command stores a secret value after prompting for input. The value does not appear in shell history when it is typed at the prompt.

```bash
gh secret set REPORT_API_KEY
gh secret set RENDER_DEPLOY_HOOK_URL --env production
```

- The first command creates or updates a repository secret named `REPORT_API_KEY`.
- The second command creates or updates a secret on the `production` environment. Only jobs that declare `environment: production` receive that secret.
- `gh secret list` and `gh secret list --env production` print secret names and update times without printing values.

```diff
-      - name: Trigger Render deploy
-        run: curl -fsS -X POST "<hardcoded-deploy-hook-url>" > /dev/null
+      - name: Trigger Render deploy
+        env:
+          RENDER_DEPLOY_HOOK_URL: ${{ secrets.RENDER_DEPLOY_HOOK_URL }}
+        run: curl -fsS -X POST "$RENDER_DEPLOY_HOOK_URL" > /dev/null
```

- The `env` key maps the secret into an environment variable for that step only.
- The shell expands `$RENDER_DEPLOY_HOOK_URL` when the command runs. The workflow file contains only the expression that references the secret.
- GitHub masks exact secret values in step logs. Partial values, encoded values, and output written to files or artifacts are not covered by that masking, so a step must not print or persist the value.
- Rotating a Render deploy hook regenerates the URL under Settings, Deploy Hook for the service. The regenerated URL replaces the secret value with `gh secret set RENDER_DEPLOY_HOOK_URL --env production` or the matching repository secret command.
- Rotating an application API key happens in the provider dashboard or API. The replacement is stored in the Render service environment variables and in the GitHub secret if a workflow step also calls the provider.

### Rewriting the branch history

- The Gitleaks job scans the commit range of the pull request. A new commit that removes the secret does not remove the earlier commit from that range.
- The pull request branch must be rewritten so the commit that added the credential is no longer part of the branch history.
- Collapsing the branch changes into one clean commit on top of `main` is the simplest rewrite when the branch contains only the remediation work.
- `git reset --mixed main` moves the branch pointer and resets the index while leaving working tree changes intact.
- `git push --force-with-lease` replaces the remote branch only when the remote ref still matches the last fetched value. The open pull request updates to the new commits and starts a new workflow run.

```bash
git switch feature/remediation
git reset --mixed main
git add src/config.js
git commit -m "Read report API key from environment"
git push --force-with-lease
```

- The example stages and commits the configuration change first. Remaining fixes stay in the working tree for separate commits.
- The old commits become unreachable from the rewritten branch. Gitleaks no longer sees the credential when it scans the new pull request range.
- Rewriting a branch does not recall the old commits from clones, forks, logs, artifacts, or caches. The credential is still rotated at the provider.
- When a credential already reached `main`, rewriting shared history changes every commit SHA after the rewrite. Every clone and open pull request must be updated or recreated, and rotation remains mandatory regardless of the rewrite.
- Workflow logs and uploaded artifacts from earlier runs can contain the value. Artifacts are deleted from the affected runs, and any credential exposed in them is rotated.

## Parameterized queries for SQL

- SQL injection happens when request input becomes part of the query text. A quote or keyword in the input can change the query structure.
- A parameterized query keeps the SQL statement constant and sends input values separately.
- The database driver binds each placeholder as data. Input sent through a parameter cannot add SQL keywords, terminate a string literal, or add another statement.
- `bun:sqlite` uses `?` placeholders and binds values passed to the statement execution method.
- PostgreSQL drivers such as `pg` use numbered placeholders like `$1` and a parameter array. The placeholder syntax depends on the driver, while the separation between query text and values remains the same.
- Placeholders cover values in `WHERE`, `INSERT`, and `UPDATE` clauses. Table names and column names are identifiers and need a fixed allowlist when they vary.

### Query rewrite

- The before handler builds the query with a template literal and interpolates the route parameter.
- The after handler passes a fixed query string and binds the route parameter through `.get`.

```diff
-import { Database } from "bun:sqlite";
-
-const db = new Database("data/lessons.db");
-
-lessons.get("/lessons/:slug", (req, res) => {
-  const row = db
-    .query(`SELECT * FROM lessons WHERE slug = '${req.params.slug}'`)
-    .get();
-  if (!row) return res.status(404).json({ error: "not found" });
-  res.json(row);
-});
+import { Database } from "bun:sqlite";
+
+const db = new Database("data/lessons.db");
+
+lessons.get("/lessons/:slug", (req, res) => {
+  const row = db
+    .query("SELECT * FROM lessons WHERE slug = ?")
+    .get(req.params.slug);
+  if (!row) return res.status(404).json({ error: "not found" });
+  res.json(row);
+});
```

- A PostgreSQL query with the same structure passes the slug in the parameter array.

```js
const result = await pool.query("SELECT * FROM lessons WHERE slug = $1", [req.params.slug]);
```

- The query string contains no request data, so Semgrep no longer matches concatenated input flowing into the query call.
- An injection string such as `' OR '1'='1` is compared as a literal slug value and does not return another row.
- Start the development server in one terminal and check a valid slug and an injection string from a second terminal.

```bash
bun run dev
```

```bash
curl -fsS http://127.0.0.1:3000/lessons/containers-and-images > /dev/null
curl -s -o /dev/null -w '%{http_code}\n' "http://127.0.0.1:3000/lessons/%27%20OR%20%271%27%3D%271"
```

- The valid slug request exits with code 0.
- The encoded injection string returns HTTP 404 because no lesson has that literal slug.
- The `%27` encoding carries a single quote, `%20` carries a space, and `%3D` carries an equals sign in the URL.

## Safe parsing in place of eval

- `eval` parses a string as JavaScript and executes it in the current process scope.
- When the string comes from a request parameter, the caller controls code executed with the server's permissions and environment variables.
- A number, a JSON document, or a known operation needs a parser for that format rather than a JavaScript evaluator.
- `Number` and `Number.parseFloat` convert text to numeric data without executing it. `JSON.parse` parses JSON data and does not execute code.
- An allowlist object maps a request operation name to a fixed function. Unknown operation names are rejected instead of being evaluated.
- Replacing `eval` also removes the Biome lint error that flags direct use of `eval`.

### Handler rewrite

- The before handler evaluates the `expression` query parameter and returns the result.
- The after handler accepts only unsigned decimal numbers with an optional fractional part, checks the parsed value, and returns HTTP 400 for other input.

```diff
-cases.get("/cases/evaluate", (req, res) => {
-  const value = eval(req.query.expression);
-  res.json({ value });
-});
+cases.get("/cases/evaluate", (req, res) => {
+  const text = String(req.query.expression ?? "");
+  if (!/^\d+(\.\d+)?$/.test(text)) {
+    return res.status(400).json({ error: "invalid number" });
+  }
+  const value = Number(text);
+  if (!Number.isFinite(value)) {
+    return res.status(400).json({ error: "invalid number" });
+  }
+  res.json({ value });
+});
```

- Register the specific `/cases/evaluate` route before the generic `/cases/:slug` route so Express matches it first.
- The regular expression rejects letters, quotes, operators, and whitespace before any conversion happens.
- The `Number.isFinite` check rejects values that overflow to infinity.
- For a JSON endpoint, replace `eval` with `JSON.parse` inside a `try` block and return HTTP 400 on a syntax error.
- For a calculator endpoint, look up the operation in a fixed object such as `{ add: (a, b) => a + b }` and parse both operands as numbers.

Start the development server in one terminal and check a valid number and a rejected expression from a second terminal.

```bash
bun run dev
```

```bash
curl -fsS "http://127.0.0.1:3000/cases/evaluate?expression=42"
curl -s -o /dev/null -w '%{http_code}\n' "http://127.0.0.1:3000/cases/evaluate?expression=1%2B1"
```

- The valid numeric input returns JSON with the parsed number and exits with code 0.
- The encoded `1+1` expression is not an unsigned decimal number and returns HTTP 400.
- An expression such as `process.exit(1)` is rejected by the same regular expression before parsing.

## Base image and dependency upgrades

- Container vulnerabilities come from two places. The base image supplies the runtime and operating system packages, and the application dependency tree supplies JavaScript packages copied into the image.
- Trivy reads both surfaces. A filesystem scan reads `package.json` and `bun.lock` for vulnerable package versions. An image scan reads the built image layers, including Alpine packages and the Bun runtime from the base image.
- Upgrading the base image replaces vulnerable runtime and operating system packages when a newer image contains their fixes.
- Upgrading a dependency changes the version recorded in `package.json` and resolved in `bun.lock`.
- Both `package.json` and `bun.lock` must be committed together. The CI test job runs `bun install --frozen-lockfile`, which fails when the manifest and lockfile disagree.

### Base image update

- The Dockerfile uses `oven/bun:1-alpine` for both build stages. The `1-alpine` tag tracks the newest Bun 1.x Alpine image and changes as upstream rebuilds it.
- Pinning an explicit patched version makes the base image version visible in the diff and reproducible across builds.
- Both stages must use the same tag so the runtime stage gets the upgraded operating system packages and runtime.

```diff
-FROM oven/bun:1-alpine AS deps
+FROM oven/bun:1.4.5-alpine AS deps
 WORKDIR /app
 COPY package.json bun.lock ./
 RUN bun install --frozen-lockfile --production
 
-FROM oven/bun:1-alpine
+FROM oven/bun:1.4.5-alpine
 WORKDIR /app
 COPY --from=deps /app/node_modules ./node_modules
```

- The example uses `1.4.5-alpine` because the test matrix runs Bun 1.4.5. Any patched tag supported by the matrix works when both stages match.
- Pulling the new base image before rebuilding ensures the local cache has the current layers for that tag.

```bash
docker pull oven/bun:1.4.5-alpine
```

- When Trivy reports a vulnerable package in the base image with no fix in the current tag, move to a newer Bun image tag or digest that contains the fixed package.
- A digest pin such as `oven/bun:1.4.5-alpine@sha256:<digest>` fixes the exact image content. Updating the base image then requires updating the digest in the Dockerfile.

### Dependency update

- A branch that declares `lodash` at `4.17.20` has known high-severity advisories, including CVE-2021-23337 and CVE-2026-4800, fixed in `4.18.0` and later releases.
- The dependency entry changes in `package.json`, and `bun install` rewrites `bun.lock` with the resolved version and integrity hash.

```diff
-    "lodash": "4.17.20",
+    "lodash": "4.18.1",
```

```bash
bun install
bun install --frozen-lockfile
bun run audit
```

- `bun install` updates `bun.lock` from the changed manifest.
- `bun install --frozen-lockfile` confirms that the manifest and lockfile agree without changing either file.
- `bun run audit` runs the `audit` script, which invokes `bun audit`, and exits non-zero while known advisories affect the installed dependency tree.
- The lockfile and manifest are staged together so the CI install step uses the upgraded resolution.

### Dependency and image scan

- `--exit-code 1` makes Trivy exit with status 1 when matching vulnerabilities are found.
- `--severity HIGH,CRITICAL` limits the failure threshold to high and critical findings.
- `--scanners vuln` limits the filesystem scan to vulnerability checks.
- The filesystem scan runs against the repository before the image build, so a vulnerable lockfile fails before build time is spent.
- The image scan runs against the rebuilt local image and reads the base image packages and runtime files.

```bash
trivy fs --scanners vuln --severity HIGH,CRITICAL --exit-code 1 .
trivy image --scanners vuln --severity HIGH,CRITICAL --exit-code 1 lesson-server:secure
```

- A clean repository scan exits with status 0 and prints no high or critical findings.
- A clean image scan exits with status 0 for the rebuilt image.
- A finding names the package, installed version, fixed version, and severity. The package version in `package.json` or the base image tag is updated to a version at or above the fixed version, then the scan reruns.
- An advisory with no fixed version yet cannot be cleared by a version bump. The package is replaced or removed, and the exception is handled as a reviewed policy decision rather than a local ignore flag.

## Local verification sequence

- The local checks use the same commands and thresholds as the CI jobs so a finding is caught before pushing.
- The sequence runs after fixes are committed and the branch history is rewritten.
- The lint and test commands match the `test` job.
- The Semgrep command matches the `semgrep` job with `--config p/javascript --config p/default --error`.
- The Gitleaks `dir` scan checks the working tree for uncommitted files. The `git` scan checks commits reachable from the current branch.
- The build produces the image used by the Trivy image scan and the container smoke checks.

```bash
bun run lint
bun test
docker run --rm -e SEMGREP_SEND_METRICS=off -v "$PWD:/src" -w /src semgrep/semgrep:1.190.0 semgrep scan --config p/javascript --config p/default --error src public
docker run --rm -v "$PWD:/repo" ghcr.io/gitleaks/gitleaks:latest dir /repo --redact -v
docker run --rm -v "$PWD:/repo" ghcr.io/gitleaks/gitleaks:latest git /repo --redact -v
docker build -t lesson-server:secure .
trivy fs --scanners vuln --severity HIGH,CRITICAL --exit-code 1 .
trivy image --scanners vuln --severity HIGH,CRITICAL --exit-code 1 lesson-server:secure
```

- Each command must exit with status 0. A non-zero exit stops the sequence and maps to the same failing gate in CI.
- Gitleaks exits with status 1 when any reachable commit or working tree file matches a rule.
- Semgrep exits with status 1 when any finding matches and `--error` is set.
- Trivy exits with status 1 when a vulnerability meets the severity threshold.
- Biome lint exits non-zero for lint errors such as `eval` or unused imports.
- `bun test` exits non-zero when an assertion fails.
- Fix the underlying finding, commit the change, and rerun the failed command before pushing.

## Rebuilding and publishing the secure image

- Source and dependency fixes take effect in production only when a new image is built from the fixed commit.
- The `build` job in the CI workflow builds `lesson-server:ci` from the pull request or branch checkout, starts a container, checks `/health` and a lesson route, verifies that the process runs as user ID 1000, and uploads the image artifact.
- A change that passes source scans still needs the build job to pass, because the image build uses the Dockerfile, lockfile, and runtime files together.
- The `release` job runs only on a push to `main`. It loads the uploaded image artifact, logs in to GHCR, and pushes two tags. One tag is the full commit SHA, and the other is `latest`.
- Branch protection requires the security checks before merge. The merge commit on `main` becomes the SHA tag that Render can pull and that can be audited later.
- A local image push bypasses the build job checks in the workflow. Publishing runs through the release job after the remediated branch merges.

### Local image verification

- The local build uses the same Dockerfile and lockfile as the workflow.
- The container receives the application credentials from the host environment through `-e REPORT_API_KEY`. Docker copies the value from the host shell when no value is assigned on the command line.
- The non-root check runs `id -u` in a fresh container from the image and expects `1000`, which is the `bun` user set by `USER bun` in the Dockerfile.
- The smoke checks match the workflow: `/health` returns a success response and a known lesson route returns a success response.

```bash
docker build -t lesson-server:secure .
docker run -d --name lesson-server -p 127.0.0.1:3000:3000 -e REPORT_API_KEY lesson-server:secure
curl -fsS http://127.0.0.1:3000/health
curl -fsS http://127.0.0.1:3000/lessons/containers-and-images > /dev/null
test "$(docker run --rm lesson-server:secure id -u)" = "1000"
docker rm -f lesson-server
```

- The `REPORT_API_KEY` variable must be set in the local shell before the container starts. Without it, the configuration check throws and the process exits.
- If a scan reports a finding in the image, the fix is made in the Dockerfile or lockfile and the image is rebuilt with the same tag before rerunning Trivy.
- Running the image scan on the final tag after the last rebuild confirms that the scanned image is the image that passed the smoke tests.

### Release and deploy verification

- Push the remediated branch and wait for the pull request checks to complete. The `gitleaks`, `semgrep`, Trivy, test matrix, and build checks must report success.
- After the pull request merges, the push to `main` runs the workflow again and starts the `release` job after `build`.
- The release job pushes `ghcr.io/<owner>/<repository>:<commit-sha>` and `ghcr.io/<owner>/<repository>:latest`.
- Replace `owner/repository` with the GitHub repository identifier before running the pull commands. Public GHCR packages pull without registry login.
- The digest printed for `latest` and the digest printed for the commit SHA tag must match. Both tags refer to the same image built from the merge commit.

```bash
git switch main
git pull
IMAGE="ghcr.io/owner/repository"
TAG="$(git rev-parse HEAD)"
docker pull "$IMAGE:latest"
docker pull "$IMAGE:$TAG"
docker image inspect --format '{{index .RepoDigests 0}}' "$IMAGE:latest"
docker image inspect --format '{{index .RepoDigests 0}}' "$IMAGE:$TAG"
```

- The `deploy` job calls the Render deploy hook after the release job succeeds. If the `production` environment requires reviewers, the job waits for approval before the hook runs.
- Render pulls the `latest` tag and starts a new instance with the service environment variables, including `REPORT_API_KEY`.
- The Render service fails the deploy health check if `/health` does not respond or if the process exits during startup from a missing required variable.
- A successful deploy serves the new container with the fixed configuration, parameterized query, safe parser, upgraded packages, and upgraded base image.

## Pass criteria

- The exposed credential is revoked or regenerated at the issuing provider, and the old value no longer grants access.
- The replacement value is stored only in GitHub secrets for workflow steps and in Render environment variables for the running service. No replacement value appears in tracked files, workflow YAML, image layers, logs, or artifacts.
- `gh secret list` and `gh secret list --env production` show the expected secret names and no secret values.
- The rewritten pull request branch has no commit containing the credential, and both the Gitleaks `dir` and `git` scans exit with status 0.
- The SQL route uses a placeholder query with a bound parameter. Semgrep exits with status 0 and no finding on the query call.
- The evaluate route uses explicit parsing instead of `eval`. Semgrep exits with status 0 and Biome lint reports no `eval` error.
- Valid requests still return their normal responses, while SQL injection input returns HTTP 404 and invalid evaluate input returns HTTP 400.
- `package.json` and `bun.lock` declare a non-vulnerable dependency version, `bun run audit` exits with status 0, and the CI install step succeeds with `--frozen-lockfile`.
- The Dockerfile pins a patched base image in both stages, and `trivy fs` and `trivy image` both exit with status 0 for HIGH and CRITICAL vulnerabilities.
- `bun run lint`, `bun test`, the workflow build smoke test, and the container user check all pass.
- The `release` job uploads the commit SHA tag and `latest` with matching digests, and Render serves the deployed container over a passing `/health` check.
