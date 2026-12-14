import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, posix } from "node:path";
import { fileURLToPath } from "node:url";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { Pool } from "pg";

// ---------------------------------------------------------------------------
// Section 2.1 & 2.2 Frozen Domain Constants
// ---------------------------------------------------------------------------

export const DEFAULT_ETL_NAMESPACE = "7b64a9c4-3e58-5d7a-9b1f-2c4e6a8d0f12";

export const ENTITY_KINDS = [
  "asset",
  "task",
  "context",
  "participant",
  "distribution_channel",
] as const;
export type EntityKind = (typeof ENTITY_KINDS)[number];

export const ASSET_TYPES = [
  "character",
  "prop",
  "environment",
  "rig",
  "lookdev",
  "texture",
  "groom",
  "animation_clip",
  "camera_rig",
  "fx_cache",
  "render_output",
  "audio_stem",
  "distribution_package",
] as const;
export type AssetType = (typeof ASSET_TYPES)[number];

export const DCC_SOFTWARES = [
  "blender",
  "maya",
  "houdini",
  "unreal",
  "substance",
  "nuke",
  "zbrush",
  "marvelous",
  "other",
] as const;
export type DccSoftware = (typeof DCC_SOFTWARES)[number];

export const TASK_FUNCTIONAL_CLASSES = [
  "writing",
  "concept_design",
  "storyboarding",
  "previs",
  "modeling",
  "rigging",
  "lookdev",
  "layout",
  "animation",
  "mocap_cleanup",
  "lighting",
  "fx",
  "rendering",
  "editorial",
  "conform_finish",
  "titles_graphics",
  "audio_post",
  "dailies_packaging",
  "distribution",
  "tool_dev",
  "pipeline_td",
  "shader_rd",
  "ci_automation",
  "web_maintenance",
  "server_ops",
  "backup_security",
  "compositing",
  "review",
] as const;
export type TaskFunctionalClass = (typeof TASK_FUNCTIONAL_CLASSES)[number];
export const TASK_TYPES = TASK_FUNCTIONAL_CLASSES;
export type TaskType = TaskFunctionalClass;

export const TASK_STRUCTURAL_CLASSES = [
  "abstract_task",
  "user_task",
  "manual_task",
  "service_task",
  "script_task",
  "business_rule_task",
  "send_task",
  "receive_task",
  "milestone",
] as const;
export type TaskStructuralClass = (typeof TASK_STRUCTURAL_CLASSES)[number];

export const TASK_PRIORITIES = [0, 1, 2, 3, null] as const;
export type TaskPriority = number | null;

export const CONTEXT_TYPES = [
  "project",
  "episode",
  "sequence",
  "shot",
  "virtual_stage",
] as const;
export type ContextType = (typeof CONTEXT_TYPES)[number];

export const PARTICIPANT_TYPES = [
  "artist",
  "director",
  "td",
  "admin",
  "pipeline_tool",
] as const;
export type ParticipantType = (typeof PARTICIPANT_TYPES)[number];

export const ROLE_TIERS = [
  "studio_anon",
  "studio_artist",
  "studio_director",
  "studio_admin",
] as const;
export type RoleTier = (typeof ROLE_TIERS)[number];

export const CHANNEL_TYPES = [
  "app_store",
  "web_portal",
  "streaming_platform",
  "social_video",
  "internal_review",
  "package_registry",
  "other",
] as const;
export type ChannelType = (typeof CHANNEL_TYPES)[number];

export const RELATIONSHIP_TYPES = [
  "DEPENDS_ON",
  "PART_OF",
  "INSTANCE_OF",
  "DERIVED_FROM",
  "INPUT_TO",
  "OUTPUT_OF",
  "ASSIGNED_TO",
  "IN_CONTEXT",
  "DELIVERED_TO",
] as const;
export type RelationshipType = (typeof RELATIONSHIP_TYPES)[number];

export const ASSET_STATUSES = [
  "draft",
  "in_progress",
  "in_review",
  "approved",
  "published",
  "archived",
] as const;
export type AssetStatus = (typeof ASSET_STATUSES)[number];

export const TASK_STATUSES = [
  "todo",
  "in_progress",
  "blocked",
  "in_review",
  "done",
  "cancelled",
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const CONTEXT_STATUSES = [
  "planned",
  "active",
  "locked",
  "completed",
  "archived",
] as const;
export type ContextStatus = (typeof CONTEXT_STATUSES)[number];

export const DISTRIBUTION_STATUSES = [
  "planned",
  "submitted",
  "live",
  "deprecated",
  "archived",
] as const;
export type DistributionStatus = (typeof DISTRIBUTION_STATUSES)[number];

export const PARTICIPANT_STATUSES = ["active", "inactive", "archived"] as const;
export type ParticipantStatus = (typeof PARTICIPANT_STATUSES)[number];

export const FORBIDDEN_LIVE_ACTION_CONCEPTS = new Set<string>([
  "slate",
  "clapperboard",
  "film_stock",
  "film_magazine",
  "camera_roll",
  "roll",
  "reel",
  "take",
  "lab_dailies",
  "negative_cutting",
  "telecine",
  "boom_mic",
  "field_mixer",
  "wireless_lav",
  "timecode_slate",
  "grip_truck",
  "electric_truck",
  "generator",
  "physical_lighting_rig",
  "lighting_gel",
  "call_sheet",
  "catering",
  "unit_base",
  "wardrobe_fitting",
  "hair_makeup",
  "stunt",
  "pyrotechnics",
  "greens_dressing",
  "shutter_angle",
  "sensor_iso",
  "optical_lens",
  "gps_location",
  "extras",
]);

// ---------------------------------------------------------------------------
// Public Data Structures & Interfaces
// ---------------------------------------------------------------------------

export type EtlSourceFormat = "csv" | "json" | "notion";
export type MediaMode = "noop" | "r2";

export interface RawRecordInput {
  source_id?: unknown;
  id?: unknown;
  notion_id?: unknown;
  entity_kind?: unknown;
  kind?: unknown;
  code?: unknown;
  name?: unknown;
  title?: unknown;
  description?: unknown;
  status?: unknown;
  custom_attrs?: unknown;
  created_by?: unknown;
  created_at?: unknown;
  updated_at?: unknown;
  // Context fields
  context_type?: unknown;
  parent_context_id?: unknown;
  parent_context_source_id?: unknown;
  frame_start?: unknown;
  frame_end?: unknown;
  fps?: unknown;
  // Participant fields
  participant_type?: unknown;
  oidc_sub?: unknown;
  role_tier?: unknown;
  email?: unknown;
  department?: unknown;
  is_active?: unknown;
  // Asset fields
  asset_type?: unknown;
  version_label?: unknown;
  dcc_software?: unknown;
  usd_path?: unknown;
  r2_object_key?: unknown;
  media_url?: unknown;
  icon_url?: unknown;
  attachment_url?: unknown;
  mime_type?: unknown;
  byte_size?: unknown;
  checksum_sha256?: unknown;
  context_id?: unknown;
  context_source_id?: unknown;
  // Task fields
  task_functional_class?: unknown;
  task_structural_class?: unknown;
  task_type?: unknown;
  task_kind?: unknown;
  service_connector_type?: unknown;
  priority?: unknown;
  actual_owner_id?: unknown;
  assignee_source_id?: unknown;
  start_at?: unknown;
  due_at?: unknown;
  estimated_hours?: unknown;
  actual_hours?: unknown;
  frame_range?: unknown;
  // Distribution channel fields
  channel_type?: unknown;
  platform?: unknown;
  channel_url?: unknown;
  target_region?: unknown;
  owner_id?: unknown;
  owner_source_id?: unknown;
  // Optional flattened custom_attrs columns (e.g., from CSV/Notion)
  release_cadence?: unknown;
  is_public_listing?: unknown;
  legacy_notion_id?: unknown;
  pipeline_step?: unknown;
  review_notes?: unknown;
  requires_td_signoff?: unknown;
  [key: string]: unknown;
}

export interface RawRelationshipInput {
  id?: unknown;
  source_id?: unknown;
  source_kind?: unknown;
  target_id?: unknown;
  target_kind?: unknown;
  relationship_type?: unknown;
  metadata?: unknown;
  created_by?: unknown;
}

export interface RawInputDataset {
  records: RawRecordInput[];
  relationships: RawRelationshipInput[];
}

export interface NormalizedEntityBase {
  id: string;
  sourceId: string;
  entityKind: EntityKind;
  code: string;
  name: string;
  description: string;
  status: string;
  customAttrs: Record<string, unknown>;
  createdBy: string;
  createdAt: string | null;
  updatedAt: string | null;
  pendingMediaUrl: string | null;
}

export interface NormalizedContextRecord extends NormalizedEntityBase {
  entityKind: "context";
  contextType: ContextType;
  parentContextId: string | null;
  frameStart: number | null;
  frameEnd: number | null;
  fps: number | null;
}

export interface NormalizedParticipantRecord extends NormalizedEntityBase {
  entityKind: "participant";
  participantType: ParticipantType;
  oidcSub: string | null;
  roleTier: RoleTier;
  email: string | null;
  department: string | null;
  isActive: boolean;
}

export interface NormalizedAssetRecord extends NormalizedEntityBase {
  entityKind: "asset";
  assetType: AssetType;
  versionLabel: string;
  dccSoftware: DccSoftware | null;
  usdPath: string | null;
  r2ObjectKey: string | null;
  mimeType: string | null;
  byteSize: number | null;
  checksumSha256: string | null;
  contextId: string | null;
}

export interface NormalizedTaskRecord extends NormalizedEntityBase {
  entityKind: "task";
  taskFunctionalClass: TaskFunctionalClass;
  taskStructuralClass: TaskStructuralClass;
  taskType: TaskFunctionalClass;
  serviceConnectorType?: string | null;
  priority: TaskPriority;
  assigneeId: string | null;
  contextId: string | null;
  startAt: string | null;
  dueAt: string | null;
  estimatedHours: number | null;
  actualHours: number | null;
  frameRange: string | null;
}

export interface NormalizedDistributionChannelRecord
  extends NormalizedEntityBase {
  entityKind: "distribution_channel";
  channelType: ChannelType;
  platform: string;
  channelUrl: string | null;
  targetRegion: string | null;
  ownerId: string | null;
}

export type NormalizedRecord =
  | NormalizedContextRecord
  | NormalizedParticipantRecord
  | NormalizedAssetRecord
  | NormalizedTaskRecord
  | NormalizedDistributionChannelRecord;

export interface NormalizedRelationship {
  id: string;
  sourceId: string;
  targetId: string;
  relationshipType: RelationshipType;
  metadata: Record<string, unknown>;
  createdBy: string;
}

export interface CodeCollisionWarning {
  entityId: string;
  entityKind: EntityKind;
  sourceId: string;
  originalCode: string;
  resolvedCode: string;
  conflictingEntityId: string;
  reason: "intra_batch" | "existing_db";
}

export interface MediaTransferResult {
  entityId: string;
  sourceUrl: string;
  objectKey: string;
  mode: MediaMode;
  status: "rewritten" | "uploaded" | "dry_run_planned";
  mimeType: string | null;
  byteSize: number | null;
  checksumSha256: string | null;
}

export interface MediaTransferAdapter {
  readonly mode: MediaMode;
  transfer(params: {
    entityId: string;
    sourceUrl: string;
    mimeType?: string | null;
  }): Promise<MediaTransferResult>;
}

export interface DbQueryResult<Row extends Record<string, unknown>> {
  rows: Row[];
  rowCount: number | null;
}

export interface DbExecutor {
  query<Row extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    params?: ReadonlyArray<unknown>,
  ): Promise<DbQueryResult<Row>>;
  close?(): Promise<void>;
}

