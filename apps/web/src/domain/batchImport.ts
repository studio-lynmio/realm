import {
  ASSET_TYPES,
  type AssetType,
  CONTEXT_TYPES,
  type ContextType,
  type EntityKind,
  TASK_FUNCTIONAL_CLASSES,
  TASK_PRIORITIES,
  TASK_STRUCTURAL_CLASSES,
  type TaskFunctionalClass,
  type TaskPriority,
  type TaskStructuralClass,
} from "./types";

export interface BatchImportRow {
  index: number;
  code?: string | undefined;
  name: string;
  entityKind: EntityKind;
  hasTaskFunctionalClass?: string | undefined;
  hasTaskType?: string | undefined;
  assetType?: AssetType | string | undefined;
  contextType?: ContextType | string | undefined;
  priority?: TaskPriority | undefined;
  estimatedHours?: number | undefined;
  dueAt?: string | undefined;
  deferUntil?: string | undefined;
  description?: string | undefined;
  parentCode?: string | undefined;
  contextCode?: string | undefined;
  raw: Record<string, string>;
}

export interface BatchImportError {
  rowIndex: number;
  field?: string | undefined;
  message: string;
}

export interface BatchImportResult {
  rows: BatchImportRow[];
  errors: BatchImportError[];
  summary: {
    totalParsed: number;
    validCount: number;
    errorCount: number;
  };
}

const VALID_ENTITY_KINDS = new Set<EntityKind>(["task", "asset", "context"]);
const VALID_PRIORITIES = new Set<TaskPriority>(TASK_PRIORITIES);
const KNOWN_TASK_FUNCTIONAL_CLASSES = new Set<string>(TASK_FUNCTIONAL_CLASSES);
const KNOWN_TASK_STRUCTURAL_CLASSES = new Set<string>(TASK_STRUCTURAL_CLASSES);
const KNOWN_ASSET_TYPES = new Set<string>([
  ...ASSET_TYPES,
  "shot",
  "model",
  "rig",
  "texture",
  "animation",
  "audio",
  "comp",
]);
const KNOWN_CONTEXT_TYPES = new Set<string>([
  ...CONTEXT_TYPES,
  "department",
  "workspace",
  "sequence",
  "episode",
  "project",
  "vendor",
]);

/**
 * Standard RFC-4180 compliant CSV tokenizer/parser supporting:
 * - commas inside quoted strings
 * - escaped quotes ("")
 * - CRLF / LF line breaks inside quotes
 */
export function parseCSV(text: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = "";
  let insideQuotes = false;
  let i = 0;

  while (i < text.length) {
    const char = text[i];
    const nextChar = text[i + 1];

    if (insideQuotes) {
      if (char === '"') {
        if (nextChar === '"') {
          currentField += '"';
          i += 2;
          continue;
        }
        insideQuotes = false;
        i++;
        continue;
      }
      currentField += char;
      i++;
    } else {
      if (char === '"') {
        insideQuotes = true;
        i++;
      } else if (char === ",") {
        currentRow.push(currentField);
        currentField = "";
        i++;
      } else if (char === "\r") {
        if (nextChar === "\n") {
          currentRow.push(currentField);
          rows.push(currentRow);
          currentRow = [];
          currentField = "";
          i += 2;
        } else {
          currentRow.push(currentField);
          rows.push(currentRow);
          currentRow = [];
          currentField = "";
          i++;
        }
      } else if (char === "\n") {
        currentRow.push(currentField);
        rows.push(currentRow);
        currentRow = [];
        currentField = "";
        i++;
      } else {
        currentField += char;
        i++;
      }
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  return rows;
}

/**
 * Header synonym normalization map to canonical schema field keys.
 */
const HEADER_MAP: Record<string, string> = {
  title: "name",
  taskname: "name",
  name: "name",
  summary: "name",
  label: "name",

  desc: "description",
  description: "description",
  notes: "description",
  body: "description",

  prio: "priority",
  priority: "priority",
  urgency: "priority",

  kind: "entityKind",
  entitykind: "entityKind",

  type: "type",
  hastasktype: "hasTaskType",
  hastaskfunctionalclass: "hasTaskFunctionalClass",
  tasktype: "hasTaskFunctionalClass",
  assettype: "assetType",
  contexttype: "contextType",

  due: "dueAt",
  duedate: "dueAt",
  dueat: "dueAt",

  defer: "deferUntil",
  deferuntil: "deferUntil",
  startdate: "deferUntil",

  hours: "estimatedHours",
  esthours: "estimatedHours",
  estimatedhours: "estimatedHours",
  estimate: "estimatedHours",

  parent: "parentCode",
  parentid: "parentCode",
  parentcode: "parentCode",

  context: "contextCode",
  contextid: "contextCode",
  contextcode: "contextCode",

  id: "code",
  code: "code",
};

function normalizeHeaderKey(rawHeader: string): string {
  return rawHeader.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Main batch parser supporting either CSV text or JSON array.
 */
export function parseBatchImport(
  rawInput: string,
  defaultKind: EntityKind = "task",
): BatchImportResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      rows: [],
      errors: [],
      summary: { totalParsed: 0, validCount: 0, errorCount: 0 },
    };
  }

  // Attempt JSON parse first if input looks like an array
  if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
    try {
      const parsedJson = JSON.parse(trimmed);
      if (Array.isArray(parsedJson)) {
        return parseJsonImport(parsedJson, defaultKind);
      }
    } catch {
      // Fall through to CSV parsing if JSON parse fails
    }
  }

  return parseCsvImport(trimmed, defaultKind);
}

