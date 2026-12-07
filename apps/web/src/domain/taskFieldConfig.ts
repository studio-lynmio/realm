export type QuickTaskFieldKey =
  | "dates"
  | "priority"
  | "estimate"
  | "taskType"
  | "taskKind";

export interface QuickTaskFieldMeta {
  key: QuickTaskFieldKey;
  label: string;
  defaultVisible: boolean;
}

export const INLINE_COMPOSER_FIELDS_KEY = "realm.inlineComposerFields";

export const QUICK_TASK_FIELD_REGISTRY: readonly QuickTaskFieldMeta[] = [
  { key: "dates", label: "Dates", defaultVisible: true },
  { key: "priority", label: "Priority", defaultVisible: true },
  { key: "estimate", label: "Estimate", defaultVisible: true },
  { key: "taskType", label: "Task Type", defaultVisible: false },
  { key: "taskKind", label: "Task Kind", defaultVisible: false },
] as const;

const VALID_FIELD_KEYS = new Set<QuickTaskFieldKey>(
  QUICK_TASK_FIELD_REGISTRY.map((f) => f.key),
);

export function loadQuickTaskFields(): QuickTaskFieldKey[] {
  const defaults = QUICK_TASK_FIELD_REGISTRY.filter(
    (f) => f.defaultVisible,
  ).map((f) => f.key);
  if (typeof window === "undefined") {
    return defaults;
  }
  try {
    const raw = window.localStorage.getItem(INLINE_COMPOSER_FIELDS_KEY);
    if (!raw) {
      return defaults;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return defaults;
    }
    const filtered = parsed.filter(
      (item): item is QuickTaskFieldKey =>
        typeof item === "string" &&
        VALID_FIELD_KEYS.has(item as QuickTaskFieldKey),
    );
    return filtered.length > 0 ? filtered : defaults;
  } catch {
    return defaults;
  }
}

export function saveQuickTaskFields(keys: readonly QuickTaskFieldKey[]): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(
      INLINE_COMPOSER_FIELDS_KEY,
      JSON.stringify(keys),
    );
  } catch {
    // ignore storage errors
  }
}