export interface FkIntegrityReport {
  checkedReferences: number;
  danglingRefs: number;
  errors: string[];
}

export interface EtlReport {
  status: "dry_run" | "committed";
  source: EtlSourceFormat;
  inputPath: string;
  namespace: string;
  mediaMode: MediaMode;
  startedAt: string;
  finishedAt: string;
  countsByKind: Record<EntityKind, number>;
  totalEntities: number;
  relationshipsCount: number;
  mediaTransfersCount: number;
  mediaTransfers: MediaTransferResult[];
  codeCollisionsCount: number;
  codeCollisions: CodeCollisionWarning[];
  fkIntegrity: FkIntegrityReport;
  provActivityId: string | null;
}

export interface RunEtlOptions {
  source: EtlSourceFormat;
  inputPath: string;
  dryRun?: boolean;
  namespace?: string;
  mediaMode?: MediaMode;
  reportOut?: string;
  databaseUrl?: string;
}

export interface RunEtlDependencies {
  dbExecutor?: DbExecutor;
  mediaAdapter?: MediaTransferAdapter;
  readTextFile?: (filePath: string) => Promise<string>;
  writeTextFile?: (filePath: string, content: string) => Promise<void>;
}

// ---------------------------------------------------------------------------
// Pure RFC 4122 UUIDv5 Generator (node:crypto SHA-1)
// ---------------------------------------------------------------------------

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function assertValidUuid(value: string, label = "UUID"): string {
  const trimmed = value.trim().toLowerCase();
  if (!UUID_REGEX.test(trimmed)) {
    throw new Error(`Invalid ${label}: "${value}"`);
  }
  return trimmed;
}

function uuidToBytes(uuid: string): Buffer {
  const normalized = assertValidUuid(uuid, "namespace UUID").replace(/-/g, "");
  return Buffer.from(normalized, "hex");
}

function bytesToUuid(bytes: Uint8Array): string {
  const hex = Buffer.from(bytes.slice(0, 16)).toString("hex");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20, 32),
  ].join("-");
}

export function generateUuidV5(namespace: string, name: string): string {
  const nsBytes = uuidToBytes(namespace);
  const nameBytes = Buffer.from(name, "utf8");
  const hash = createHash("sha1").update(nsBytes).update(nameBytes).digest();

  const bytes = Uint8Array.from(hash.subarray(0, 16));
  const b6 = bytes[6];
  const b8 = bytes[8];
  if (b6 === undefined || b8 === undefined) {
    throw new Error("SHA-1 digest unexpectedly short");
  }
  bytes[6] = (b6 & 0x0f) | 0x50; // Version 5
  bytes[8] = (b8 & 0x3f) | 0x80; // RFC 4122 variant
  return bytesToUuid(bytes);
}

// ---------------------------------------------------------------------------
// Parsers: CSV, JSON, Notion
// ---------------------------------------------------------------------------

export function parseCsv(content: string): Record<string, string>[] {
  const cleaned = content.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = "";
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (ch === undefined) {
      continue;
    }

    if (inQuotes) {
      if (ch === '"') {
        const next = cleaned[i + 1];
        if (next === '"') {
          currentField += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      currentRow.push(currentField);
      currentField = "";
    } else if (ch === "\r") {
      if (cleaned[i + 1] === "\n") {
        i += 1;
      }
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = "";
    } else if (ch === "\n") {
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = "";
    } else {
      currentField += ch;
    }
  }

  if (inQuotes) {
    throw new Error("Malformed CSV: unterminated quoted field");
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  const nonEmptyRows = rows.filter(
    (r) => r.length > 1 || (r.length === 1 && (r[0] ?? "").trim() !== ""),
  );

  if (nonEmptyRows.length === 0) {
    return [];
  }

  const headerRow = nonEmptyRows[0];
  if (!headerRow) {
    return [];
  }
  const headers = headerRow.map((h) => normalizeHeaderKey(h));
  const result: Record<string, string>[] = [];

  for (let rowIdx = 1; rowIdx < nonEmptyRows.length; rowIdx += 1) {
    const row = nonEmptyRows[rowIdx];
    if (!row) {
      continue;
    }
    const obj: Record<string, string> = {};
    for (let colIdx = 0; colIdx < headers.length; colIdx += 1) {
      const key = headers[colIdx];
      if (!key) {
        continue;
      }
      obj[key] = (row[colIdx] ?? "").trim();
    }
    result.push(obj);
  }

  return result;
}

function normalizeHeaderKey(rawHeader: string): string {
  return rawHeader
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function extractNotionPropertyValue(prop: unknown): unknown {
  if (!isPlainRecord(prop)) {
    return prop;
  }
  const propType = prop.type;
  if (typeof propType !== "string") {
    return prop;
  }

  switch (propType) {
    case "title": {
      const items = Array.isArray(prop.title) ? prop.title : [];
      return items
        .map((t) =>
          isPlainRecord(t) && typeof t.plain_text === "string"
            ? t.plain_text
            : "",
        )
        .join("");
    }
    case "rich_text": {
      const items = Array.isArray(prop.rich_text) ? prop.rich_text : [];
      return items
        .map((t) =>
          isPlainRecord(t) && typeof t.plain_text === "string"
            ? t.plain_text
            : "",
        )
        .join("");
    }
    case "select":
      return isPlainRecord(prop.select) ? prop.select.name : null;
    case "status":
      return isPlainRecord(prop.status) ? prop.status.name : null;
    case "multi_select": {
      const items = Array.isArray(prop.multi_select) ? prop.multi_select : [];
      return items
        .map((s) => (isPlainRecord(s) ? s.name : null))
        .filter((v): v is string => typeof v === "string");
    }
    case "number":
      return prop.number ?? null;
    case "checkbox":
      return prop.checkbox ?? null;
    case "url":
      return prop.url ?? null;
    case "email":
      return prop.email ?? null;
    case "date":
      return isPlainRecord(prop.date) ? (prop.date.start ?? null) : null;
    case "files": {
      const files = Array.isArray(prop.files) ? prop.files : [];
      const first = files[0];
      if (!isPlainRecord(first)) {
        return null;
      }
      if (
        isPlainRecord(first.external) &&
        typeof first.external.url === "string"
      ) {
        return first.external.url;
      }
      if (isPlainRecord(first.file) && typeof first.file.url === "string") {
        return first.file.url;
      }
      return null;
    }
    case "relation": {
      const rels = Array.isArray(prop.relation) ? prop.relation : [];
      return rels
        .map((r) =>
          isPlainRecord(r) && typeof r.id === "string" ? r.id : null,
        )
        .filter((v): v is string => v !== null);
    }
    default:
      return prop[propType] ?? null;
  }
}

function notionPageToRawRecord(page: Record<string, unknown>): RawRecordInput {
  const out: RawRecordInput = {};
  if (typeof page.id === "string") {
    out.source_id = page.id;
    out.legacy_notion_id = page.id;
  }
  if (typeof page.created_time === "string") {
    out.created_at = page.created_time;
  }
  if (typeof page.last_edited_time === "string") {
    out.updated_at = page.last_edited_time;
  }

  if (isPlainRecord(page.properties)) {
    for (const [key, propVal] of Object.entries(page.properties)) {
      const normalizedKey = normalizeHeaderKey(key);
      if (normalizedKey) {
        out[normalizedKey] = extractNotionPropertyValue(propVal);
      }
    }
  } else {
    for (const [key, val] of Object.entries(page)) {
      const normalizedKey = normalizeHeaderKey(key);
      if (normalizedKey && !(normalizedKey in out)) {
        out[normalizedKey] = val;
      }
    }
  }
  return out;
}

export function parseStructuredInput(
  source: EtlSourceFormat,
  content: string,
): RawInputDataset {
  if (source === "csv") {
    const csvRows = parseCsv(content);
    return {
      records: csvRows.map((row) => ({ ...row })),
      relationships: [],
    };
  }

  const parsed: unknown = JSON.parse(content);

  if (source === "notion") {
    if (isPlainRecord(parsed) && Array.isArray(parsed.results)) {
      const records = parsed.results
        .filter((item): item is Record<string, unknown> => isPlainRecord(item))
        .map((page) => notionPageToRawRecord(page));
      const relationships = Array.isArray(parsed.relationships)
        ? parsed.relationships.filter((r): r is RawRelationshipInput =>
            isPlainRecord(r),
          )
        : [];
      return { records, relationships };
    }
    if (Array.isArray(parsed)) {
      return {
        records: parsed
          .filter((item): item is Record<string, unknown> =>
            isPlainRecord(item),
          )
          .map((page) => notionPageToRawRecord(page)),
        relationships: [],
      };
    }
    throw new Error(
      "Notion JSON input must be an object with `results` array or an array of page objects",
    );
  }

  // source === "json"
  if (Array.isArray(parsed)) {
    return {
      records: parsed.filter((item): item is RawRecordInput =>
        isPlainRecord(item),
      ),
      relationships: [],
    };
  }

  if (!isPlainRecord(parsed)) {
    throw new Error("JSON input must be an array or structured dataset object");
  }

  const records: RawRecordInput[] = [];
  const pushTyped = (arr: unknown, kind: EntityKind) => {
    if (!Array.isArray(arr)) {
      return;
    }
    for (const item of arr) {
      if (isPlainRecord(item)) {
        records.push({
          ...item,
          entity_kind: item.entity_kind ?? kind,
        });
      }
    }
  };

  if (Array.isArray(parsed.records)) {
    for (const item of parsed.records) {
      if (isPlainRecord(item)) {
        records.push(item);
      }
    }
  }
  if (Array.isArray(parsed.entities)) {
    for (const item of parsed.entities) {
      if (isPlainRecord(item)) {
        records.push(item);
      }
    }
  }

  pushTyped(parsed.contexts, "context");
  pushTyped(parsed.participants, "participant");
  pushTyped(parsed.assets, "asset");
  pushTyped(parsed.tasks, "task");
  pushTyped(parsed.omc_entities, "distribution_channel");

  const relationships = Array.isArray(parsed.relationships)
    ? parsed.relationships.filter((r): r is RawRelationshipInput =>
        isPlainRecord(r),
      )
    : [];

  return { records, relationships };
}

// ---------------------------------------------------------------------------
// Date, Number, Enum & Live-Action Guard Normalizers
// ---------------------------------------------------------------------------

function normalizeToken(value: unknown): string {
  if (typeof value !== "string") {
    return "";
  }
  return value
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_")
    .replace(/[^a-z0-9_]/g, "");
}

function asNonEmptyString(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return null;
}

function asNullableNumber(value: unknown, fieldName: string): number | null {
  if (value === null || value === undefined || value === "") {
    return null;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new Error(
        `Invalid numeric value for ${fieldName}: ${String(value)}`,
      );
    }
    return value;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) {
      return null;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      throw new Error(`Invalid numeric value for ${fieldName}: "${value}"`);
    }
    return parsed;
  }
  throw new Error(`Invalid numeric value for ${fieldName}`);
}

function asNullableInteger(value: unknown, fieldName: string): number | null {
  const num = asNullableNumber(value, fieldName);
  if (num === null) {
    return null;
  }
  if (!Number.isInteger(num)) {
    throw new Error(
      `Expected integer for ${fieldName}, received ${String(num)}`,
    );
  }
  return num;
}

function asBoolean(value: unknown, defaultValue: boolean): boolean {
  if (value === null || value === undefined || value === "") {
    return defaultValue;
  }
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "string") {
    const norm = value.trim().toLowerCase();
    if (["true", "1", "yes", "y", "on"].includes(norm)) {
      return true;
    }
    if (["false", "0", "no", "n", "off"].includes(norm)) {
      return false;
    }
  }
  if (typeof value === "number") {
    return value !== 0;
  }
  throw new Error(`Invalid boolean value: ${String(value)}`);
}

