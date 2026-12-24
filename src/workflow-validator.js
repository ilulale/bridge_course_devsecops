import { LineCounter, isMap, isScalar, isSeq, parseDocument } from "yaml";

const EVENTS = new Set([
  "branch_protection_rule",
  "check_run",
  "check_suite",
  "create",
  "delete",
  "deployment",
  "deployment_status",
  "discussion",
  "discussion_comment",
  "fork",
  "gollum",
  "issue_comment",
  "issues",
  "label",
  "merge_group",
  "milestone",
  "page_build",
  "project",
  "project_card",
  "project_column",
  "public",
  "pull_request",
  "pull_request_comment",
  "pull_request_review",
  "pull_request_review_comment",
  "pull_request_target",
  "push",
  "registry_package",
  "release",
  "repository_dispatch",
  "schedule",
  "status",
  "watch",
  "workflow_call",
  "workflow_dispatch",
  "workflow_run",
]);

const TOP_KEYS = new Set(["name", "run-name", "on", "permissions", "env", "defaults", "concurrency", "jobs"]);
const JOB_KEYS = new Set([
  "name",
  "permissions",
  "needs",
  "if",
  "runs-on",
  "environment",
  "concurrency",
  "outputs",
  "env",
  "defaults",
  "steps",
  "timeout-minutes",
  "continue-on-error",
  "container",
  "services",
  "strategy",
  "uses",
  "with",
  "secrets",
]);
const STEP_KEYS = new Set([
  "id",
  "if",
  "name",
  "uses",
  "run",
  "shell",
  "with",
  "env",
  "continue-on-error",
  "timeout-minutes",
  "working-directory",
]);
const FILTER_KEYS = new Set([
  "branches",
  "branches-ignore",
  "tags",
  "tags-ignore",
  "paths",
  "paths-ignore",
  "types",
  "workflows",
  "inputs",
  "cron",
  "secrets",
  "outputs",
]);
const PERMISSION_SCOPES = new Set([
  "actions",
  "artifact-metadata",
  "attestations",
  "checks",
  "contents",
  "deployments",
  "discussions",
  "id-token",
  "issues",
  "models",
  "packages",
  "pages",
  "pull-requests",
  "repository-projects",
  "security-events",
  "statuses",
]);
const INPUT_TYPES = new Set(["string", "boolean", "choice", "environment", "number"]);
const INPUT_KEYS = new Set(["description", "required", "default", "type", "options"]);

function cleanMessage(message) {
  return String(message)
    .split("\n")[0]
    .replace(/ at line \d+, column \d+:$/, "");
}

function keyName(pair) {
  if (!isScalar(pair.key)) return null;
  return typeof pair.key.value === "string" ? pair.key.value : String(pair.key.value);
}

function pairFor(map, key) {
  return map.items.find((pair) => keyName(pair) === key);
}

function scalarValue(node) {
  return isScalar(node) ? node.value : undefined;
}

