export interface DynamicPropertyDescriptor {
  key: string;
  title: string;
  type: string;
  format: string | null;
  required: boolean;
  minimum: number | null;
  enumValues: readonly unknown[] | null;
  isIri: boolean;
  isArray: boolean;
  itemType: string | null;
}

export const CORE_FIXED_COLUMN_KEYS = new Set<string>([
  "@context",
  "@id",
  "@type",
  "id",
  "label",
  "hasTaskType",
  "hasTaskStatus",
  "hasTaskFunctionalClass",
  "hasServiceTaskImplementation",
  "priority",
  "isSkipable",
  "suspendUntil",
  "startAt",
  "dueAt",
  "completedAt",
  "estimatedHours",
  "actualHours",
  "frameRange",
  "outputData",
  "faultName",
  "faultData",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function resolveEntityShape(
  schemaJson: Record<string, unknown>,
): Record<string, unknown> {
  const props = schemaJson.properties;
  if (isRecord(props) && isRecord(props.data)) {
    const items = props.data.items;
    if (isRecord(items) && typeof items.$ref === "string") {
      const refPrefix = "#/$defs/";
      if (items.$ref.startsWith(refPrefix)) {
        const defName = items.$ref.slice(refPrefix.length);
        const defs = schemaJson.$defs;
        if (isRecord(defs) && isRecord(defs[defName])) {
          return defs[defName];
        }
      }
    }
  }
  return schemaJson;
}

function toTargetShapeName(targetShapeOrEntityType: string): string {
  let localName = targetShapeOrEntityType.trim();
  const hashIdx = localName.lastIndexOf("#");
  if (hashIdx >= 0) {
    localName = localName.slice(hashIdx + 1);
  } else {
    const slashIdx = localName.lastIndexOf("/");
    if (slashIdx >= 0) {
      localName = localName.slice(slashIdx + 1);
    } else {
      const colonIdx = localName.lastIndexOf(":");
      if (colonIdx >= 0) {
        localName = localName.slice(colonIdx + 1);
      }
    }
  }
  if (!localName) return "";
  return localName.endsWith("Shape") ? localName : `${localName}Shape`;
}

function resolveTargetShape(
  schemaJson: Record<string, unknown>,
  targetShapeOrEntityType?: string | null,
): Record<string, unknown> | null {
  if (!targetShapeOrEntityType) return null;
  const shapeName = toTargetShapeName(targetShapeOrEntityType);
  if (!shapeName) return null;
  const defs = schemaJson.$defs;
  if (isRecord(defs) && isRecord(defs[shapeName])) {
    return defs[shapeName];
  }
  return null;
}

function isRelationshipIriArray(propDef: Record<string, unknown>): boolean {
  if (propDef.type !== "array") return false;
  if (!isRecord(propDef.items)) return false;
  return (
    propDef.items.format === "iri-reference" || propDef.items.format === "iri"
  );
}

function extractShapeDescriptors(
  shape: Record<string, unknown>,
): DynamicPropertyDescriptor[] {
  const properties = shape.properties;
  if (!isRecord(properties)) {
    return [];
  }

  const requiredSet = new Set<string>(
    Array.isArray(shape.required)
      ? shape.required.filter(
          (item): item is string => typeof item === "string",
        )
      : [],
  );

  const descriptors: DynamicPropertyDescriptor[] = [];

  for (const [key, rawProp] of Object.entries(properties)) {
    if (CORE_FIXED_COLUMN_KEYS.has(key)) continue;
    if (!isRecord(rawProp)) continue;
    if (isRelationshipIriArray(rawProp)) continue;

    const type = typeof rawProp.type === "string" ? rawProp.type : "string";
    const isArray = type === "array";
    const itemType =
      isArray && isRecord(rawProp.items) && typeof rawProp.items.type === "string"
        ? rawProp.items.type
        : null;

    if (isArray && itemType !== "string") {
      continue;
    }

    const format = typeof rawProp.format === "string" ? rawProp.format : null;

    descriptors.push({
      key,
      title: typeof rawProp.title === "string" ? rawProp.title : key,
      type,
      format,
      required: requiredSet.has(key),
      minimum: typeof rawProp.minimum === "number" ? rawProp.minimum : null,
      enumValues: Array.isArray(rawProp.enum) ? rawProp.enum : null,
      isIri: format === "iri" || format === "iri-reference" || format === "uri",
      isArray,
      itemType,
    });
  }

  return descriptors;
}

export function extractDynamicExtraProperties(
  schemaJson: unknown,
  targetShapeOrEntityType?: string | null,
): DynamicPropertyDescriptor[] {
  if (!isRecord(schemaJson)) {
    return [];
  }

  const baseShape = resolveEntityShape(schemaJson);
  const baseDescriptors = extractShapeDescriptors(baseShape);

  const targetShape = resolveTargetShape(schemaJson, targetShapeOrEntityType);
  if (!targetShape || targetShape === baseShape) {
    return baseDescriptors;
  }

  const targetDescriptors = extractShapeDescriptors(targetShape);
  const merged = new Map<string, DynamicPropertyDescriptor>();
  for (const desc of baseDescriptors) {
    merged.set(desc.key, desc);
  }
  for (const desc of targetDescriptors) {
    const existing = merged.get(desc.key);
    if (existing) {
      merged.set(desc.key, {
        ...existing,
        required: existing.required || desc.required,
      });
    } else {
      merged.set(desc.key, desc);
    }
  }

  return Array.from(merged.values());
}
