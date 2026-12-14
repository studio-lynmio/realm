import { describe, expect, it } from "vitest";
import omcCreativeWorkSchema from "../../../ontology/generated/json-schema/omc-creative-work.schema.json";
import omcTaskSchema from "../../../ontology/generated/json-schema/omc-task.schema.json";
import { extractDynamicExtraProperties } from "../src/domain/extraPropertiesSchema";

describe("extraPropertiesSchema", () => {
  it("returns empty array for current omc-task.schema.json where all properties are core fixed columns or relationship IRIs", () => {
    const result = extractDynamicExtraProperties(omcTaskSchema);
    expect(result).toEqual([]);
  });

  it("extracts custom dynamic properties including string[] arrays and filters relationship IRI arrays", () => {
    const syntheticSchema = {
      $schema: "https://json-schema.org/draft/2020-12/schema",
      type: "object",
      required: ["id", "label", "renderEngine", "publishAt"],
      properties: {
        id: { type: "string", format: "iri-reference" },
        label: { type: "string", title: "Title" },
        hasTaskType: { type: "string", format: "iri-reference" },
        relatedAssets: {
          type: "array",
          title: "Related Assets",
          items: { type: "string", format: "iri-reference" },
        },
        hasAKAName: {
          type: "array",
          title: "AKA Name",
          items: { type: "string" },
        },
        renderEngine: {
          type: "string",
          title: "Render Engine",
          enum: ["cycles", "karma", "arnold"],
        },
        sampleCount: {
          type: "number",
          title: "Sample Count",
          minimum: 1,
        },
        publishAt: {
          type: "string",
          title: "Publish At",
          format: "date-time",
        },
      },
    };

    const result = extractDynamicExtraProperties(syntheticSchema);
    expect(result).toEqual([
      {
        key: "hasAKAName",
        title: "AKA Name",
        type: "array",
        format: null,
        required: false,
        minimum: null,
        enumValues: null,
        isIri: false,
        isArray: true,
        itemType: "string",
      },
      {
        key: "renderEngine",
        title: "Render Engine",
        type: "string",
        format: null,
        required: true,
        minimum: null,
        enumValues: ["cycles", "karma", "arnold"],
        isIri: false,
        isArray: false,
        itemType: null,
      },
      {
        key: "sampleCount",
        title: "Sample Count",
        type: "number",
        format: null,
        required: false,
        minimum: 1,
        enumValues: null,
        isIri: false,
        isArray: false,
        itemType: null,
      },
      {
        key: "publishAt",
        title: "Publish At",
        type: "string",
        format: "date-time",
        required: true,
        minimum: null,
        enumValues: null,
        isIri: false,
        isArray: false,
        itemType: null,
      },
    ]);
  });

  it("extracts subclass $defs shapes from omc-creative-work.schema.json and merges with base shape", () => {
    const cwResult = extractDynamicExtraProperties(
      omcCreativeWorkSchema,
      "omc:CreativeWork",
    );
    expect(cwResult.some((d) => d.key === "hasTitle")).toBe(true);

    const swResult = extractDynamicExtraProperties(
      omcCreativeWorkSchema,
      "https://movielabs.com/omc/rdf/schema/v2.8#Software",
    );
    expect(swResult.some((d) => d.key === "hasAPIVersion")).toBe(true);

    const charResult = extractDynamicExtraProperties(
      omcCreativeWorkSchema,
      "CharacterShape",
    );
    expect(Array.isArray(charResult)).toBe(true);
    // Relationship IRI arrays like hasNarrativeScene must remain filtered
    expect(cwResult.some((d) => d.key === "hasNarrativeScene")).toBe(false);
  });

  it("falls back gracefully to base shape when targetShapeName is not in $defs", () => {
    const baseResult = extractDynamicExtraProperties(omcCreativeWorkSchema);
    const fallbackResult = extractDynamicExtraProperties(
      omcCreativeWorkSchema,
      "omc:NonExistentSubclass",
    );
    expect(fallbackResult).toEqual(baseResult);
  });
});
