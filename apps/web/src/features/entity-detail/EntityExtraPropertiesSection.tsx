import { DatePicker, Input, InputNumber, Select, Switch } from "antd";
import dayjs from "dayjs";
import { useEffect, useMemo, useState } from "react";
import type { RealmDataClient } from "../../domain/client";
import {
  type DynamicPropertyDescriptor,
  extractDynamicExtraProperties,
} from "../../domain/extraPropertiesSchema";
import type { RealmEntity, SkosConcept } from "../../domain/types";
import { DetailSectionHeader } from "../../ui/DetailSection";
import { REALM_PALETTE } from "../../ui/theme";
import { useOntologyMetadata } from "../ontology/useOntologyMetadata";

const DEFAULT_ENTITY_TYPE_BY_KIND: Record<string, string> = {
  asset: "omc:Asset",
  task: "omc:Task",
  context: "omc:MediaCreationContext",
  participant: "omc:Participant",
  creative_work: "omc:CreativeWork",
  document: "omc:DigitalDocument",
};

function normalizeConceptKey(value: string): string {
  let local = value.trim();
  const hashIdx = local.lastIndexOf("#");
  if (hashIdx >= 0) {
    local = local.slice(hashIdx + 1);
  } else {
    const slashIdx = local.lastIndexOf("/");
    if (slashIdx >= 0) {
      local = local.slice(slashIdx + 1);
    } else {
      const colonIdx = local.lastIndexOf(":");
      if (colonIdx >= 0) {
        local = local.slice(colonIdx + 1);
      }
    }
  }
  return local
    .replace(/^(has|is)(?=[A-Z])/i, "")
    .replace(/Scheme$/i, "")
    .replace(/[_-]/g, "")
    .toLowerCase();
}

function findMatchingSkosConcepts(
  descriptorKey: string,
  currentValue: unknown,
  conceptsByScheme: ReadonlyMap<string, readonly SkosConcept[]>,
  conceptsByIri: ReadonlyMap<string, SkosConcept>,
): readonly SkosConcept[] | null {
  if (typeof currentValue === "string" && conceptsByIri.has(currentValue)) {
    const concept = conceptsByIri.get(currentValue);
    if (concept) {
      return conceptsByScheme.get(concept.schemeIri) ?? null;
    }
  }

  const normalizedKey = normalizeConceptKey(descriptorKey);
  if (!normalizedKey) return null;

  for (const [schemeIri, concepts] of conceptsByScheme.entries()) {
    if (normalizeConceptKey(schemeIri) === normalizedKey) {
      return concepts;
    }
  }
  return null;
}

export interface EntityExtraPropertiesSectionProps {
  entity: RealmEntity;
  client: RealmDataClient;
  editable: boolean;
  saving: boolean;
  onSaveExtraProperties: (
    nextExtra: Record<string, unknown>,
  ) => Promise<void> | void;
}

interface DynamicFieldControlProps {
  descriptor: DynamicPropertyDescriptor;
  value: unknown;
  editable: boolean;
  saving: boolean;
  conceptsByScheme: ReadonlyMap<string, readonly SkosConcept[]>;
  conceptsByIri: ReadonlyMap<string, SkosConcept>;
  onCommit: (key: string, nextValue: unknown) => void;
}