export function validateWorkflow(source) {
  const text = typeof source === "string" ? source : "";
  const errors = [];
  const warnings = [];
  const result = () => ({
    ok: errors.length === 0,
    errors: errors.sort((a, b) => a.line - b.line || a.column - b.column),
    warnings: warnings.sort((a, b) => a.line - b.line || a.column - b.column),
  });

  if (!text.trim()) {
    errors.push({ line: 1, column: 1, message: "Workflow YAML is empty." });
    return result();
  }

  const lineCounter = new LineCounter();
  const doc = parseDocument(text, { lineCounter, prettyErrors: false, uniqueKeys: true });

  const position = (node) => {
    const offset = node?.range?.[0];
    if (typeof offset !== "number") return { line: 1, column: 1 };
    const pos = lineCounter.linePos(offset);
    return { line: pos.line, column: pos.col };
  };
  const addError = (node, message) => errors.push({ ...position(node), message });
  const addWarning = (node, message) => warnings.push({ ...position(node), message });

  for (const error of doc.errors) {
    const pos = error.linePos?.[0] ?? { line: 1, col: 1 };
    errors.push({ line: pos.line, column: pos.col, message: cleanMessage(error.message) });
  }
  if (doc.errors.length > 0) return result();

  const root = doc.contents;
  if (!isMap(root)) {
    addError(root, "Workflow root must be a mapping of top-level keys.");
    return result();
  }

  const rootMap = root;
  for (const pair of rootMap.items) {
    const key = keyName(pair);
    if (key === null) {
      addError(pair.key, "Top-level workflow keys must be strings.");
      continue;
    }
    if (!TOP_KEYS.has(key)) addWarning(pair.key, `Unknown top-level key "${key}".`);
  }

  const namePair = pairFor(rootMap, "name");
  if (namePair && (!isScalar(namePair.value) || typeof namePair.value.value !== "string")) {
    addError(namePair.value, "Workflow name must be a string.");
  }

  const runNamePair = pairFor(rootMap, "run-name");
  if (runNamePair && !isScalar(runNamePair.value)) {
    addError(runNamePair.value, "run-name must be a string.");
  }

  const envPair = pairFor(rootMap, "env");
  if (envPair && !isMap(envPair.value)) {
    addError(envPair.value, "Workflow env must be a mapping of variable names to values.");
  }

  const defaultsPair = pairFor(rootMap, "defaults");
  if (defaultsPair && !isMap(defaultsPair.value)) {
    addError(defaultsPair.value, "Workflow defaults must be a mapping.");
  }

  const concurrencyPair = pairFor(rootMap, "concurrency");
  if (concurrencyPair && !isMap(concurrencyPair.value) && !isScalar(concurrencyPair.value)) {
    addError(concurrencyPair.value, "Workflow concurrency must be a string or a mapping.");
  }

  const permissionsPair = pairFor(rootMap, "permissions");
  if (permissionsPair) {
    validatePermissions(permissionsPair.value, "permissions", addError);
  } else {
    addWarning(root, "No top-level permissions block. Set contents: read and grant write scopes per job.");
  }

  const onPair = pairFor(rootMap, "on");
  if (!onPair) {
    addError(root, "Missing required trigger key: on.");
  } else {
    validateTriggers(onPair.value, addError);
  }

  const jobsPair = pairFor(rootMap, "jobs");
  if (!jobsPair) {
    addError(root, "Missing required jobs mapping.");
  } else {
    validateJobs(jobsPair.value, addError, addWarning);
  }

  return result();
}

function validatePermissions(node, path, addError) {
  if (isScalar(node)) {
    const value = node.value;
    if (value === null) return;
    if (value !== "read-all" && value !== "write-all") {
      addError(node, `${path} must be "read-all", "write-all", or a mapping of scopes.`);
    }
    return;
  }
  if (isMap(node)) {
    for (const pair of node.items) {
      const scope = keyName(pair);
      if (!scope) {
        addError(pair.key, `Permission scope under ${path} must be a string.`);
        continue;
      }
      if (!PERMISSION_SCOPES.has(scope)) {
        addError(pair.key, `Unknown permission scope "${scope}".`);
        continue;
      }
      const value = scalarValue(pair.value);
      if (!["read", "write", "none"].includes(value)) {
        addError(pair.value, `Permission "${scope}" must be read, write, or none.`);
      }
    }
    return;
  }
  if (node === null) return;
  addError(node, `${path} must be a permission string or mapping.`);
}