export function normalizeTimestamp(
  value: unknown,
  fieldName = "timestamp",
): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (isPlainRecord(value) && "start" in value) {
    return normalizeTimestamp(value.start, fieldName);
  }
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      throw new Error(`Invalid Date object for ${fieldName}`);
    }
    return value.toISOString();
  }
  if (typeof value !== "string") {
    throw new Error(`Unsupported timestamp type for ${fieldName}`);
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  // Normalize YYYY/MM/DD or YYYY-MM-DD (without time) cleanly in UTC
  const dateOnlyMatch = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(trimmed);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);
    const dt = new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0));
    if (
      Number.isNaN(dt.getTime()) ||
      dt.getUTCFullYear() !== year ||
      dt.getUTCMonth() !== month - 1 ||
      dt.getUTCDate() !== day
    ) {
      throw new Error(`Invalid calendar date for ${fieldName}: "${value}"`);
    }
    return dt.toISOString();
  }

  // Handle "YYYY-MM-DD HH:mm(:ss)?" without explicit timezone as UTC
  const spaceDateTimeMatch =
    /^(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(trimmed);
  if (spaceDateTimeMatch) {
    const isoCandidate = `${spaceDateTimeMatch[1]}-${spaceDateTimeMatch[2]}-${spaceDateTimeMatch[3]}T${spaceDateTimeMatch[4]}:${spaceDateTimeMatch[5]}:${spaceDateTimeMatch[6] ?? "00"}Z`;
    const dt = new Date(isoCandidate);
    if (Number.isNaN(dt.getTime())) {
      throw new Error(`Invalid datetime for ${fieldName}: "${value}"`);
    }
    return dt.toISOString();
  }

  const parsedMs = Date.parse(trimmed);
  if (Number.isNaN(parsedMs)) {
    throw new Error(`Unparseable date/timestamp for ${fieldName}: "${value}"`);
  }
  return new Date(parsedMs).toISOString();
}

export function assertNoLiveActionConcepts(
  tokensToCheck: ReadonlyArray<string>,
  contextLabel: string,
): void {
  for (const raw of tokensToCheck) {
    const token = normalizeToken(raw);
    if (!token) {
      continue;
    }
    if (FORBIDDEN_LIVE_ACTION_CONCEPTS.has(token)) {
      throw new Error(
        `Forbidden live-action OMC concept "${raw}" detected in ${contextLabel}. Studio Lynmio realm only allows 3D animation virtual production concepts.`,
      );
    }
  }
}

function normalizeFromMap<T extends string>(
  value: unknown,
  allowed: readonly T[],
  aliases: Record<string, T>,
  label: string,
  fallback?: T,
): T {
  const raw = asNonEmptyString(value);
  if (!raw) {
    if (fallback !== undefined) {
      return fallback;
    }
    throw new Error(`Missing required enum value for ${label}`);
  }
  assertNoLiveActionConcepts([raw], label);
  const token = normalizeToken(raw);
  const allowedSet = new Set<string>(allowed);
  if (allowedSet.has(token)) {
    return token as T;
  }
  const mapped = aliases[token];
  if (mapped !== undefined) {
    return mapped;
  }
  throw new Error(`Unsupported ${label} value: "${raw}"`);
}

export function normalizeEntityKind(raw: RawRecordInput): EntityKind {
  const candidate = raw.entity_kind ?? raw.kind;
  if (asNonEmptyString(candidate)) {
    return normalizeFromMap(
      candidate,
      ENTITY_KINDS,
      {
        channel: "distribution_channel",
        distribution: "distribution_channel",
        dist_channel: "distribution_channel",
        person: "participant",
        user: "participant",
        member: "participant",
      },
      "entity_kind",
    );
  }
  if (asNonEmptyString(raw.channel_type) || asNonEmptyString(raw.platform)) {
    return "distribution_channel";
  }
  if (asNonEmptyString(raw.asset_type)) {
    return "asset";
  }
  if (
    asNonEmptyString(raw.task_functional_class) ||
    asNonEmptyString(raw.task_type)
  ) {
    return "task";
  }
  if (asNonEmptyString(raw.context_type)) {
    return "context";
  }
  if (asNonEmptyString(raw.participant_type)) {
    return "participant";
  }
  throw new Error(
    `Cannot infer entity_kind for record "${String(raw.code ?? raw.name ?? raw.source_id ?? "unknown")}"`,
  );
}

export function normalizeAssetType(value: unknown): AssetType {
  return normalizeFromMap(
    value,
    ASSET_TYPES,
    {
      char: "character",
      character_model: "character",
      env: "environment",
      stage_set: "environment",
      shader: "lookdev",
      material: "lookdev",
      tex: "texture",
      hair: "groom",
      fur: "groom",
      anim: "animation_clip",
      animation: "animation_clip",
      camera: "camera_rig",
      fx: "fx_cache",
      vfx_cache: "fx_cache",
      sim_cache: "fx_cache",
      render: "render_output",
      plate: "render_output",
      audio: "audio_stem",
      sound_stem: "audio_stem",
      package: "distribution_package",
      build: "distribution_package",
    },
    "AssetType",
  );
}

export function normalizeDccSoftware(value: unknown): DccSoftware | null {
  if (!asNonEmptyString(value)) {
    return null;
  }
  return normalizeFromMap<DccSoftware>(
    value,
    DCC_SOFTWARES,
    {
      ue: "unreal",
      ue5: "unreal",
      unreal_engine: "unreal",
      substance_painter: "substance",
      substance_3d: "substance",
      marvelous_designer: "marvelous",
      sidefx_houdini: "houdini",
      autodesk_maya: "maya",
    },
    "DccSoftware",
    "other",
  );
}

export function normalizeTaskFunctionalClass(
  value: unknown,
): TaskFunctionalClass {
  return normalizeFromMap(
    value,
    TASK_FUNCTIONAL_CLASSES,
    {
      model: "modeling",
      rig: "rigging",
      look_dev: "lookdev",
      shading: "lookdev",
      anim: "animation",
      mocap: "mocap_cleanup",
      light: "lighting",
      vfx: "fx",
      render: "rendering",
      comp: "compositing",
      dailies_review: "review",
      qa: "review",
      publish: "distribution",
      release: "distribution",
    },
    "TaskFunctionalClass",
  );
}

export const normalizeTaskType = normalizeTaskFunctionalClass;

export function normalizeTaskStructuralClass(
  value: unknown,
): TaskStructuralClass {
  if (
    value === undefined ||
    value === null ||
    value === "" ||
    value === "task"
  ) {
    return "abstract_task";
  }
  return normalizeFromMap(
    value,
    TASK_STRUCTURAL_CLASSES,
    {
      task: "abstract_task",
    },
    "TaskStructuralClass",
  );
}