function DynamicFieldControl({
  descriptor,
  value,
  editable,
  saving,
  conceptsByScheme,
  conceptsByIri,
  onCommit,
}: DynamicFieldControlProps) {
  const [draftText, setDraftText] = useState<string>(
    typeof value === "string" ? value : value != null ? String(value) : "",
  );
  const [draftNumber, setDraftNumber] = useState<number | null>(
    typeof value === "number" ? value : null,
  );

  useEffect(() => {
    setDraftText(
      typeof value === "string" ? value : value != null ? String(value) : "",
    );
    setDraftNumber(typeof value === "number" ? value : null);
  }, [value]);

  const disabled = !editable || saving;

  if (descriptor.isArray && descriptor.itemType === "string") {
    const arrayValue = Array.isArray(value)
      ? value.filter((v): v is string => typeof v === "string")
      : [];
    return (
      <Select
        mode="tags"
        size="small"
        style={{ width: "100%" }}
        disabled={disabled}
        value={arrayValue}
        placeholder={`Add ${descriptor.title}`}
        onChange={(nextValues: string[]) => {
          const cleaned = nextValues
            .map((v) => v.trim())
            .filter((v) => v.length > 0);
          onCommit(descriptor.key, cleaned.length > 0 ? cleaned : undefined);
        }}
      />
    );
  }

  if (descriptor.enumValues && descriptor.enumValues.length > 0) {
    return (
      <Select
        size="small"
        style={{ width: "100%" }}
        allowClear
        disabled={disabled}
        value={value === undefined || value === null ? undefined : value}
        placeholder={`Select ${descriptor.title}`}
        options={descriptor.enumValues.map((v) => ({
          label: String(v),
          value: v as string | number,
        }))}
        onChange={(nextVal) => {
          onCommit(
            descriptor.key,
            nextVal === undefined || nextVal === null || nextVal === ""
              ? undefined
              : nextVal,
          );
        }}
      />
    );
  }

  if (descriptor.isIri) {
    const matchingConcepts = findMatchingSkosConcepts(
      descriptor.key,
      value,
      conceptsByScheme,
      conceptsByIri,
    );
    if (matchingConcepts && matchingConcepts.length > 0) {
      return (
        <Select
          size="small"
          style={{ width: "100%" }}
          allowClear
          showSearch
          optionFilterProp="label"
          disabled={disabled}
          value={typeof value === "string" && value ? value : undefined}
          placeholder={`Select ${descriptor.title}`}
          options={matchingConcepts.map((c) => ({
            label: c.prefLabel,
            value: c.conceptIri,
          }))}
          onChange={(nextVal: string | undefined) => {
            onCommit(descriptor.key, nextVal || undefined);
          }}
        />
      );
    }

    return (
      <Input
        size="small"
        disabled={disabled}
        value={draftText}
        placeholder="https://..."
        aria-label={descriptor.title}
        onChange={(e) => setDraftText(e.target.value)}
        onBlur={() => {
          const trimmed = draftText.trim();
          const currentStr = typeof value === "string" ? value : "";
          if (trimmed !== currentStr) {
            onCommit(descriptor.key, trimmed.length > 0 ? trimmed : undefined);
          }
        }}
        onPressEnter={(e) => e.currentTarget.blur()}
      />
    );
  }

  if (descriptor.type === "boolean") {
    return (
      <Switch
        size="small"
        disabled={disabled}
        checked={Boolean(value)}
        aria-label={descriptor.title}
        onChange={(checked) => {
          onCommit(descriptor.key, checked);
        }}
      />
    );
  }

  if (descriptor.type === "number" || descriptor.type === "integer") {
    return (
      <InputNumber
        size="small"
        style={{ width: "100%" }}
        disabled={disabled}
        value={draftNumber}
        {...(descriptor.minimum !== null ? { min: descriptor.minimum } : {})}
        {...(descriptor.type === "integer" ? { precision: 0 } : {})}
        aria-label={descriptor.title}
        onChange={(nextVal) => {
          setDraftNumber(typeof nextVal === "number" ? nextVal : null);
        }}
        onBlur={() => {
          const currentNum = typeof value === "number" ? value : null;
          if (draftNumber !== currentNum) {
            onCommit(
              descriptor.key,
              draftNumber !== null && !Number.isNaN(draftNumber)
                ? draftNumber
                : undefined,
            );
          }
        }}
      />
    );
  }

  if (descriptor.format === "date" || descriptor.format === "date-time") {
    const isDateTime = descriptor.format === "date-time";
    const parsedDate =
      typeof value === "string" && value.length > 0 ? dayjs(value) : null;
    return (
      <DatePicker
        size="small"
        style={{ width: "100%" }}
        showTime={isDateTime}
        disabled={disabled}
        value={parsedDate?.isValid() ? parsedDate : null}
        onChange={(nextDate) => {
          if (!nextDate) {
            onCommit(descriptor.key, undefined);
            return;
          }
          onCommit(
            descriptor.key,
            isDateTime ? nextDate.toISOString() : nextDate.format("YYYY-MM-DD"),
          );
        }}
      />
    );
  }

  return (
    <Input
      size="small"
      disabled={disabled}
      value={draftText}
      placeholder={descriptor.title}
      aria-label={descriptor.title}
      onChange={(e) => setDraftText(e.target.value)}
      onBlur={() => {
        const trimmed = draftText.trim();
        const currentStr = typeof value === "string" ? value : "";
        if (trimmed !== currentStr) {
          onCommit(descriptor.key, trimmed.length > 0 ? trimmed : undefined);
        }
      }}
      onPressEnter={(e) => e.currentTarget.blur()}
    />
  );
}

