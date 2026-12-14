import { describe, expect, it } from "vitest";
import omcTaskSchema from "../../../ontology/generated/json-schema/omc-task.schema.json";
import { extractDynamicExtraProperties } from "../src/domain/extraPropertiesSchema";

describe("extraPropertiesSchema", () => {
  it("returns empty array for current omc-task.schema.json where all properties are core fixed columns or relationship IRIs", () => {
    const result = extractDynamicExtraProperties(omcTaskSchema);
    expect(result).toEqual([]);
  });

  it("extracts custom dynamic properties from a synthetic Draft 2020-12 schema", () => {
    const syntheticSchema = {
      $schema: "https://json-schema.org/draft/2020-12/schema",
      type: "object",
      required: ["id", "label", "renderEngine", "publishAt"],
      properties: {
        id: { type: "string", format: "iri-reference" },
        label: { type: "string", title: "Title" },
        hasTaskType: { type: "string", format: "iri-reference" },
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
        key: "renderEngine",
        title: "Render Engine",
        type: "string",
        format: null,
        required: true,
        minimum: null,
        enumValues: ["cycles", "karma", "arnold"],
        isIri: false,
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
      },
    ]);
  });
});