export function normalizeTaskPriority(value: unknown): TaskPriority {
  if (value === null || value === undefined || value === "") {
    return null;
  }
  if (typeof value === "number" && Number.isInteger(value) && value >= 0) {
    return value;
  }
  const raw = asNonEmptyString(value);
  if (!raw) {
    return null;
  }
  const lower = raw.trim().toLowerCase();
  if (lower === "none" || lower === "null") {
    return null;
  }
  if (/^\d+$/.test(lower)) {
    return Number.parseInt(lower, 10);
  }
  const aliasMap: Record<string, number> = {
    urgent: 0,
    p0: 0,
    critical: 0,
    blocker: 0,
    high: 1,
    p1: 1,
    medium: 2,
    p2: 2,
    normal: 2,
    low: 3,
    p3: 3,
    minor: 3,
  };
  if (lower in aliasMap) {
    return aliasMap[lower]!;
  }
  throw new Error(`Unsupported TaskPriority: "${raw}"`);
}

export function normalizeContextType(value: unknown): ContextType {
  return normalizeFromMap(
    value,
    CONTEXT_TYPES,
    {
      proj: "project",
      ep: "episode",
      seq: "sequence",
      stage: "virtual_stage",
      led_stage: "virtual_stage",
      volume: "virtual_stage",
    },
    "ContextType",
  );
}

export function normalizeParticipantType(value: unknown): ParticipantType {
  return normalizeFromMap(
    value,
    PARTICIPANT_TYPES,
    {
      supervisor: "director",
      lead: "director",
      technical_director: "td",
      administrator: "admin",
      bot: "pipeline_tool",
      automation: "pipeline_tool",
      service: "pipeline_tool",
    },
    "ParticipantType",
  );
}

export function normalizeRoleTier(value: unknown): RoleTier {
  return normalizeFromMap(
    value,
    ROLE_TIERS,
    {
      anon: "studio_anon",
      anonymous: "studio_anon",
      artist: "studio_artist",
      td: "studio_artist",
      director: "studio_director",
      supervisor: "studio_director",
      admin: "studio_admin",
    },
    "RoleTier",
    "studio_artist",
  );
}

export function normalizeChannelType(value: unknown): ChannelType {
  return normalizeFromMap(
    value,
    CHANNEL_TYPES,
    {
      appstore: "app_store",
      store: "app_store",
      portal: "web_portal",
      web: "web_portal",
      streaming: "streaming_platform",
      ott: "streaming_platform",
      social: "social_video",
      video: "social_video",
      review: "internal_review",
      review_portal: "internal_review",
      registry: "package_registry",
    },
    "ChannelType",
  );
}

export function normalizeStatus(kind: EntityKind, value: unknown): string {
  switch (kind) {
    case "asset":
      return normalizeFromMap(
        value,
        ASSET_STATUSES,
        {
          wip: "in_progress",
          active: "in_progress",
          review: "in_review",
          pending_review: "in_review",
          final: "approved",
          live: "published",
          released: "published",
        },
        "AssetStatus",
        "draft",
      );
    case "task":
      return normalizeFromMap(
        value,
        TASK_STATUSES,
        {
          not_started: "todo",
          backlog: "todo",
          open: "todo",
          wip: "in_progress",
          doing: "in_progress",
          active: "in_progress",
          on_hold: "blocked",
          review: "in_review",
          pending_review: "in_review",
          completed: "done",
          complete: "done",
          closed: "done",
          canceled: "cancelled",
        },
        "TaskStatus",
        "todo",
      );
    case "context":
      return normalizeFromMap(
        value,
        CONTEXT_STATUSES,
        {
          draft: "planned",
          todo: "planned",
          in_progress: "active",
          live: "active",
          done: "completed",
          complete: "completed",
        },
        "ContextStatus",
        "planned",
      );
    case "distribution_channel":
      return normalizeFromMap(
        value,
        DISTRIBUTION_STATUSES,
        {
          draft: "planned",
          in_review: "submitted",
          pending: "submitted",
          published: "live",
          active: "live",
          released: "live",
          retired: "deprecated",
        },
        "DistributionStatus",
        "planned",
      );
    case "participant":
      return normalizeFromMap(
        value,
        PARTICIPANT_STATUSES,
        {
          enabled: "active",
          disabled: "inactive",
        },
        "ParticipantStatus",
        "active",
      );
  }
}

export function normalizeRelationshipType(value: unknown): RelationshipType {
  const raw = asNonEmptyString(value);
  if (!raw) {
    throw new Error("Missing relationship_type");
  }
  const upper = raw
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
  if ((RELATIONSHIP_TYPES as readonly string[]).includes(upper)) {
    return upper as RelationshipType;
  }
  throw new Error(`Unsupported RelationshipType: "${raw}"`);
}

function slugifyCode(raw: string): string {
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "UNNAMED";
}

function parseCustomAttrsInput(value: unknown): Record<string, unknown> {
  if (value === null || value === undefined || value === "") {
    return {};
  }
  if (typeof value === "string") {
    const parsed: unknown = JSON.parse(value);
    if (!isPlainRecord(parsed)) {
      throw new Error("custom_attrs JSON string must parse to an object");
    }
    return parsed;
  }
  if (isPlainRecord(value)) {
    return { ...value };
  }
  throw new Error("custom_attrs must be a JSON object");
}

function normalizeCustomAttrsForKind(
  kind: EntityKind,
  subtype: string,
  raw: RawRecordInput,
): Record<string, unknown> {
  const input = parseCustomAttrsInput(raw.custom_attrs);

  // Merge well-known flattened columns from CSV/Notion exports
  if (kind === "distribution_channel") {
    if (
      input.release_cadence === undefined &&
      asNonEmptyString(raw.release_cadence)
    ) {
      input.release_cadence = normalizeToken(raw.release_cadence);
    }
    if (
      input.is_public_listing === undefined &&
      raw.is_public_listing !== undefined &&
      raw.is_public_listing !== ""
    ) {
      input.is_public_listing = asBoolean(raw.is_public_listing, false);
    }
    if (
      input.legacy_notion_id === undefined &&
      asNonEmptyString(raw.legacy_notion_id ?? raw.notion_id)
    ) {
      input.legacy_notion_id = asNonEmptyString(
        raw.legacy_notion_id ?? raw.notion_id,
      );
    }
  } else if (kind === "task") {
    if (
      input.pipeline_step === undefined &&
      asNonEmptyString(raw.pipeline_step)
    ) {
      input.pipeline_step = asNonEmptyString(raw.pipeline_step);
    }
    if (
      input.review_notes === undefined &&
      asNonEmptyString(raw.review_notes)
    ) {
      input.review_notes = asNonEmptyString(raw.review_notes);
    }
    if (
      input.requires_td_signoff === undefined &&
      raw.requires_td_signoff !== undefined &&
      raw.requires_td_signoff !== ""
    ) {
      input.requires_td_signoff = asBoolean(raw.requires_td_signoff, false);
    }
  }

  // Enforce Section 2.4 allowed keys and no live-action keys
  assertNoLiveActionConcepts(
    Object.keys(input),
    `${kind}:${subtype} custom_attrs`,
  );

  const allowedKeys = getAllowedCustomAttrKeys(kind, subtype);
  const filtered: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    if (v === undefined || v === null || v === "") {
      continue;
    }
    if (allowedKeys.has(k)) {
      filtered[k] = v;
    }
  }
  return filtered;
}

function getAllowedCustomAttrKeys(
  kind: EntityKind,
  subtype: string,
): Set<string> {
  if (kind === "asset") {
    switch (subtype) {
      case "character":
      case "prop":
      case "environment":
        return new Set([
          "poly_budget",
          "lod_count",
          "rig_ready",
          "usd_prim_path",
        ]);
      case "rig":
        return new Set(["control_count", "solver_type"]);
      case "lookdev":
      case "texture":
        return new Set(["renderer", "color_space", "udim_count", "resolution"]);
      case "groom":
        return new Set(["strand_count", "solver"]);
      case "animation_clip":
      case "fx_cache":
      case "render_output":
        return new Set([
          "fps",
          "frame_start",
          "frame_end",
          "cache_format",
          "aov_passes",
        ]);
      case "camera_rig":
        return new Set(["focal_length_mm", "sensor_width_mm", "f_stop"]);
      case "audio_stem":
        return new Set(["sample_rate", "channels", "lufs"]);
      case "distribution_package":
        return new Set(["release_version", "checksum_verified"]);
      default:
        return new Set();
    }
  }
  if (kind === "context") {
    if (subtype === "virtual_stage") {
      return new Set([
        "engine_version",
        "led_wall_resolution",
        "color_pipeline",
      ]);
    }
    return new Set(["aspect_ratio", "deliverable_format"]);
  }
  if (kind === "task") {
    return new Set(["pipeline_step", "review_notes", "requires_td_signoff"]);
  }
  if (kind === "distribution_channel") {
    return new Set([
      "release_cadence",
      "is_public_listing",
      "legacy_notion_id",
    ]);
  }
  return new Set();
}

// ---------------------------------------------------------------------------
// Record Normalization & Reference Resolution
// ---------------------------------------------------------------------------

export interface NormalizedDataset {
  records: NormalizedRecord[];
  relationships: NormalizedRelationship[];
}