function parseJsonImport(
  items: unknown[],
  defaultKind: EntityKind,
): BatchImportResult {
  const rows: BatchImportRow[] = [];
  const errors: BatchImportError[] = [];

  for (let idx = 0; idx < items.length; idx++) {
    const item = items[idx];
    const rowIndex = idx + 1;
    if (typeof item !== "object" || item === null) {
      errors.push({
        rowIndex,
        message: "Row item must be an object",
      });
      continue;
    }

    const dict = item as Record<string, unknown>;
    const raw: Record<string, string> = {};
    const normalized: Record<string, string> = {};

    for (const [k, v] of Object.entries(dict)) {
      const strVal = v === null || v === undefined ? "" : String(v).trim();
      raw[k] = strVal;
      const normKey = HEADER_MAP[normalizeHeaderKey(k)] || k;
      normalized[normKey] = strVal;
    }

    validateAndPushRow(normalized, raw, rowIndex, defaultKind, rows, errors);
  }

  return {
    rows,
    errors,
    summary: {
      totalParsed: items.length,
      validCount: rows.length,
      errorCount: errors.length,
    },
  };
}

function parseCsvImport(
  csvText: string,
  defaultKind: EntityKind,
): BatchImportResult {
  const parsedRows = parseCSV(csvText);
  if (parsedRows.length === 0) {
    return {
      rows: [],
      errors: [],
      summary: { totalParsed: 0, validCount: 0, errorCount: 0 },
    };
  }

  // Header row
  const headerTokens = parsedRows[0];
  if (!headerTokens) {
    return {
      rows: [],
      errors: [],
      summary: { totalParsed: 0, validCount: 0, errorCount: 0 },
    };
  }

  const mappedHeaders = headerTokens.map((h) => {
    const norm = normalizeHeaderKey(h);
    return HEADER_MAP[norm] || norm;
  });

  const rows: BatchImportRow[] = [];
  const errors: BatchImportError[] = [];

  for (let r = 1; r < parsedRows.length; r++) {
    const rawValues = parsedRows[r];
    if (!rawValues) continue;
    // Skip empty lines
    if (rawValues.length === 1 && rawValues[0]?.trim() === "") {
      continue;
    }

    const rowIndex = r;
    const raw: Record<string, string> = {};
    const normalized: Record<string, string> = {};

    for (let c = 0; c < headerTokens.length; c++) {
      const headerName = headerTokens[c]?.trim() || `col_${c}`;
      const mappedKey = mappedHeaders[c] || headerName;
      const val = rawValues[c]?.trim() || "";
      raw[headerName] = val;
      normalized[mappedKey] = val;
    }

    validateAndPushRow(normalized, raw, rowIndex, defaultKind, rows, errors);
  }

  return {
    rows,
    errors,
    summary: {
      totalParsed: parsedRows.length - 1,
      validCount: rows.length,
      errorCount: errors.length,
    },
  };
}

