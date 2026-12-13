import { describe, expect, it } from "vitest";
import { parseBatchImport, parseCSV } from "../src/domain/batchImport";

describe("batchImport domain logic", () => {
  describe("parseCSV (RFC-4180)", () => {
    it("handles commas inside quotes, escaped quotes, and newlines inside quotes", () => {
      const csv = `name,description,priority\n"Task, Alpha","Line 1\nLine 2 with ""quotes""",urgent\nTask Beta,Simple desc,low`;
      const rows = parseCSV(csv);
      expect(rows).toHaveLength(3);
      expect(rows[0]).toEqual(["name", "description", "priority"]);
      expect(rows[1]).toEqual([
        "Task, Alpha",
        'Line 1\nLine 2 with "quotes"',
        "urgent",
      ]);
      expect(rows[2]).toEqual(["Task Beta", "Simple desc", "low"]);
    });

    it("handles trailing CRLF and empty fields", () => {
      const csv = "a,b,c\r\n1,,3\r\n";
      const rows = parseCSV(csv);
      expect(rows).toHaveLength(2);
      expect(rows[1]).toEqual(["1", "", "3"]);
    });
  });

  describe("parseBatchImport with CSV", () => {
    it("maps standard headers and sets default priority for tasks", () => {
      const csv = `Title,Type,Prio,Hours,Due\nRefactor Auth,task,high,4.5,2026-12-15T10:00:00Z\nDeploy Pipeline,milestone,urgent,8,2026-12-20`;
      const result = parseBatchImport(csv, "task");

      expect(result.summary.validCount).toBe(2);
      expect(result.summary.errorCount).toBe(0);
      expect(result.rows[0]!.name).toBe("Refactor Auth");
      expect(result.rows[0]!.entityKind).toBe("task");
      expect(result.rows[0]!.taskStructuralClass).toBe("abstract_task");
      expect(result.rows[0]!.taskFunctionalClass).toBe("modeling");
      expect(result.rows[0]!.priority).toBe("high");
      expect(result.rows[0]!.estimatedHours).toBe(4.5);
      expect(result.rows[0]!.dueAt).toBe(
        new Date("2026-12-15T10:00:00Z").toISOString(),
      );

      expect(result.rows[1]!.name).toBe("Deploy Pipeline");
      expect(result.rows[1]!.taskStructuralClass).toBe("milestone");
      expect(result.rows[1]!.taskFunctionalClass).toBe("modeling");
      expect(result.rows[1]!.priority).toBe("urgent");
    });

    it("captures validation errors for missing name or invalid priority", () => {
      const csv = `name,priority,hours\n,high,2\nValid Task,super_urgent,5\nValid Task 2,low,-10`;
      const result = parseBatchImport(csv, "task");

      expect(result.summary.validCount).toBe(0);
      expect(result.summary.errorCount).toBe(3);
      expect(result.errors[0]!.field).toBe("name");
      expect(result.errors[1]!.field).toBe("priority");
      expect(result.errors[2]!.field).toBe("estimatedHours");
    });

    it("parses parent and context codes for hierarchy linking", () => {
      const csv = `name,code,parentCode,contextCode\nChild Task,TSK-02,TSK-01,CTX-ROOT`;
      const result = parseBatchImport(csv, "task");

      expect(result.rows[0]!.code).toBe("TSK-02");
      expect(result.rows[0]!.parentCode).toBe("TSK-01");
      expect(result.rows[0]!.contextCode).toBe("CTX-ROOT");
    });
  });

  describe("parseBatchImport with JSON", () => {
    it("parses JSON array format correctly", () => {
      const jsonStr = JSON.stringify([
        {
          name: "JSON Asset",
          entityKind: "asset",
          type: "model",
          description: "3D Character mesh",
        },
        {
          name: "JSON Context",
          entityKind: "context",
          type: "workspace",
        },
      ]);

      const result = parseBatchImport(jsonStr, "task");
      expect(result.summary.validCount).toBe(2);
      expect(result.rows[0]!.entityKind).toBe("asset");
      expect(result.rows[0]!.assetType).toBe("model");
      expect(result.rows[1]!.entityKind).toBe("context");
      expect(result.rows[1]!.contextType).toBe("workspace");
    });
  });
});