export function normalizeRecords(
  dataset: RawInputDataset,
  namespace: string = DEFAULT_ETL_NAMESPACE,
): NormalizedDataset {
  const validNamespace = assertValidUuid(namespace, "ETL namespace");

  // First pass: map source_id -> deterministic UUIDv5 by kind (and global lookup)
  const idByKindAndSource = new Map<string, string>();
  const idBySourceOnly = new Map<string, string[]>();

  const staged = dataset.records.map((raw, index) => {
    const entityKind = normalizeEntityKind(raw);
    const sourceId =
      asNonEmptyString(raw.source_id) ??
      asNonEmptyString(raw.notion_id) ??
      asNonEmptyString(raw.id) ??
      asNonEmptyString(raw.code) ??
      `row-${index + 1}`;
    const id = generateUuidV5(validNamespace, `${entityKind}:${sourceId}`);

    idByKindAndSource.set(`${entityKind}:${sourceId}`, id);
    const existingList = idBySourceOnly.get(sourceId) ?? [];
    existingList.push(id);
    idBySourceOnly.set(sourceId, existingList);

    return { raw, entityKind, sourceId, id };
  });

  const resolveRef = (
    explicitUuid: unknown,
    sourceRef: unknown,
    expectedKind?: EntityKind,
  ): string | null => {
    const uuidStr = asNonEmptyString(explicitUuid);
    if (uuidStr) {
      if (UUID_REGEX.test(uuidStr)) {
        return uuidStr.toLowerCase();
      }
      // Allow referencing by source_id even inside *_id fields in offline fixtures
      if (expectedKind) {
        const found = idByKindAndSource.get(`${expectedKind}:${uuidStr}`);
        if (found) {
          return found;
        }
        return generateUuidV5(validNamespace, `${expectedKind}:${uuidStr}`);
      }
      const matches = idBySourceOnly.get(uuidStr);
      if (matches && matches.length === 1 && matches[0]) {
        return matches[0];
      }
    }

    const refStr = asNonEmptyString(sourceRef);
    if (!refStr) {
      return null;
    }
    if (UUID_REGEX.test(refStr)) {
      return refStr.toLowerCase();
    }
    if (expectedKind) {
      const found = idByKindAndSource.get(`${expectedKind}:${refStr}`);
      if (found) {
        return found;
      }
      return generateUuidV5(validNamespace, `${expectedKind}:${refStr}`);
    }
    const matches = idBySourceOnly.get(refStr);
    if (matches && matches.length === 1 && matches[0]) {
      return matches[0];
    }
    return null;
  };

  const normalizedRecords: NormalizedRecord[] = staged.map(
    ({ raw, entityKind, sourceId, id }) => {
      const name =
        asNonEmptyString(raw.name) ??
        asNonEmptyString(raw.title) ??
        asNonEmptyString(raw.code) ??
        sourceId;
      const code = slugifyCode(asNonEmptyString(raw.code) ?? name);
      const description = asNonEmptyString(raw.description) ?? "";
      const status = normalizeStatus(entityKind, raw.status);
      const createdBy = asNonEmptyString(raw.created_by) ?? "system:etl";
      const createdAt = normalizeTimestamp(raw.created_at, "created_at");
      const updatedAt = normalizeTimestamp(raw.updated_at, "updated_at");
      const pendingMediaUrl =
        asNonEmptyString(raw.media_url) ??
        asNonEmptyString(raw.icon_url) ??
        asNonEmptyString(raw.attachment_url);

      assertNoLiveActionConcepts([code, name], `${entityKind}:${sourceId}`);

      const base: NormalizedEntityBase = {
        id,
        sourceId,
        entityKind,
        code,
        name,
        description,
        status,
        customAttrs: {},
        createdBy,
        createdAt,
        updatedAt,
        pendingMediaUrl,
      };

      switch (entityKind) {
        case "context": {
          const contextType = normalizeContextType(raw.context_type);
          const customAttrs = normalizeCustomAttrsForKind(
            "context",
            contextType,
            raw,
          );
          return {
            ...base,
            entityKind: "context",
            contextType,
            parentContextId: resolveRef(
              raw.parent_context_id,
              raw.parent_context_source_id,
              "context",
            ),
            frameStart: asNullableInteger(raw.frame_start, "frame_start"),
            frameEnd: asNullableInteger(raw.frame_end, "frame_end"),
            fps: asNullableNumber(raw.fps, "fps"),
            customAttrs,
          };
        }
        case "participant": {
          const participantType = normalizeParticipantType(
            raw.participant_type,
          );
          const customAttrs = normalizeCustomAttrsForKind(
            "participant",
            participantType,
            raw,
          );
          return {
            ...base,
            entityKind: "participant",
            participantType,
            oidcSub: asNonEmptyString(raw.oidc_sub),
            roleTier: normalizeRoleTier(raw.role_tier),
            email: asNonEmptyString(raw.email),
            department: asNonEmptyString(raw.department),
            isActive: asBoolean(raw.is_active, status === "active"),
            customAttrs,
          };
        }
        case "asset": {
          const assetType = normalizeAssetType(raw.asset_type);
          const customAttrs = normalizeCustomAttrsForKind(
            "asset",
            assetType,
            raw,
          );
          return {
            ...base,
            entityKind: "asset",
            assetType,
            versionLabel: asNonEmptyString(raw.version_label) ?? "v001",
            dccSoftware: normalizeDccSoftware(raw.dcc_software),
            usdPath: asNonEmptyString(raw.usd_path),
            r2ObjectKey: asNonEmptyString(raw.r2_object_key),
            mimeType: asNonEmptyString(raw.mime_type),
            byteSize: asNullableInteger(raw.byte_size, "byte_size"),
            checksumSha256: asNonEmptyString(raw.checksum_sha256),
            contextId: resolveRef(
              raw.context_id,
              raw.context_source_id,
              "context",
            ),
            customAttrs,
          };
        }
        case "task": {
          const rawFunctional = raw.task_functional_class ?? raw.task_type;
          const taskFunctionalClass =
            normalizeTaskFunctionalClass(rawFunctional);
          const rawStructural = raw.task_structural_class ?? raw.task_kind;
          const taskStructuralClass =
            normalizeTaskStructuralClass(rawStructural);
          const customAttrs = normalizeCustomAttrsForKind(
            "task",
            taskFunctionalClass,
            raw,
          );
          const startAt = normalizeTimestamp(raw.start_at, "start_at");
          const dueAt = normalizeTimestamp(raw.due_at, "due_at");
          if (startAt && dueAt && Date.parse(startAt) > Date.parse(dueAt)) {
            throw new Error(
              `Task "${sourceId}" violates start_at <= due_at (${startAt} > ${dueAt})`,
            );
          }
          return {
            ...base,
            entityKind: "task",
            taskFunctionalClass,
            taskStructuralClass,
            taskType: taskFunctionalClass,
            serviceConnectorType: asNonEmptyString(raw.service_connector_type)
              ? normalizeToken(raw.service_connector_type)
              : null,
            priority: normalizeTaskPriority(raw.priority),
            assigneeId: resolveRef(
              raw.actual_owner_id,
              raw.assignee_source_id,
              "participant",
            ),
            contextId: resolveRef(
              raw.context_id,
              raw.context_source_id,
              "context",
            ),
            startAt,
            dueAt,
            estimatedHours: asNullableNumber(
              raw.estimated_hours,
              "estimated_hours",
            ),
            actualHours: asNullableNumber(raw.actual_hours, "actual_hours"),
            frameRange: asNonEmptyString(raw.frame_range),
            customAttrs,
          };
        }
        case "distribution_channel": {
          const channelType = normalizeChannelType(raw.channel_type);
          const customAttrs = normalizeCustomAttrsForKind(
            "distribution_channel",
            channelType,
            raw,
          );
          return {
            ...base,
            entityKind: "distribution_channel",
            channelType,
            platform: asNonEmptyString(raw.platform) ?? name,
            channelUrl: asNonEmptyString(raw.channel_url),
            targetRegion: asNonEmptyString(raw.target_region),
            ownerId: resolveRef(
              raw.owner_id,
              raw.owner_source_id,
              "participant",
            ),
            customAttrs,
          };
        }
        default: {
          const exhaustive: never = entityKind;
          throw new Error(`Unsupported entityKind: ${String(exhaustive)}`);
        }
      }
    },
  );

  const relationships: NormalizedRelationship[] = dataset.relationships.map(
    (rel) => {
      const sourceKind = asNonEmptyString(rel.source_kind)
        ? normalizeEntityKind({ entity_kind: rel.source_kind })
        : undefined;
      const targetKind = asNonEmptyString(rel.target_kind)
        ? normalizeEntityKind({ entity_kind: rel.target_kind })
        : undefined;

      const sourceId = resolveRef(rel.source_id, rel.source_id, sourceKind);
      const targetId = resolveRef(rel.target_id, rel.target_id, targetKind);
      if (!sourceId || !targetId) {
        throw new Error(
          `Unable to resolve relationship endpoints: source=${String(rel.source_id)}, target=${String(rel.target_id)}`,
        );
      }
      if (sourceId === targetId) {
        throw new Error(
          `Self-referential relationship rejected (source_id === target_id === ${sourceId})`,
        );
      }
      const relationshipType = normalizeRelationshipType(rel.relationship_type);
      const id = generateUuidV5(
        validNamespace,
        `relationship:${sourceId}:${targetId}:${relationshipType}`,
      );
      const metadata = isPlainRecord(rel.metadata) ? { ...rel.metadata } : {};
      const createdBy = asNonEmptyString(rel.created_by) ?? "system:etl";
      return {
        id,
        sourceId,
        targetId,
        relationshipType,
        metadata,
        createdBy,
      };
    },
  );

  return {
    records: sortTopologically(normalizedRecords),
    relationships,
  };
}

function sortTopologically(records: NormalizedRecord[]): NormalizedRecord[] {
  const contexts = records.filter(
    (r): r is NormalizedContextRecord => r.entityKind === "context",
  );
  const contextById = new Map(contexts.map((c) => [c.id, c]));
  const orderedContexts: NormalizedContextRecord[] = [];
  const visited = new Set<string>();
  const visiting = new Set<string>();

  const visitContext = (ctx: NormalizedContextRecord) => {
    if (visited.has(ctx.id)) {
      return;
    }
    if (visiting.has(ctx.id)) {
      throw new Error(
        `Cycle detected in context parent_context_id at ${ctx.id}`,
      );
    }
    visiting.add(ctx.id);
    if (ctx.parentContextId) {
      const parent = contextById.get(ctx.parentContextId);
      if (parent) {
        visitContext(parent);
      }
    }
    visiting.delete(ctx.id);
    visited.add(ctx.id);
    orderedContexts.push(ctx);
  };

  for (const ctx of contexts) {
    visitContext(ctx);
  }

  const participants = records.filter((r) => r.entityKind === "participant");
  const assets = records.filter((r) => r.entityKind === "asset");
  const tasks = records.filter((r) => r.entityKind === "task");
  const channels = records.filter(
    (r) => r.entityKind === "distribution_channel",
  );

  return [
    ...orderedContexts,
    ...participants,
    ...assets,
    ...tasks,
    ...channels,
  ];
}