function validateTriggers(node, addError) {
  if (isScalar(node)) {
    if (typeof node.value !== "string") {
      addError(node, "Trigger event must be an event name string.");
      return;
    }
    if (!EVENTS.has(node.value)) addError(node, `Unknown trigger event "${node.value}".`);
    return;
  }
  if (isSeq(node)) {
    if (node.items.length === 0) {
      addError(node, "Trigger list must contain at least one event.");
      return;
    }
    for (const item of node.items) {
      const value = scalarValue(item);
      if (typeof value !== "string") {
        addError(item, "Each trigger list item must be an event name string.");
      } else if (!EVENTS.has(value)) {
        addError(item, `Unknown trigger event "${value}".`);
      }
    }
    return;
  }
  if (!isMap(node)) {
    addError(node, "Trigger configuration under on must be an event name, list, or mapping.");
    return;
  }
  if (node.items.length === 0) {
    addError(node, "Trigger mapping under on must contain at least one event.");
    return;
  }

  for (const pair of node.items) {
    const event = keyName(pair);
    if (!event) {
      addError(pair.key, "Trigger event names must be strings.");
      continue;
    }
    if (!EVENTS.has(event)) {
      addError(pair.key, `Unknown trigger event "${event}".`);
      continue;
    }
    validateEventConfig(event, pair.value, addError);
  }
}

function validateEventConfig(event, node, addError) {
  if (node === null || (isScalar(node) && node.value === null)) return;

  if (event === "schedule") {
    if (!isSeq(node)) {
      addError(node, "schedule must be a list of cron entries.");
      return;
    }
    if (node.items.length === 0) {
      addError(node, "schedule must contain at least one cron entry.");
      return;
    }
    for (const item of node.items) {
      if (!isMap(item)) {
        addError(item, "Each schedule entry must be a mapping with a cron key.");
        continue;
      }
      const cronPair = pairFor(item, "cron");
      if (!cronPair) {
        addError(item, "Schedule entry is missing the cron field.");
        continue;
      }
      const cron = scalarValue(cronPair.value);
      if (typeof cron !== "string" || cron.trim().split(/\s+/).length !== 5) {
        addError(cronPair.value, "Cron expression must contain five fields.");
      }
      for (const pair of item.items) {
        const key = keyName(pair);
        if (key && key !== "cron") addWarning(pair.key, `Unknown schedule key "${key}".`);
      }
    }
    return;
  }

  if (!isMap(node)) {
    addError(node, `Event "${event}" configuration must be a mapping or empty.`);
    return;
  }

  for (const pair of node.items) {
    const key = keyName(pair);
    if (!key) {
      addError(pair.key, `Event "${event}" filter keys must be strings.`);
      continue;
    }
    if (!FILTER_KEYS.has(key)) {
      addError(pair.key, `Unknown filter "${key}" for event "${event}".`);
      continue;
    }
    if (key === "inputs" && event === "workflow_dispatch") {
      validateDispatchInputs(pair.value, addError, addWarning);
      continue;
    }
    if (key === "inputs" || key === "outputs" || key === "secrets") {
      if (!isMap(pair.value)) {
        addError(pair.value, `Event "${event}" ${key} must be a mapping.`);
      }
      continue;
    }
    if (key === "cron") {
      const cron = scalarValue(pair.value);
      if (typeof cron !== "string" || cron.trim().split(/\s+/).length !== 5) {
        addError(pair.value, "Cron expression must contain five fields.");
      }
      continue;
    }
    validateStringList(pair.value, `on.${event}.${key}`, addError);
  }
}

function validateStringList(node, path, addError) {
  if (!isSeq(node)) {
    addError(node, `${path} must be a list of strings.`);
    return;
  }
  for (const item of node.items) {
    if (typeof scalarValue(item) !== "string") addError(item, `${path} items must be strings.`);
  }
}

