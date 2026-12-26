import { test, expect, beforeAll, afterAll } from "bun:test";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadLessons } from "../src/lessons.js";
import { createApp } from "../src/server.js";

async function fixture(files) {
  const dir = await mkdtemp(join(tmpdir(), "lessons-"));
  for (const [name, body] of Object.entries(files)) await writeFile(join(dir, name), body);
  return { dir, url: pathToFileURL(`${dir}/`) };
}

test("parses frontmatter and sorts by order", async () => {
  const { dir, url } = await fixture({
    "05-second.md": `---\ntitle: Second\norder: 5\nsummary: Later.\n---\n# Second\n`,
    "00-first.md": `---\ntitle: First\norder: 1\n---\n# First\n`,
  });
  try {
    const lessons = await loadLessons(url);
    expect(lessons.map((l) => l.slug)).toEqual(["first", "second"]);
    expect(lessons[0].title).toBe("First");
    expect(lessons[1].summary).toBe("Later.");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("falls back to filename order and first H1", async () => {
  const { dir, url } = await fixture({ "03-plain.md": "# Plain Title\n\nText.\n" });
  try {
    const [lesson] = await loadLessons(url);
    expect(lesson.order).toBe(3);
    expect(lesson.title).toBe("Plain Title");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("rejects a bad file name", async () => {
  const { dir, url } = await fixture({ "Bad Name.md": "# x\n" });
  try {
    await expect(loadLessons(url)).rejects.toThrow(/bad lesson file name/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("rejects duplicate slugs", async () => {
  const { dir, url } = await fixture({ "01-a.md": "# A\n", "02-a.md": "# A again\n" });
  try {
    await expect(loadLessons(url)).rejects.toThrow(/duplicate lesson slug/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("rejects duplicate order", async () => {
  const { dir, url } = await fixture({ "01-a.md": "# A\n", "01-b.md": "# B\n" });
  try {
    await expect(loadLessons(url)).rejects.toThrow(/duplicate lesson order/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("highlights fenced code and escapes unknown languages", async () => {
  const { dir, url } = await fixture({
    "01-code.md": "# Code\n\n```bash\nif true\nthen\n  echo ok\nfi\n```\n\n```unknown\n<script>alert(1)</script>\n```\n",
  });
  try {
    const [lesson] = await loadLessons(url);
    expect(lesson.html).toContain('class="hljs language-bash"');
    expect(lesson.html).toContain('data-language="bash"');
    expect(lesson.html).toContain("hljs-keyword");
    expect(lesson.html).toContain("&lt;script&gt;");
    expect(lesson.html).not.toContain("<script>");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("skips underscore files and escapes raw HTML", async () => {
  const { dir, url } = await fixture({
    "_draft.md": "# Draft\n",
    "01-a.md": "# A\n\n<script>alert(1)</script>\n\nline<br>break\n",
  });
  try {
    const lessons = await loadLessons(url);
    expect(lessons).toHaveLength(1);
    expect(lessons[0].html).toContain("&lt;script&gt;");
    expect(lessons[0].html).not.toContain("<script>");
    expect(lessons[0].html).toContain("line<br>break");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

let server;
let base;

beforeAll(() => {
  server = createApp().listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});

afterAll(() => server.close());

test("serves the lesson index", async () => {
  const res = await fetch(`${base}/lessons`);
  expect(res.status).toBe(200);
  expect(await res.text()).toContain("From SDLC to DevSecOps");
});

test("serves a lesson by slug", async () => {
  const res = await fetch(`${base}/lessons/course-overview`);
  expect(res.status).toBe(200);
  const html = await res.text();
  expect(html).toContain("Shift left");
  expect(html).toContain("<h2>");
});

test("links to the neighbouring lessons", async () => {
  const first = await (await fetch(`${base}/lessons/course-overview`)).text();
  expect(first).toContain('class="lesson-nav"');
  expect(first).toContain('href="/lessons/git-workflows"');
  expect(first).not.toContain('class="lesson-nav-item previous"');

  const second = await (await fetch(`${base}/lessons/git-workflows`)).text();
  expect(second).toContain('class="lesson-nav-item previous"');
  expect(second).toContain('href="/lessons/course-overview"');
  expect(second).toContain('class="lesson-nav-item next"');
  expect(second).toContain('href="/lessons/containers-and-images"');

  const third = await (await fetch(`${base}/lessons/containers-and-images`)).text();
  expect(third).toContain('class="lesson-nav-item previous"');
  expect(third).toContain('class="lesson-nav-item next"');
  expect(third).toContain('href="/lessons/cicd-concepts"');

  const fourth = await (await fetch(`${base}/lessons/cicd-concepts`)).text();
  expect(fourth).toContain('class="lesson-nav-item previous"');
  expect(fourth).toContain('class="lesson-nav-item next"');
  expect(fourth).toContain('href="/lessons/registry-and-first-push"');

  const fifth = await (await fetch(`${base}/lessons/registry-and-first-push`)).text();
  expect(fifth).toContain('class="lesson-nav-item previous"');
  expect(fifth).toContain('href="/lessons/cicd-concepts"');
  expect(fifth).toContain('class="lesson-nav-item next"');
  expect(fifth).toContain('href="/lessons/day-one-homework"');

  const sixth = await (await fetch(`${base}/lessons/day-one-homework`)).text();
  expect(sixth).toContain('class="lesson-nav-item previous"');
  expect(sixth).toContain('href="/lessons/registry-and-first-push"');
  expect(sixth).toContain('class="lesson-nav-item next"');
  expect(sixth).toContain('href="/lessons/workflow-syntax-and-triggers"');

  const seventh = await (await fetch(`${base}/lessons/workflow-syntax-and-triggers`)).text();
  expect(seventh).toContain('class="lesson-nav-item previous"');
  expect(seventh).toContain('href="/lessons/day-one-homework"');
  expect(seventh).toContain('class="lesson-nav-item next"');
  expect(seventh).toContain('href="/lessons/first-ci-workflow"');

  const eighth = await (await fetch(`${base}/lessons/first-ci-workflow`)).text();
  expect(eighth).toContain('class="lesson-nav-item previous"');
  expect(eighth).toContain('href="/lessons/workflow-syntax-and-triggers"');
  expect(eighth).toContain('class="lesson-nav-item next"');
  expect(eighth).toContain('href="/lessons/caching-and-matrix-builds"');

  const ninth = await (await fetch(`${base}/lessons/caching-and-matrix-builds`)).text();
  expect(ninth).toContain('class="lesson-nav-item previous"');
  expect(ninth).toContain('href="/lessons/first-ci-workflow"');
  expect(ninth).toContain('class="lesson-nav-item next"');
  expect(ninth).toContain('href="/lessons/uploading-build-artifacts"');

  const last = await (await fetch(`${base}/lessons/uploading-build-artifacts`)).text();
  expect(last).toContain('class="lesson-nav-item previous"');
  expect(last).toContain('href="/lessons/caching-and-matrix-builds"');
  expect(last).toContain('class="lesson-nav-item next"');
  expect(last).toContain('href="/lessons/token-auth-and-automated-docker-builds"');

  const tenth = await (await fetch(`${base}/lessons/token-auth-and-automated-docker-builds`)).text();
  expect(tenth).toContain('class="lesson-nav-item previous"');
  expect(tenth).toContain('href="/lessons/uploading-build-artifacts"');
  expect(tenth).toContain('class="lesson-nav-item next"');
  expect(tenth).toContain('href="/lessons/secrets-and-environments"');

  const eleventh = await (await fetch(`${base}/lessons/secrets-and-environments`)).text();
  expect(eleventh).toContain('class="lesson-nav-item previous"');
  expect(eleventh).toContain('href="/lessons/token-auth-and-automated-docker-builds"');
  expect(eleventh).toContain('class="lesson-nav-item next"');
  expect(eleventh).toContain('href="/lessons/required-checks-and-debugging"');

  const twelfth = await (await fetch(`${base}/lessons/required-checks-and-debugging`)).text();
  expect(twelfth).toContain('class="lesson-nav-item previous"');
  expect(twelfth).toContain('href="/lessons/secrets-and-environments"');
  expect(twelfth).toContain('class="lesson-nav-item next"');
  expect(twelfth).toContain('href="/lessons/day-two-homework"');
  expect(twelfth).toContain("Required status checks");

  const thirteenth = await (await fetch(`${base}/lessons/day-two-homework`)).text();
  expect(thirteenth).toContain('class="lesson-nav-item previous"');
  expect(thirteenth).toContain('href="/lessons/required-checks-and-debugging"');
  expect(thirteenth).toContain('class="lesson-nav-item next"');
  expect(thirteenth).toContain('href="/lessons/shift-left-security"');

  const fourteenth = await (await fetch(`${base}/lessons/shift-left-security`)).text();
  expect(fourteenth).toContain('class="lesson-nav-item previous"');
  expect(fourteenth).toContain('href="/lessons/day-two-homework"');
  expect(fourteenth).toContain('class="lesson-nav-item next"');
  expect(fourteenth).toContain('href="/lessons/secret-scanning-with-gitleaks"');

  const fifteenth = await (await fetch(`${base}/lessons/secret-scanning-with-gitleaks`)).text();
  expect(fifteenth).toContain('class="lesson-nav-item previous"');
  expect(fifteenth).toContain('href="/lessons/shift-left-security"');
  expect(fifteenth).toContain('class="lesson-nav-item next"');
  expect(fifteenth).toContain('href="/lessons/static-analysis-with-semgrep"');
  expect(fifteenth).toContain('href="/cases/gitleaks-workflow"');

  const sixteenth = await (await fetch(`${base}/lessons/static-analysis-with-semgrep`)).text();
  expect(sixteenth).toContain('class="lesson-nav-item previous"');
  expect(sixteenth).toContain('href="/lessons/secret-scanning-with-gitleaks"');
  expect(sixteenth).toContain('class="lesson-nav-item next"');
  expect(sixteenth).toContain('href="/lessons/supply-chain-and-container-scanning"');
  expect(sixteenth).toContain('href="/cases/semgrep-workflow"');
  expect(sixteenth).toContain("semgrep scan --config p/javascript --config p/default --error");
});

test("serves case studies and links them from lesson 2", async () => {
  const lesson = await (await fetch(`${base}/lessons/containers-and-images`)).text();
  expect(lesson).toContain('href="/cases/base-image"');
  expect(lesson).toContain('href="/cases/runtime-hardening"');
  expect(lesson).toContain('href="/cases/dockerfile-walkthrough"');

  const walkthrough = await fetch(`${base}/cases/dockerfile-walkthrough`);
  expect(walkthrough.status).toBe(200);
  expect(await walkthrough.text()).toContain("Runtime stage");

  const page = await fetch(`${base}/cases/base-image`);
  expect(page.status).toBe(200);
  const html = await page.text();
  expect(html).toContain("Base image size: Debian and Alpine");
  expect(html).toContain("116,777,687");

  const raw = await fetch(`${base}/cases/base-image/raw`);
  expect(raw.status).toBe(200);
  expect(raw.headers.get("content-type")).toContain("text/markdown");
  expect((await raw.text()).startsWith("---\n")).toBe(true);

  expect((await fetch(`${base}/cases/nope`)).status).toBe(404);
});

test("serves the CI workflow walkthrough case", async () => {
  const res = await fetch(`${base}/cases/ci-workflow-walkthrough`);
  expect(res.status).toBe(200);
  const html = await res.text();
  const text = html.replace(/<[^>]+>/g, "");
  expect(text).toContain("Restore Bun install cache");
  expect(text).toContain("test (1.4.0)");
  expect(text).toContain("Run linter");
  expect(text).toContain("Upload test report");
  expect(text).toContain("Download test reports");
  expect(html).toContain("<h2>release job</h2>");
  expect(html).toContain("repository Releases page");
  expect(html).toContain("GH_REPO");
  expect(html).toContain('class="back" href="/lessons/cicd-concepts"');

  const docker = await (await fetch(`${base}/cases/dockerfile-walkthrough`)).text();
  expect(docker).toContain('class="back" href="/lessons/containers-and-images"');
});

test("serves cache and matrix example pages linked from lesson 8", async () => {
  const lesson = await (await fetch(`${base}/lessons/caching-and-matrix-builds`)).text();
  expect(lesson).toContain('href="/cases/bun-install-cache"');
  expect(lesson).toContain('href="/cases/matrix-builds"');
  expect(lesson).toContain('href="/cases/security-scan-matrix"');

  const cacheRes = await fetch(`${base}/cases/bun-install-cache`);
  expect(cacheRes.status).toBe(200);
  const cacheHtml = await cacheRes.text();
  const cacheText = cacheHtml.replace(/<[^>]+>/g, "");
  expect(cacheText).toContain("actions/cache@v6");
  expect(cacheText).toContain("~/.bun/install/cache");
  expect(cacheHtml).toContain('class="back" href="/lessons/caching-and-matrix-builds"');

  const matrixRes = await fetch(`${base}/cases/matrix-builds`);
  expect(matrixRes.status).toBe(200);
  const matrixHtml = await matrixRes.text();
  const matrixText = matrixHtml.replace(/<[^>]+>/g, "");
  expect(matrixText).toContain("test (1.4.0)");
  expect(matrixText).toContain("fail-fast: false");
  expect(matrixHtml).toContain('class="back" href="/lessons/caching-and-matrix-builds"');

  const securityRes = await fetch(`${base}/cases/security-scan-matrix`);
  expect(securityRes.status).toBe(200);
  const securityHtml = await securityRes.text();
  const securityText = securityHtml.replace(/<[^>]+>/g, "");
  expect(securityText).toContain("trivy-db-");
  expect(securityText).toContain("dependency-scan");
  expect(securityHtml).toContain('class="back" href="/lessons/caching-and-matrix-builds"');

  const workflow = await Bun.file(".github/workflows/ci.yml").text();
  expect(workflow).toContain("  security:");
  expect(workflow).toContain("check: dependency-scan");
  const raw = await (await fetch(`${base}/cases/security-scan-matrix/raw`)).text();
  const excerpts = [...raw.matchAll(/```yaml\n([\s\S]*?)```/g)].map((match) =>
    match[1].trimEnd(),
  );
  expect(excerpts.length).toBeGreaterThan(0);
  for (const excerpt of excerpts) {
    expect(workflow).toContain(excerpt);
  }
});

test("serves the build artifacts case linked from lesson 9", async () => {
  const lesson = await (await fetch(`${base}/lessons/uploading-build-artifacts`)).text();
  expect(lesson).toContain('href="/cases/build-artifacts"');

  const res = await fetch(`${base}/cases/build-artifacts`);
  expect(res.status).toBe(200);
  const html = await res.text();
  const text = html.replace(/<[^>]+>/g, "");
  expect(text).toContain("test-report-");
  expect(text).toContain("matrix.bun");
  expect(text).toContain("merge-multiple: true");
  expect(text).toContain("lesson-server-image");
  expect(html).toContain('class="back" href="/lessons/uploading-build-artifacts"');
});

test("serves the token login and image push case linked from lesson 10", async () => {
  const lesson = await (await fetch(`${base}/lessons/token-auth-and-automated-docker-builds`)).text();
  expect(lesson).toContain('href="/cases/token-login-and-push"');

  const res = await fetch(`${base}/cases/token-login-and-push`);
  expect(res.status).toBe(200);
  const html = await res.text();
  const text = html.replace(/<[^>]+>/g, "");
  expect(text).toContain("packages: write");
  expect(text).toContain("docker login");
  expect(text).toContain("docker push");
  expect(html).toContain('class="back" href="/lessons/token-auth-and-automated-docker-builds"');
});

test("serves the Gitleaks workflow case linked from lesson 15", async () => {
  const res = await fetch(`${base}/cases/gitleaks-workflow`);
  expect(res.status).toBe(200);
  const html = await res.text();
  const text = html.replace(/<[^>]+>/g, "");
  expect(text).toContain("gitleaks/gitleaks-action@v3");
  expect(text).toContain("fetch_depth: 0");
  expect(text).toContain("pull-requests: write");
  expect(html).toContain('class="back" href="/lessons/secret-scanning-with-gitleaks"');

  const raw = await (await fetch(`${base}/cases/gitleaks-workflow/raw`)).text();
  const excerpts = [...raw.matchAll(/```yaml\n([\s\S]*?)```/g)].map((match) =>
    match[1].trimEnd(),
  );
  expect(excerpts.length).toBeGreaterThan(0);
  const workflow = await Bun.file(".github/workflows/ci.yml").text();
  for (const excerpt of excerpts) {
    expect(workflow).toContain(excerpt);
  }
});

test("serves the Semgrep workflow case linked from lesson 16", async () => {
  const res = await fetch(`${base}/cases/semgrep-workflow`);
  expect(res.status).toBe(200);
  const html = await res.text();
  const text = html.replace(/<[^>]+>/g, "");
  expect(text).toContain("semgrep/semgrep:1.190.0");
  expect(text).toContain("SEMGREP_SEND_METRICS");
  expect(text).toContain("semgrep-sarif");
  expect(text).toContain("Pull request comment job");
  expect(html).toContain('class="back" href="/lessons/static-analysis-with-semgrep"');

  const raw = await (await fetch(`${base}/cases/semgrep-workflow/raw`)).text();
  const excerpts = [...raw.matchAll(/```yaml\n([\s\S]*?)```/g)].map((match) =>
    match[1].trimEnd(),
  );
  expect(excerpts.length).toBeGreaterThan(0);
  const workflow = await Bun.file(".github/workflows/ci.yml").text();
  for (const excerpt of excerpts) {
    expect(workflow).toContain(excerpt);
  }
  expect(workflow).toContain("semgrep-comment:");
  expect(workflow).toContain("Comment Semgrep findings on pull request");
});

test("serves the Trivy workflow case linked from lesson 17", async () => {
  const lesson = await (await fetch(`${base}/lessons/supply-chain-and-container-scanning`)).text();
  expect(lesson).toContain('href="/cases/trivy-workflow"');

  const res = await fetch(`${base}/cases/trivy-workflow`);
  expect(res.status).toBe(200);
  const html = await res.text();
  expect(html).toContain('class="back" href="/lessons/supply-chain-and-container-scanning"');

  const workflow = await Bun.file(".github/workflows/ci.yml").text();
  expect(workflow).toContain("check: dependency-scan");
  expect(workflow).toContain("Scan image with Trivy");
  expect(workflow).toContain("trivy-fs-sarif");
  expect(workflow).toContain("trivy-image-sarif");
  expect(workflow).toContain("trivy-comment:");
  expect(workflow).toContain("Comment Trivy findings on pull request");
  expect(workflow).toContain("Restore Trivy vulnerability database cache");

  const raw = await (await fetch(`${base}/cases/trivy-workflow/raw`)).text();
  const excerpts = [...raw.matchAll(/```yaml\n([\s\S]*?)```/g)].map((match) =>
    match[1].trimEnd(),
  );
  expect(excerpts.length).toBeGreaterThan(0);
  for (const excerpt of excerpts) {
    expect(workflow).toContain(excerpt);
  }
});

test("serves the SARIF alerts case linked from lesson 18", async () => {
  const lesson = await (await fetch(`${base}/lessons/sarif-and-code-scanning`)).text();
  expect(lesson).toContain('href="/cases/sarif-alerts"');

  const res = await fetch(`${base}/cases/sarif-alerts`);
  expect(res.status).toBe(200);
  const html = await res.text();
  expect(html).toContain('class="back" href="/lessons/sarif-and-code-scanning"');
  const text = html.replace(/<[^>]+>/g, "");
  expect(text).toContain("github/codeql-action/upload-sarif");

  const workflow = await Bun.file(".github/workflows/ci.yml").text();
  expect(workflow).toContain("security-events: write");
  expect(workflow).toContain("category: semgrep");
  expect(workflow).toContain("category: trivy-dependencies");
  expect(workflow).toContain("category: trivy-image");

  const raw = await (await fetch(`${base}/cases/sarif-alerts/raw`)).text();
  const excerpts = [...raw.matchAll(/```yaml\n([\s\S]*?)```/g)].map((match) =>
    match[1].trimEnd(),
  );
  expect(excerpts.length).toBeGreaterThan(0);
  for (const excerpt of excerpts) {
    expect(workflow).toContain(excerpt);
  }
});

test("serves the GitHub Actions workflow validator and API", async () => {
  const lesson = await (await fetch(`${base}/lessons/workflow-syntax-and-triggers`)).text();
  expect(lesson).toContain('href="/validators/github-actions"');

  const page = await fetch(`${base}/validators/github-actions`);
  expect(page.status).toBe(200);
  const html = await page.text();
  expect(html).toContain('id="workflow-yaml"');
  expect(html).toContain('id="workflow-validator"');
  expect(html).toContain('class="back" href="/lessons/workflow-syntax-and-triggers"');

  const valid = await fetch(`${base}/validators/github-actions/validate`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      yaml: "on: push\npermissions:\n  contents: read\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - run: bun test\n",
    }),
  });
  expect(valid.status).toBe(200);
  expect(await valid.json()).toEqual({ ok: true, errors: [], warnings: [] });

  const invalid = await fetch(`${base}/validators/github-actions/validate`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ yaml: "on: push\njobs:\n  test:\n    steps:\n      - uses: actions/checkout\n" }),
  });
  expect(invalid.status).toBe(200);
  const result = await invalid.json();
  expect(result.ok).toBe(false);
  expect(result.errors.map((error) => error.message)).toContain("Job \"test\" is missing runs-on.");
  expect(result.errors.map((error) => error.message)).toContain('Action reference "actions/checkout" must include @ref.');
});

test("returns 404 for an unknown slug", async () => {
  const res = await fetch(`${base}/lessons/nope`);
  expect(res.status).toBe(404);
  expect(await res.text()).toContain("Not found");
});

test("serves raw markdown for a lesson", async () => {
  const res = await fetch(`${base}/lessons/course-overview/raw`);
  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toContain("text/markdown");
  const text = await res.text();
  expect(text.startsWith("---\n")).toBe(true);
  expect(text).toContain("# From SDLC to DevSecOps");
  expect(text).not.toContain("<h1>");
});

test("returns 404 for raw markdown of an unknown slug", async () => {
  const res = await fetch(`${base}/lessons/nope/raw`);
  expect(res.status).toBe(404);
});

test("serves the lucide bundle", async () => {
  const res = await fetch(`${base}/vendor/lucide.js`);
  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toContain("javascript");
});

test("serves the motion bundle", async () => {
  const res = await fetch(`${base}/vendor/motion.js`);
  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toContain("javascript");
  expect((await res.text()).length).toBeGreaterThan(100000);
});

test("reports health", async () => {
  const res = await fetch(`${base}/health`);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true });
});
