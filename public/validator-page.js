const form = document.getElementById("workflow-validator");
const textarea = document.getElementById("workflow-yaml");
const runButton = document.getElementById("validator-run");
const exampleButton = document.getElementById("validator-example");
const fileInput = document.getElementById("validator-file");
const result = document.getElementById("validator-result");

window.lucide?.createIcons();

const SAMPLE = `name: ci

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

permissions:
  contents: read

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - uses: oven-sh/setup-bun@v2
        with:
          bun-version: 1.4.5
      - run: bun install --frozen-lockfile
      - run: bun test
`;

function addGroup(title, issues, className) {
  if (!issues.length) return;
  const group = document.createElement("div");
  group.className = `validator-group ${className}`;
  const heading = document.createElement("p");
  heading.className = "validator-group-title";
  heading.textContent = `${title} (${issues.length})`;
  const list = document.createElement("ul");
  for (const issue of issues) {
    const item = document.createElement("li");
    item.textContent = `Line ${issue.line}, column ${issue.column}: ${issue.message}`;
    list.append(item);
  }
  group.append(heading, list);
  result.append(group);
}

function render(data) {
  result.replaceChildren();
  const status = document.createElement("p");
  status.className = `validator-status ${data.ok ? "valid" : "invalid"}`;
  if (data.ok) {
    const warningText = data.warnings.length ? ` ${data.warnings.length} warning${data.warnings.length === 1 ? "" : "s"}.` : "";
    status.textContent = `Valid workflow. No errors.${warningText}`;
  } else {
    status.textContent = `${data.errors.length} error${data.errors.length === 1 ? "" : "s"} found. Fix the errors and validate again.`;
  }
  result.append(status);
  addGroup("Errors", data.errors, "validator-errors");
  addGroup("Warnings", data.warnings, "validator-warnings");
}

async function validate() {
  runButton.disabled = true;
  runButton.textContent = "Validating...";
  try {
    const response = await fetch("/validators/github-actions/validate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ yaml: textarea.value }),
    });
    if (!response.ok) throw new Error(`Validation request failed with status ${response.status}.`);
    render(await response.json());
  } catch (error) {
    result.replaceChildren();
    const status = document.createElement("p");
    status.className = "validator-status invalid";
    status.textContent = error instanceof Error ? error.message : "Validation request failed.";
    result.append(status);
  } finally {
    runButton.disabled = false;
    runButton.textContent = "Validate workflow";
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  validate();
});

exampleButton.addEventListener("click", () => {
  textarea.value = SAMPLE;
  validate();
});

fileInput.addEventListener("change", async () => {
  const file = fileInput.files?.[0];
  if (!file) return;
  if (file.size > 120000) {
    result.replaceChildren();
    const status = document.createElement("p");
    status.className = "validator-status invalid";
    status.textContent = "File is larger than 120 KB. Validate a single workflow file instead.";
    result.append(status);
    fileInput.value = "";
    return;
  }
  textarea.value = await file.text();
  fileInput.value = "";
  validate();
});

textarea.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
    event.preventDefault();
    form.requestSubmit();
  }
});