function validateAndPushRow(
  normalized: Record<string, string>,
  raw: Record<string, string>,
  rowIndex: number,
  defaultKind: EntityKind,
  rows: BatchImportRow[],
  errors: BatchImportError[],
): void {
  const name = normalized.name || "";
  if (!name) {
    errors.push({
      rowIndex,
      field: "name",
      message: "Required field 'name' is missing or empty.",
    });
    return;
  }

  // Resolve entityKind
  let entityKind: EntityKind = defaultKind;
  if (normalized.entityKind) {
    const lowerKind = normalized.entityKind.toLowerCase();
    if (VALID_ENTITY_KINDS.has(lowerKind as EntityKind)) {
      entityKind = lowerKind as EntityKind;
    } else {
      errors.push({
        rowIndex,
        field: "entityKind",
        message: `Invalid entityKind '${normalized.entityKind}'. Expected task, asset, or context.`,
      });
      return;
    }
  }

  // Sub-type resolution
  let hasTaskFunctionalClass: string | undefined;
  let hasTaskType: string | undefined;
  let assetType: AssetType | string | undefined;
  let contextType: ContextType | string | undefined;

  const rawType = (
    normalized.hasTaskFunctionalClass ||
    normalized.assetType ||
    normalized.contextType ||
    normalized.type ||
    ""
  ).toLowerCase();
  const rawStructural = (normalized.hasTaskType || "").toLowerCase();

  if (entityKind === "task") {
    if (rawStructural) {
      if (rawStructural === "task") {
        hasTaskType = "abstract_task";
      } else if (KNOWN_TASK_STRUCTURAL_CLASSES.has(rawStructural)) {
        hasTaskType = rawStructural;
      } else {
        errors.push({
          rowIndex,
          field: "hasTaskType",
          message: `Invalid hasTaskType '${rawStructural}'. Expected abstract_task, user_task, service_task, milestone, etc.`,
        });
        return;
      }
    }

    if (rawType) {
      if (rawType === "task") {
        hasTaskType = hasTaskType ?? "abstract_task";
        hasTaskFunctionalClass = "modeling";
      } else if (KNOWN_TASK_STRUCTURAL_CLASSES.has(rawType)) {
        hasTaskType = hasTaskType ?? rawType;
        hasTaskFunctionalClass = "modeling";
      } else if (KNOWN_TASK_FUNCTIONAL_CLASSES.has(rawType)) {
        hasTaskFunctionalClass = rawType;
        hasTaskType = hasTaskType ?? "abstract_task";
      } else {
        errors.push({
          rowIndex,
          field: "hasTaskFunctionalClass",
          message: `Invalid hasTaskFunctionalClass '${rawType}'. Expected modeling, rigging, animation, conform_finish, or review.`,
        });
        return;
      }
    } else {
      hasTaskFunctionalClass = "modeling";
      hasTaskType = hasTaskType ?? "abstract_task";
    }
  } else if (entityKind === "asset") {
    if (rawType) {
      if (KNOWN_ASSET_TYPES.has(rawType)) {
        assetType = rawType;
      } else {
        errors.push({
          rowIndex,
          field: "assetType",
          message: `Invalid assetType '${rawType}'. Expected character, prop, model, rig, texture, or audio.`,
        });
        return;
      }
    } else {
      assetType = "model";
    }
  } else if (entityKind === "context") {
    if (rawType) {
      if (KNOWN_CONTEXT_TYPES.has(rawType)) {
        contextType = rawType;
      } else {
        errors.push({
          rowIndex,
          field: "contextType",
          message: `Invalid contextType '${rawType}'. Expected project, sequence, episode, workspace, or shot.`,
        });
        return;
      }
    } else {
      contextType = "project";
    }
  }

  // Priority validation (OASIS WS-HumanTask 1.1 non-negative integer; accepts legacy labels too)
  let priority: TaskPriority | undefined;
  if (normalized.priority) {
    const lowerPrio = normalized.priority.toLowerCase().trim();
    const legacyMap: Record<string, TaskPriority> = {
      urgent: 0,
      high: 1,
      medium: 2,
      low: 3,
      none: null,
    };
    if (lowerPrio in legacyMap) {
      priority = legacyMap[lowerPrio];
    } else if (/^\d+$/.test(lowerPrio)) {
      priority = Number.parseInt(lowerPrio, 10);
    } else {
      errors.push({
        rowIndex,
        field: "priority",
        message: `Invalid priority '${normalized.priority}'. Expected non-negative integer (0 = highest) or urgent/high/medium/low/none.`,
      });
      return;
    }
  } else if (entityKind === "task") {
    priority = null;
  }

  // Hours validation
  let estimatedHours: number | undefined;
  if (normalized.estimatedHours) {
    const parsed = Number.parseFloat(normalized.estimatedHours);
    if (Number.isNaN(parsed) || parsed < 0) {
      errors.push({
        rowIndex,
        field: "estimatedHours",
        message: `Invalid estimatedHours '${normalized.estimatedHours}'. Must be a non-negative number.`,
      });
      return;
    }
    estimatedHours = parsed;
  }

  // Dates validation
  let dueAt: string | undefined;
  if (normalized.dueAt) {
    const d = new Date(normalized.dueAt);
    if (Number.isNaN(d.getTime())) {
      errors.push({
        rowIndex,
        field: "dueAt",
        message: `Invalid due date '${normalized.dueAt}'.`,
      });
      return;
    }
    dueAt = d.toISOString();
  }

  let deferUntil: string | undefined;
  if (normalized.deferUntil) {
    const d = new Date(normalized.deferUntil);
    if (Number.isNaN(d.getTime())) {
      errors.push({
        rowIndex,
        field: "deferUntil",
        message: `Invalid defer date '${normalized.deferUntil}'.`,
      });
      return;
    }
    deferUntil = d.toISOString();
  }

  rows.push({
    index: rowIndex,
    code: normalized.code || undefined,
    name,
    entityKind,
    hasTaskFunctionalClass,
    hasTaskType,
    assetType,
    contextType,
    priority,
    estimatedHours,
    dueAt,
    deferUntil,
    description: normalized.description || undefined,
    parentCode: normalized.parentCode || undefined,
    contextCode: normalized.contextCode || undefined,
    raw,
  });
}