// ---------------------------------------------------------------------------
// entities.code UNIQUE Collision Resolution
// ---------------------------------------------------------------------------

export function resolveCodeCollisions(
  records: ReadonlyArray<NormalizedRecord>,
  existingDbRows: ReadonlyArray<{ id: string; code: string }> = [],
): {
  records: NormalizedRecord[];
  collisions: CodeCollisionWarning[];
} {
  const claimedCodeOwner = new Map<string, string>();
  const dbRowIds = new Set<string>();

  for (const row of existingDbRows) {
    claimedCodeOwner.set(row.code, row.id);
    dbRowIds.add(row.id);
  }

  const collisions: CodeCollisionWarning[] = [];
  const resolved: NormalizedRecord[] = [];

  for (const record of records) {
    const existingOwner = claimedCodeOwner.get(record.code);
    if (existingOwner !== undefined && existingOwner !== record.id) {
      const shortHex = record.id.replace(/-/g, "").slice(0, 8);
      let candidate = `${record.code}__${shortHex}`;
      let suffixCounter = 2;
      while (
        claimedCodeOwner.has(candidate) &&
        claimedCodeOwner.get(candidate) !== record.id
      ) {
        candidate = `${record.code}__${shortHex}_${suffixCounter}`;
        suffixCounter += 1;
      }

      collisions.push({
        entityId: record.id,
        entityKind: record.entityKind,
        sourceId: record.sourceId,
        originalCode: record.code,
        resolvedCode: candidate,
        conflictingEntityId: existingOwner,
        reason: dbRowIds.has(existingOwner) ? "existing_db" : "intra_batch",
      });

      claimedCodeOwner.set(candidate, record.id);
      resolved.push({
        ...record,
        code: candidate,
      });
    } else {
      claimedCodeOwner.set(record.code, record.id);
      resolved.push(record);
    }
  }

  return { records: resolved, collisions };
}

// ---------------------------------------------------------------------------
// MediaTransferAdapter (noop & r2)
// ---------------------------------------------------------------------------

function extractFilenameFromUrl(sourceUrl: string): string {
  try {
    const parsed = new URL(sourceUrl);
    const base = posix.basename(parsed.pathname);
    const sanitized = base.replace(/[^a-zA-Z0-9._-]+/g, "_");
    return sanitized && sanitized !== "." && sanitized !== ".."
      ? sanitized
      : "media.bin";
  } catch {
    const base = posix.basename(sourceUrl);
    const sanitized = base.replace(/[^a-zA-Z0-9._-]+/g, "_");
    return sanitized && sanitized !== "." && sanitized !== ".."
      ? sanitized
      : "media.bin";
  }
}

export function buildLegacyMediaObjectKey(
  entityId: string,
  sourceUrl: string,
): string {
  const filename = extractFilenameFromUrl(sourceUrl);
  return `assets/legacy/${entityId}/${filename}`;
}

export class NoopMediaTransferAdapter implements MediaTransferAdapter {
  readonly mode = "noop" as const;

  async transfer(params: {
    entityId: string;
    sourceUrl: string;
    mimeType?: string | null;
  }): Promise<MediaTransferResult> {
    const objectKey = buildLegacyMediaObjectKey(
      params.entityId,
      params.sourceUrl,
    );
    return {
      entityId: params.entityId,
      sourceUrl: params.sourceUrl,
      objectKey,
      mode: "noop",
      status: "rewritten",
      mimeType: params.mimeType ?? null,
      byteSize: null,
      checksumSha256: null,
    };
  }
}

export interface R2ClientLike {
  send(command: PutObjectCommand): Promise<unknown>;
}

export interface R2MediaAdapterConfig {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  region?: string;
  client?: R2ClientLike;
  fetcher?: typeof fetch;
}

export class R2MediaTransferAdapter implements MediaTransferAdapter {
  readonly mode = "r2" as const;
  private readonly bucket: string;
  private readonly client: R2ClientLike;
  private readonly fetcher: typeof fetch;

  constructor(config: R2MediaAdapterConfig) {
    this.bucket = config.bucket;
    this.fetcher = config.fetcher ?? fetch;
    this.client =
      config.client ??
      new S3Client({
        region: config.region ?? "auto",
        endpoint: config.endpoint,
        credentials: {
          accessKeyId: config.accessKeyId,
          secretAccessKey: config.secretAccessKey,
        },
        forcePathStyle: true,
      });
  }

  static fromEnv(
    env: Record<string, string | undefined> = process.env,
  ): R2MediaTransferAdapter {
    const endpoint = env.R2_ENDPOINT?.trim();
    const bucket = env.R2_BUCKET?.trim();
    const accessKeyId = env.R2_ACCESS_KEY_ID?.trim();
    const secretAccessKey = env.R2_SECRET_ACCESS_KEY?.trim();
    if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
      throw new Error(
        "Missing R2 configuration (R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY) required for --media-mode r2",
      );
    }
    return new R2MediaTransferAdapter({
      endpoint,
      bucket,
      accessKeyId,
      secretAccessKey,
      ...(env.R2_REGION ? { region: env.R2_REGION } : {}),
    });
  }

  async transfer(params: {
    entityId: string;
    sourceUrl: string;
    mimeType?: string | null;
  }): Promise<MediaTransferResult> {
    const response = await this.fetcher(params.sourceUrl);
    if (!response.ok) {
      throw new Error(
        `Failed to download legacy media "${params.sourceUrl}": HTTP ${response.status}`,
      );
    }
    const arrayBuffer = await response.arrayBuffer();
    const body = Buffer.from(arrayBuffer);
    const checksumSha256 = createHash("sha256").update(body).digest("hex");
    const mimeType =
      params.mimeType ??
      response.headers.get("content-type")?.split(";")[0]?.trim() ??
      "application/octet-stream";
    const objectKey = buildLegacyMediaObjectKey(
      params.entityId,
      params.sourceUrl,
    );

    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: objectKey,
        Body: body,
        ContentType: mimeType,
      }),
    );

    return {
      entityId: params.entityId,
      sourceUrl: params.sourceUrl,
      objectKey,
      mode: "r2",
      status: "uploaded",
      mimeType,
      byteSize: body.byteLength,
      checksumSha256,
    };
  }
}

// ---------------------------------------------------------------------------
// FK Integrity Verification
// ---------------------------------------------------------------------------

export function checkFkIntegrity(
  records: ReadonlyArray<NormalizedRecord>,
  relationships: ReadonlyArray<NormalizedRelationship>,
  knownExistingEntityIds: ReadonlySet<string> = new Set(),
): FkIntegrityReport {
  const batchAllIds = new Set(records.map((r) => r.id));
  const batchContextIds = new Set(
    records.filter((r) => r.entityKind === "context").map((r) => r.id),
  );
  const batchParticipantIds = new Set(
    records.filter((r) => r.entityKind === "participant").map((r) => r.id),
  );

  const hasEntity = (id: string) =>
    batchAllIds.has(id) || knownExistingEntityIds.has(id);
  const hasContext = (id: string) =>
    batchContextIds.has(id) || knownExistingEntityIds.has(id);
  const hasParticipant = (id: string) =>
    batchParticipantIds.has(id) || knownExistingEntityIds.has(id);

  let checkedReferences = 0;
  const errors: string[] = [];

  for (const record of records) {
    if (record.entityKind === "context" && record.parentContextId) {
      checkedReferences += 1;
      if (!hasContext(record.parentContextId)) {
        errors.push(
          `context ${record.id} (${record.code}) has dangling parent_context_id ${record.parentContextId}`,
        );
      }
    } else if (record.entityKind === "asset" && record.contextId) {
      checkedReferences += 1;
      if (!hasContext(record.contextId)) {
        errors.push(
          `asset ${record.id} (${record.code}) has dangling context_id ${record.contextId}`,
        );
      }
    } else if (record.entityKind === "task") {
      if (record.contextId) {
        checkedReferences += 1;
        if (!hasContext(record.contextId)) {
          errors.push(
            `task ${record.id} (${record.code}) has dangling context_id ${record.contextId}`,
          );
        }
      }
      if (record.assigneeId) {
        checkedReferences += 1;
        if (!hasParticipant(record.assigneeId)) {
          errors.push(
            `task ${record.id} (${record.code}) has dangling actual_owner_id ${record.assigneeId}`,
          );
        }
      }
    } else if (record.entityKind === "distribution_channel" && record.ownerId) {
      checkedReferences += 1;
      if (!hasParticipant(record.ownerId)) {
        errors.push(
          `distribution_channel ${record.id} (${record.code}) has dangling owner_id ${record.ownerId}`,
        );
      }
    }
  }

  for (const rel of relationships) {
    checkedReferences += 2;
    if (!hasEntity(rel.sourceId)) {
      errors.push(
        `relationship ${rel.id} (${rel.relationshipType}) has dangling source_id ${rel.sourceId}`,
      );
    }
    if (!hasEntity(rel.targetId)) {
      errors.push(
        `relationship ${rel.id} (${rel.relationshipType}) has dangling target_id ${rel.targetId}`,
      );
    }
  }

  return {
    checkedReferences,
    danglingRefs: errors.length,
    errors,
  };
}

// ---------------------------------------------------------------------------
// PostgreSQL Executor & Privileged Topological Upsert Transaction
// ---------------------------------------------------------------------------

export async function createPgDbExecutor(
  databaseUrl: string,
): Promise<DbExecutor> {
  const pool = new Pool({ connectionString: databaseUrl });
  const client = await pool.connect();
  return {
    query: async <Row extends Record<string, unknown>>(
      sql: string,
      params?: ReadonlyArray<unknown>,
    ): Promise<DbQueryResult<Row>> => {
      const result = await client.query<Row>(
        sql,
        params ? [...params] : undefined,
      );
      return {
        rows: result.rows,
        rowCount: result.rowCount,
      };
    },
    close: async () => {
      client.release();
      await pool.end();
    },
  };
}

