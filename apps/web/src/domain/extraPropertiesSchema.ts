export interface DynamicPropertyDescriptor {
  key: string;
  title: string;
  type: string;
  format: string | null;
  required: boolean;
  minimum: number | null;
  enumValues: readonly unknown[] | null;
  isIri: boolean;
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
  "hasAssetFunctionalClass",
  "hasAssetStructuralClass",
  "hasContextType",
  "hasParticipantType",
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

function isRelationshipIriArray(propDef: Record<string, unknown>): boolean {
  if (propDef.type !== "array") return false;
  if (!isRecord(propDef.items)) return false;
  return (
    propDef.items.format === "iri-reference" || propDef.items.format === "iri"
  );
}

export function extractDynamicExtraProperties(
  schemaJson: unknown,
): DynamicPropertyDescriptor[] {
  if (!isRecord(schemaJson)) {
    return [];
  }

  const shape = resolveEntityShape(schemaJson);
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

    const format = typeof rawProp.format === "string" ? rawProp.format : null;
    const type = typeof rawProp.type === "string" ? rawProp.type : "string";

    descriptors.push({
      key,
      title: typeof rawProp.title === "string" ? rawProp.title : key,
      type,
      format,
      required: requiredSet.has(key),
      minimum: typeof rawProp.minimum === "number" ? rawProp.minimum : null,
      enumValues: Array.isArray(rawProp.enum) ? rawProp.enum : null,
      isIri: format === "iri" || format === "iri-reference" || format === "uri",
    });
  }

  return descriptors;
}