function validateDispatchInputs(node, addError, addWarning) {
  if (!isMap(node)) {
    addError(node, "workflow_dispatch.inputs must be a mapping of input names.");
    return;
  }
  for (const pair of node.items) {
    const inputName = keyName(pair);
    if (!inputName) {
      addError(pair.key, "workflow_dispatch input names must be strings.");
      continue;
    }
    if (!isMap(pair.value)) {
      addError(pair.value, `Input "${inputName}" must be a mapping.`);
      continue;
    }
    let type = "string";
    const typePair = pairFor(pair.value, "type");
    if (typePair) {
      type = scalarValue(typePair.value);
      if (!INPUT_TYPES.has(type)) {
        addError(typePair.value, `Input "${inputName}" type must be string, boolean, choice, environment, or number.`);
      }
    }
    for (const item of pair.value.items) {
      const key = keyName(item);
      if (!key || !INPUT_KEYS.has(key)) {
        if (key) addWarning(item.key, `Unknown input key "${key}" for "${inputName}".`);
        continue;
      }
    }
    const optionsPair = pairFor(pair.value, "options");
    if (optionsPair) {
      if (!isSeq(optionsPair.value) || optionsPair.value.items.length === 0) {
        addError(optionsPair.value, `Input "${inputName}" options must be a non-empty list.`);
      }
    } else if (type === "choice") {
      addError(pair.value, `Input "${inputName}" type choice requires options.`);
    }
  }
}

function validateJobs(node, addError, addWarning) {
  if (!isMap(node)) {
    addError(node, "jobs must be a mapping of job identifiers.");
    return;
  }
  if (node.items.length === 0) {
    addError(node, "jobs must contain at least one job.");
    return;
  }

  const jobs = [];
  const names = new Set();

  for (const pair of node.items) {
    const jobName = keyName(pair);
    if (!jobName) {
      addError(pair.key, "Job identifiers must be strings.");
      continue;
    }
    if (!/^[A-Za-z_][A-Za-z0-9_-]*$/.test(jobName)) {
      addError(pair.key, `Job identifier "${jobName}" must start with a letter or _ and use only letters, digits, _, or -.`);
    }
    if (names.has(jobName)) {
      addError(pair.key, `Duplicate job identifier "${jobName}".`);
    }
    names.add(jobName);
    jobs.push({ name: jobName, pair });
  }

  for (const { name: jobName, pair } of jobs) {
    validateJob(jobName, pair.value, pair.key, addError, addWarning);
  }

  for (const { name: jobName, pair } of jobs) {
    if (!isMap(pair.value)) continue;
    const needsPair = pairFor(pair.value, "needs");
    if (!needsPair) continue;
    const needs = [];
    if (isScalar(needsPair.value)) {
      if (typeof needsPair.value.value === "string") needs.push({ value: needsPair.value.value, node: needsPair.value });
      else addError(needsPair.value, `Job "${jobName}" needs must be a job name or list of job names.`);
    } else if (isSeq(needsPair.value)) {
      for (const item of needsPair.value.items) {
        const value = scalarValue(item);
        if (typeof value === "string") needs.push({ value, node: item });
        else addError(item, `Job "${jobName}" needs entries must be strings.`);
      }
    } else {
      addError(needsPair.value, `Job "${jobName}" needs must be a job name or list of job names.`);
    }
    for (const need of needs) {
      if (need.value === jobName) addError(need.node, `Job "${jobName}" cannot need itself.`);
      else if (!names.has(need.value)) addError(need.node, `Job "${jobName}" needs unknown job "${need.value}".`);
    }
  }
}