const ENTITY_TYPE_IRIS: Record<EntityKind, string> = {
  context: "https://movielabs.com/omc/rdf/schema/v2.8#Context",
  participant: "https://movielabs.com/omc/rdf/schema/v2.8#Participant",
  asset: "https://movielabs.com/omc/rdf/schema/v2.8#Asset",
  task: "https://movielabs.com/omc/rdf/schema/v2.8#Task",
  distribution_channel: "https://movielabs.com/omc/rdf/schema/v2.8#Entity",
};

const RELATIONSHIP_PREDICATE_IRIS: Record<RelationshipType, string> = {
  IN_CONTEXT: "https://movielabs.com/omc/rdf/schema/v2.8#hasContext",
  PART_OF: "https://movielabs.com/omc/rdf/schema/v2.8#isAssetComponentOf",
  INSTANCE_OF: "http://www.w3.org/1999/02/22-rdf-syntax-ns#type",
  DERIVED_FROM: "https://movielabs.com/omc/rdf/schema/v2.8#isDerivationOf",
  DEPENDS_ON: "https://lynmio.com/ontology/dependsOn",
  ASSIGNED_TO: "https://lynmio.com/ontology/assignedTo",
  INPUT_TO: "http://www.w3.org/ns/prov#used",
  OUTPUT_OF: "http://www.w3.org/ns/prov#wasGeneratedBy",
  DELIVERED_TO: "https://lynmio.com/ontology/deliveredTo",
};

async function upsertBaseEntity(
  db: DbExecutor,
  record: NormalizedRecord,
): Promise<void> {
  const dbEntityKind =
    record.entityKind === "distribution_channel"
      ? "omc_entity"
      : record.entityKind;
  await db.query(
    `INSERT INTO omc_core.entities (
       id, entity_kind, entity_type, code, name, description, custom_data, created_by
     )
     VALUES ($1::uuid, $2, $3, $4, $5, $6, $7::jsonb, $8)
     ON CONFLICT (id) DO UPDATE SET
       entity_kind = EXCLUDED.entity_kind,
       entity_type = EXCLUDED.entity_type,
       code = EXCLUDED.code,
       name = EXCLUDED.name,
       description = EXCLUDED.description,
       custom_data = EXCLUDED.custom_data,
       updated_at = now(),
       deleted_at = NULL`,
    [
      record.id,
      dbEntityKind,
      ENTITY_TYPE_IRIS[record.entityKind],
      record.code,
      record.name,
      record.description,
      JSON.stringify(record.customAttrs),
      record.createdBy,
    ],
  );
}

async function upsertSubtypeRecord(
  db: DbExecutor,
  record: NormalizedRecord,
): Promise<void> {
  switch (record.entityKind) {
    case "context":
      await db.query(
        `INSERT INTO omc_core.contexts (
           entity_id, entity_kind
         )
         VALUES ($1::uuid, 'context')
         ON CONFLICT (entity_id) DO NOTHING`,
        [record.id],
      );
      if (record.parentContextId) {
        await db.query(
          `INSERT INTO omc_core.relationships (
             source_id, target_id, predicate_iri, metadata, created_by
           )
           VALUES ($1::uuid, $2::uuid, 'https://movielabs.com/omc/rdf/schema/v2.8#hasContextComponent', '{}'::jsonb, $3)
           ON CONFLICT (source_id, target_id, predicate_iri) DO NOTHING`,
          [record.parentContextId, record.id, record.createdBy],
        );
      }
      break;
    case "participant":
      await db.query(
        `INSERT INTO omc_core.participants (
           entity_id, entity_kind, oidc_sub, role_tier, email, is_active
         )
         VALUES ($1::uuid, 'participant', $2, $3, $4, $5::boolean)
         ON CONFLICT (entity_id) DO UPDATE SET
           oidc_sub = EXCLUDED.oidc_sub,
           role_tier = EXCLUDED.role_tier,
           email = EXCLUDED.email,
           is_active = EXCLUDED.is_active`,
        [
          record.id,
          record.oidcSub,
          record.roleTier,
          record.email,
          record.isActive,
        ],
      );
      break;
    case "asset":
      await db.query(
        `INSERT INTO omc_core.assets (
           entity_id, entity_kind, r2_object_key
         )
         VALUES ($1::uuid, 'asset', $2)
         ON CONFLICT (entity_id) DO UPDATE SET
           r2_object_key = EXCLUDED.r2_object_key`,
        [record.id, record.r2ObjectKey],
      );
      if (record.contextId) {
        await db.query(
          `INSERT INTO omc_core.relationships (
             source_id, target_id, predicate_iri, metadata, created_by
           )
           VALUES ($1::uuid, $2::uuid, 'https://movielabs.com/omc/rdf/schema/v2.8#hasContext', '{}'::jsonb, $3)
           ON CONFLICT (source_id, target_id, predicate_iri) DO NOTHING`,
          [record.id, record.contextId, record.createdBy],
        );
      }
      break;
    case "task":
      await db.query(
        `INSERT INTO omc_core.tasks (
           entity_id, entity_kind, has_task_functional_class, has_task_type, has_service_task_implementation, priority, actual_owner_id,
           start_at, due_at, estimated_hours, actual_hours, frame_range
         )
         VALUES (
           $1::uuid, 'task',
           omc_core.task_functional_class_to_iri($2),
           COALESCE(omc_core.task_type_to_iri($3), 'https://lynmio.com/ontology/abstract_task'),
           omc_core.service_task_impl_to_iri($4),
           $5, $6::uuid, $7::timestamptz, $8::timestamptz, $9::numeric, $10::numeric, $11
         )
         ON CONFLICT (entity_id) DO UPDATE SET
           has_task_functional_class = EXCLUDED.has_task_functional_class,
           has_task_type = EXCLUDED.has_task_type,
           has_service_task_implementation = EXCLUDED.has_service_task_implementation,
           priority = EXCLUDED.priority,
           actual_owner_id = EXCLUDED.actual_owner_id,
           start_at = EXCLUDED.start_at,
           due_at = EXCLUDED.due_at,
           estimated_hours = EXCLUDED.estimated_hours,
           actual_hours = EXCLUDED.actual_hours,
           frame_range = EXCLUDED.frame_range`,
        [
          record.id,
          record.taskFunctionalClass,
          record.taskStructuralClass,
          record.serviceConnectorType ?? null,
          record.priority,
          record.assigneeId,
          record.startAt,
          record.dueAt,
          record.estimatedHours,
          record.actualHours,
          record.frameRange,
        ],
      );
      if (record.contextId) {
        await db.query(
          `INSERT INTO omc_core.relationships (
             source_id, target_id, predicate_iri, metadata, created_by
           )
           VALUES ($1::uuid, $2::uuid, 'https://movielabs.com/omc/rdf/schema/v2.8#hasContext', '{}'::jsonb, $3)
           ON CONFLICT (source_id, target_id, predicate_iri) DO NOTHING`,
          [record.id, record.contextId, record.createdBy],
        );
      }
      break;
    case "distribution_channel":
      // Stored as omc_entity in omc_core.entities; no separate subtype table.
      break;
  }
}

// ---------------------------------------------------------------------------
// Main ETL Pipeline Runner
// ---------------------------------------------------------------------------