export function EntityExtraPropertiesSection({
  entity,
  client,
  editable,
  saving,
  onSaveExtraProperties,
}: EntityExtraPropertiesSectionProps) {
  const [collapsed, setCollapsed] = useState(false);
  const { schemasByEntityType, conceptsByScheme, conceptsByIri } =
    useOntologyMetadata(client);

  const effectiveEntityType =
    entity.entityType ?? DEFAULT_ENTITY_TYPE_BY_KIND[entity.entityKind] ?? null;

  const descriptors = useMemo(() => {
    const fallbackEntityType = DEFAULT_ENTITY_TYPE_BY_KIND[entity.entityKind];
    const schemaRecord =
      (effectiveEntityType
        ? schemasByEntityType.get(effectiveEntityType)
        : undefined) ??
      (fallbackEntityType
        ? schemasByEntityType.get(fallbackEntityType)
        : undefined);
    if (!schemaRecord) {
      return [];
    }
    return extractDynamicExtraProperties(
      schemaRecord.schemaJson,
      effectiveEntityType,
    );
  }, [entity.entityKind, effectiveEntityType, schemasByEntityType]);

  if (descriptors.length === 0) {
    return null;
  }

  const currentExtra = entity.extraProperties ?? {};

  const handleCommitField = (key: string, nextValue: unknown) => {
    const nextExtra: Record<string, unknown> = { ...currentExtra };
    if (
      nextValue === undefined ||
      nextValue === null ||
      nextValue === "" ||
      (Array.isArray(nextValue) && nextValue.length === 0)
    ) {
      delete nextExtra[key];
    } else {
      nextExtra[key] = nextValue;
    }
    void onSaveExtraProperties(nextExtra);
  };

  return (
    <div
      style={{
        marginBottom: 12,
        paddingBottom: 10,
        borderBottom: `1px solid ${REALM_PALETTE.border}`,
      }}
    >
      <DetailSectionHeader
        title="Ontology Properties"
        collapsed={collapsed}
        onToggle={() => setCollapsed((prev) => !prev)}
        toggleAriaLabel="Toggle Ontology Properties"
        extra={
          <span
            style={{
              fontSize: "var(--fs-caption)",
              color: "var(--text-3)",
            }}
          >
            {descriptors.length}
          </span>
        }
      />

      {!collapsed && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "160px minmax(0, 1fr)",
            maxWidth: 720,
            rowGap: 10,
            columnGap: 16,
            alignItems: "center",
            padding: "8px 0 4px 20px",
            fontSize: "var(--fs-control)",
          }}
        >
          {descriptors.map((descriptor) => (
            <div key={descriptor.key} style={{ display: "contents" }}>
              <span
                style={{
                  color: "var(--text-3)",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
                title={`${descriptor.title} (${descriptor.key})`}
              >
                {descriptor.title}
                {descriptor.required ? (
                  <span style={{ color: "#ff4d4f", marginLeft: 3 }}>*</span>
                ) : null}
              </span>
              <div style={{ minWidth: 0 }}>
                <DynamicFieldControl
                  descriptor={descriptor}
                  value={currentExtra[descriptor.key]}
                  editable={editable}
                  saving={saving}
                  conceptsByScheme={conceptsByScheme}
                  conceptsByIri={conceptsByIri}
                  onCommit={handleCommitField}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
