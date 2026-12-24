import { test, expect } from "bun:test";
import { validateWorkflow } from "../src/workflow-validator.js";

const VALID = `name: ci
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
      - run: bun test
`;

test("accepts a valid workflow", () => {
  const result = validateWorkflow(VALID);
  expect(result).toEqual({ ok: true, errors: [], warnings: [] });
});

test("reports missing trigger and jobs keys", () => {
  const result = validateWorkflow("name: ci\n");
  expect(result.ok).toBe(false);
  expect(result.errors.map((error) => error.message)).toEqual([
    "Missing required trigger key: on.",
    "Missing required jobs mapping.",
  ]);
});

test("reports YAML parse errors with positions", () => {
  const result = validateWorkflow("name: ci\njobs: [broken\n");
  expect(result.ok).toBe(false);
  expect(result.errors[0].line).toBeGreaterThan(0);
  expect(result.errors[0].message).toContain("Flow sequence");
});

test("reports unknown trigger events and filters", () => {
  const result = validateWorkflow(`on:
  pushh:
    branches: [main]
  push:
    branch: [main]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - run: echo ok
`);
  expect(result.ok).toBe(false);
  expect(result.errors.some((error) => error.message === 'Unknown trigger event "pushh".')).toBe(true);
  expect(result.errors.some((error) => error.message === 'Unknown filter "branch" for event "push".')).toBe(true);
});

test("reports unknown job dependencies", () => {
  const result = validateWorkflow(`on: push
permissions:
  contents: read
jobs:
  build:
    needs: tests
    runs-on: ubuntu-latest
    steps:
      - run: echo ok
`);
  expect(result.ok).toBe(false);
  expect(result.errors.some((error) => error.message === 'Job "build" needs unknown job "tests".')).toBe(true);
});

test("reports malformed steps and unpinned actions", () => {
  const result = validateWorkflow(`on: push
permissions:
  contents: read
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout
      - uses: actions/setup-node@v4
        run: bun test
      - name: no command
`);
  expect(result.ok).toBe(false);
  const messages = result.errors.map((error) => error.message);
  expect(messages).toContain('Action reference "actions/checkout" must include @ref.');
  expect(messages.some((message) => message.includes("cannot set both uses and run"))).toBe(true);
  expect(messages.some((message) => message.includes("must set either uses or run"))).toBe(true);
});

test("reports invalid permission scopes", () => {
  const result = validateWorkflow(`on: push
permissions:
  content: read
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - run: echo ok
`);
  expect(result.ok).toBe(false);
  expect(result.errors[0].message).toBe('Unknown permission scope "content".');
});

test("warns when permissions are absent", () => {
  const result = validateWorkflow(`on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - run: echo ok
`);
  expect(result.ok).toBe(true);
  expect(result.warnings.some((warning) => warning.message.startsWith("No top-level permissions block."))).toBe(true);
});