export async function runEtlImport(
  options: RunEtlOptions,
  deps: RunEtlDependencies = {},
): Promise<EtlReport> {
  const startedAt = new Date().toISOString();
  const namespace = assertValidUuid(
    options.namespace ?? DEFAULT_ETL_NAMESPACE,
    "ETL namespace",
  );
  const dryRun = options.dryRun ?? false;
  const mediaMode: MediaMode = options.mediaMode ?? "noop";

  const readText =
    deps.readTextFile ?? ((filePath: string) => readFile(filePath, "utf8"));
  const writeText =
    deps.writeTextFile ??
    (async (filePath: string, content: string) => {
      await mkdir(dirname(filePath), { recursive: true });
      await writeFile(filePath, content, "utf8");
    });

  const rawContent = await readText(options.inputPath);
  const rawDataset = parseStructuredInput(options.source, rawContent);
  const normalized = normalizeRecords(rawDataset, namespace);

  // Resolve media transfers (in dry-run mode, force noop planning so zero network/R2 mutations occur)
  const effectiveMediaAdapter: MediaTransferAdapter =
    deps.mediaAdapter ??
    (dryRun || mediaMode === "noop"
      ? new NoopMediaTransferAdapter()
      : R2MediaTransferAdapter.fromEnv());

  const mediaTransfers: MediaTransferResult[] = [];
  const recordsWithMedia: NormalizedRecord[] = [];
  for (const record of normalized.records) {
    if (!record.pendingMediaUrl) {
      recordsWithMedia.push(record);
      continue;
    }

    const transferResult = await effectiveMediaAdapter.transfer({
      entityId: record.id,
      sourceUrl: record.pendingMediaUrl,
      mimeType: record.entityKind === "asset" ? record.mimeType : null,
    });
    const finalResult: MediaTransferResult = dryRun
      ? { ...transferResult, status: "dry_run_planned" }
      : transferResult;
    mediaTransfers.push(finalResult);

    if (record.entityKind === "asset") {
      recordsWithMedia.push({
        ...record,
        r2ObjectKey: finalResult.objectKey,
        mimeType: finalResult.mimeType ?? record.mimeType,
        byteSize: finalResult.byteSize ?? record.byteSize,
        checksumSha256: finalResult.checksumSha256 ?? record.checksumSha256,
      });
    } else {
      recordsWithMedia.push(record);
    }
  }

  let dbExecutor = deps.dbExecutor;
  let shouldCloseDb = false;

  if (!dryRun && !dbExecutor) {
    const dbUrl = options.databaseUrl ?? process.env.DATABASE_URL;
    if (!dbUrl) {
      throw new Error(
        "DATABASE_URL is required when running without --dry-run",
      );
    }
    dbExecutor = await createPgDbExecutor(dbUrl);
    shouldCloseDb = true;
  }

  let resolvedRecords = recordsWithMedia;
  let collisions: CodeCollisionWarning[] = [];
  let fkIntegrity: FkIntegrityReport;
  let provActivityId: string | null = null;

  const buildCounts = (
    items: ReadonlyArray<NormalizedRecord>,
  ): Record<EntityKind, number> => ({
    context: items.filter((r) => r.entityKind === "context").length,
    participant: items.filter((r) => r.entityKind === "participant").length,
    asset: items.filter((r) => r.entityKind === "asset").length,
    task: items.filter((r) => r.entityKind === "task").length,
    distribution_channel: items.filter(
      (r) => r.entityKind === "distribution_channel",
    ).length,
  });

  if (dryRun || !dbExecutor) {
    const collisionResult = resolveCodeCollisions(recordsWithMedia, []);
    resolvedRecords = collisionResult.records;
    collisions = collisionResult.collisions;
    fkIntegrity = checkFkIntegrity(resolvedRecords, normalized.relationships);
    if (fkIntegrity.danglingRefs > 0) {
      throw new Error(
        `FK integrity validation failed with ${fkIntegrity.danglingRefs} dangling references: ${fkIntegrity.errors.join("; ")}`,
      );
    }
  } else {
    try {
      await dbExecutor.query("BEGIN");
      await dbExecutor.query(
        "SELECT set_config('jwt.claims.sub', 'system:etl', true)",
      );

      // Query existing codes in DB to catch cross-batch code collisions
      const candidateCodes = Array.from(
        new Set(recordsWithMedia.map((r) => r.code)),
      );
      const existingCodeRes =
        candidateCodes.length > 0
          ? await dbExecutor.query<{ id: string; code: string }>(
              "SELECT id::text AS id, code FROM omc_core.entities WHERE code = ANY($1::text[])",
              [candidateCodes],
            )
          : { rows: [], rowCount: 0 };

      const collisionResult = resolveCodeCollisions(
        recordsWithMedia,
        existingCodeRes.rows,
      );
      resolvedRecords = collisionResult.records;
      collisions = collisionResult.collisions;

      // Also check referenced external FK IDs that may already live in DB
      const referencedIds = collectExternalReferencedIds(
        resolvedRecords,
        normalized.relationships,
      );
      const existingIdRes =
        referencedIds.length > 0
          ? await dbExecutor.query<{ id: string }>(
              "SELECT id::text AS id FROM omc_core.entities WHERE id = ANY($1::uuid[]) AND deleted_at IS NULL",
              [referencedIds],
            )
          : { rows: [], rowCount: 0 };
      const knownExistingIds = new Set(existingIdRes.rows.map((r) => r.id));

      fkIntegrity = checkFkIntegrity(
        resolvedRecords,
        normalized.relationships,
        knownExistingIds,
      );
      if (fkIntegrity.danglingRefs > 0) {
        throw new Error(
          `FK integrity validation failed with ${fkIntegrity.danglingRefs} dangling references: ${fkIntegrity.errors.join("; ")}`,
        );
      }

      // Topological upsert: contexts -> participants -> assets/tasks/omc_entities
      for (const record of resolvedRecords) {
        await upsertBaseEntity(dbExecutor, record);
        await upsertSubtypeRecord(dbExecutor, record);
      }

      // Upsert relationships
      for (const rel of normalized.relationships) {
        await dbExecutor.query(
          `INSERT INTO omc_core.relationships (
             id, source_id, target_id, predicate_iri, metadata, created_by
           )
           VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5::jsonb, $6)
           ON CONFLICT (source_id, target_id, predicate_iri) DO UPDATE SET
             metadata = EXCLUDED.metadata`,
          [
            rel.id,
            rel.sourceId,
            rel.targetId,
            RELATIONSHIP_PREDICATE_IRIS[rel.relationshipType],
            JSON.stringify(rel.metadata),
            rel.createdBy,
          ],
        );
      }

      // Insert single batch legacy_import PROV-O activity (entity_id = NULL)
      provActivityId = randomUUID();
      const countsByKind = buildCounts(resolvedRecords);
      const summaryPayload = {
        source: options.source,
        inputPath: options.inputPath,
        namespace,
        mediaMode,
        countsByKind,
        relationshipsCount: normalized.relationships.length,
        mediaTransfersCount: mediaTransfers.length,
        codeCollisionsCount: collisions.length,
        fkIntegrity: {
          checkedReferences: fkIntegrity.checkedReferences,
          danglingRefs: fkIntegrity.danglingRefs,
        },
      };

      await dbExecutor.query(
        `INSERT INTO omc_core.prov_activities (
           id, activity_type, entity_id, actor_id, actor_sub,
           used_entity_ids, generated_entity_ids, payload, started_at, ended_at
         )
         VALUES (
           $1::uuid, 'legacy_import', NULL, NULL, 'system:etl',
           '{}'::uuid[], $2::uuid[], $3::jsonb, $4::timestamptz, now()
         )`,
        [
          provActivityId,
          resolvedRecords.map((r) => r.id),
          JSON.stringify(summaryPayload),
          startedAt,
        ],
      );

      await dbExecutor.query("COMMIT");
    } catch (error) {
      try {
        await dbExecutor.query("ROLLBACK");
      } catch {
        // Ignore rollback failure if connection already closed
      }
      throw error;
    } finally {
      if (shouldCloseDb && dbExecutor.close) {
        await dbExecutor.close();
      }
    }
  }

  const countsByKind = buildCounts(resolvedRecords);
  const report: EtlReport = {
    status: dryRun ? "dry_run" : "committed",
    source: options.source,
    inputPath: options.inputPath,
    namespace,
    mediaMode,
    startedAt,
    finishedAt: new Date().toISOString(),
    countsByKind,
    totalEntities: resolvedRecords.length,
    relationshipsCount: normalized.relationships.length,
    mediaTransfersCount: mediaTransfers.length,
    mediaTransfers,
    codeCollisionsCount: collisions.length,
    codeCollisions: collisions,
    fkIntegrity,
    provActivityId,
  };

  if (options.reportOut) {
    await writeText(options.reportOut, `${JSON.stringify(report, null, 2)}\n`);
  }

  return report;
}

function collectExternalReferencedIds(
  records: ReadonlyArray<NormalizedRecord>,
  relationships: ReadonlyArray<NormalizedRelationship>,
): string[] {
  const batchIds = new Set(records.map((r) => r.id));
  const external = new Set<string>();
  const addIfExternal = (id: string | null) => {
    if (id && !batchIds.has(id)) {
      external.add(id);
    }
  };

  for (const r of records) {
    if (r.entityKind === "context") {
      addIfExternal(r.parentContextId);
    } else if (r.entityKind === "asset") {
      addIfExternal(r.contextId);
    } else if (r.entityKind === "task") {
      addIfExternal(r.contextId);
      addIfExternal(r.assigneeId);
    } else if (r.entityKind === "distribution_channel") {
      addIfExternal(r.ownerId);
    }
  }
  for (const rel of relationships) {
    addIfExternal(rel.sourceId);
    addIfExternal(rel.targetId);
  }
  return Array.from(external);
}

// ---------------------------------------------------------------------------
// CLI Argument Parsing & Entrypoint
// ---------------------------------------------------------------------------

export function parseCliArgs(argv: ReadonlyArray<string>): RunEtlOptions {
  let source: EtlSourceFormat | undefined;
  let inputPath: string | undefined;
  let dryRun = false;
  let namespace: string | undefined;
  let mediaMode: MediaMode = "noop";
  let reportOut: string | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg) {
      continue;
    }
    if (arg === "--help" || arg === "-h") {
      printUsage();
      process.exit(0);
    }
    if (arg === "--dry-run") {
      dryRun = true;
      continue;
    }
    const next = argv[i + 1];
    switch (arg) {
      case "--source":
        if (!next || !["csv", "json", "notion"].includes(next)) {
          throw new Error("--source must be one of: csv, json, notion");
        }
        source = next as EtlSourceFormat;
        i += 1;
        break;
      case "--input":
        if (!next) {
          throw new Error("--input requires a file path");
        }
        inputPath = next;
        i += 1;
        break;
      case "--namespace":
        if (!next) {
          throw new Error("--namespace requires a UUID");
        }
        namespace = assertValidUuid(next, "--namespace");
        i += 1;
        break;
      case "--media-mode":
        if (!next || !["noop", "r2"].includes(next)) {
          throw new Error("--media-mode must be one of: noop, r2");
        }
        mediaMode = next as MediaMode;
        i += 1;
        break;
      case "--report-out":
        if (!next) {
          throw new Error("--report-out requires a file path");
        }
        reportOut = next;
        i += 1;
        break;
      default:
        throw new Error(`Unknown CLI argument: ${arg}`);
    }
  }

  if (!source) {
    throw new Error("Missing required flag --source csv|json|notion");
  }
  if (!inputPath) {
    throw new Error("Missing required flag --input <path>");
  }

  return {
    source,
    inputPath,
    dryRun,
    mediaMode,
    ...(namespace ? { namespace } : {}),
    ...(reportOut ? { reportOut } : {}),
  };
}

function printUsage(): void {
  console.log(`Usage:
  node --experimental-strip-types scripts/etl-import.ts \\
    --source csv|json|notion \\
    --input <path> \\
    [--dry-run] \\
    [--namespace <uuid>] \\
    [--media-mode noop|r2] \\
    [--report-out <path>]`);
}

function isMainModule(): boolean {
  const entrypoint = process.argv[1];
  if (!entrypoint) {
    return false;
  }
  return fileURLToPath(import.meta.url) === entrypoint;
}

if (isMainModule()) {
  (async () => {
    const cliOptions = parseCliArgs(process.argv.slice(2));
    const report = await runEtlImport(cliOptions);
    console.log(JSON.stringify(report, null, 2));
  })().catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[etl-import] ERROR: ${message}`);
    process.exit(1);
  });
}