function validateJob(jobName, node, keyNode, addError, addWarning) {
  if (!isMap(node)) {
    addError(node, `Job "${jobName}" must be a mapping.`);
    return;
  }

  for (const pair of node.items) {
    const key = keyName(pair);
    if (!key) {
      addError(pair.key, `Keys in job "${jobName}" must be strings.`);
      continue;
    }
    if (!JOB_KEYS.has(key)) addWarning(pair.key, `Unknown job key "${key}" in job "${jobName}".`);
  }

  const usesPair = pairFor(node, "uses");
  const runsOnPair = pairFor(node, "runs-on");
  const stepsPair = pairFor(node, "steps");

  if (usesPair) {
    const uses = scalarValue(usesPair.value);
    if (typeof uses !== "string" || uses.length === 0) {
      addError(usesPair.value, `Job "${jobName}" uses must be a reusable workflow reference string.`);
    }
    if (runsOnPair) addError(runsOnPair.key, `Job "${jobName}" with uses cannot also set runs-on.`);
    return;
  }

  if (!runsOnPair) {
    addError(keyNode, `Job "${jobName}" is missing runs-on.`);
  } else if (!isScalar(runsOnPair.value) && !isSeq(runsOnPair.value)) {
    addError(runsOnPair.value, `Job "${jobName}" runs-on must be a string or list of labels.`);
  }

  const permissionsPair = pairFor(node, "permissions");
  if (permissionsPair) validatePermissions(permissionsPair.value, `jobs.${jobName}.permissions`, addError);

  const envPair = pairFor(node, "env");
  if (envPair && !isMap(envPair.value)) addError(envPair.value, `Job "${jobName}" env must be a mapping.`);

  const ifPair = pairFor(node, "if");
  if (ifPair && !isScalar(ifPair.value)) addError(ifPair.value, `Job "${jobName}" if must be an expression string.`);

  const strategyPair = pairFor(node, "strategy");
  if (strategyPair && !isMap(strategyPair.value)) addError(strategyPair.value, `Job "${jobName}" strategy must be a mapping.`);

  if (!stepsPair) {
    addError(node, `Job "${jobName}" is missing steps.`);
    return;
  }
  validateSteps(jobName, stepsPair.value, addError, addWarning);
}

function validateSteps(jobName, node, addError, addWarning) {
  if (!isSeq(node)) {
    addError(node, `Job "${jobName}" steps must be a list.`);
    return;
  }
  if (node.items.length === 0) {
    addError(node, `Job "${jobName}" steps must contain at least one step.`);
    return;
  }

  node.items.forEach((step, index) => {
    const label = `jobs.${jobName}.steps[${index}]`;
    if (!isMap(step)) {
      addError(step, `${label} must be a mapping.`);
      return;
    }
    let usesPair;
    let runPair;
    for (const pair of step.items) {
      const key = keyName(pair);
      if (!key) {
        addError(pair.key, `Step keys in ${label} must be strings.`);
        continue;
      }
      if (!STEP_KEYS.has(key)) addWarning(pair.key, `Unknown step key "${key}" in ${label}.`);
      if (key === "uses") usesPair = pair;
      if (key === "run") runPair = pair;
    }

    if (usesPair && runPair) {
      addError(runPair.key, `Step ${label} cannot set both uses and run.`);
    } else if (!usesPair && !runPair) {
      addError(step, `Step ${label} must set either uses or run.`);
    }

    if (usesPair) {
      const uses = scalarValue(usesPair.value);
      if (typeof uses !== "string" || uses.trim().length === 0) {
        addError(usesPair.value, `Step ${label} uses must be an action reference.`);
      } else if (!uses.startsWith("./") && !uses.startsWith("docker://")) {
        const at = uses.lastIndexOf("@");
        if (at <= 0 || at === uses.length - 1) {
          addError(usesPair.value, `Action reference "${uses}" must include @ref.`);
        } else {
          const ref = uses.slice(at + 1);
          if (["main", "master", "HEAD"].includes(ref)) {
            addWarning(usesPair.value, `Action "${uses}" uses a mutable ref. Pin a release tag or commit SHA.`);
          }
        }
      }
    }

    if (runPair) {
      const run = scalarValue(runPair.value);
      if (typeof run !== "string" || run.trim().length === 0) {
        addError(runPair.value, `Step ${label} run must be a non-empty command string.`);
      }
    }

    const withPair = pairFor(step, "with");
    if (withPair && !isMap(withPair.value)) addError(withPair.value, `Step ${label} with must be a mapping.`);
    const envPair = pairFor(step, "env");
    if (envPair && !isMap(envPair.value)) addError(envPair.value, `Step ${label} env must be a mapping.`);
    const ifPair = pairFor(step, "if");
    if (ifPair && !isScalar(ifPair.value)) addError(ifPair.value, `Step ${label} if must be an expression string.`);
  });
}
