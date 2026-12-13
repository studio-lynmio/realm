import { GraphQLError } from "grafast/graphql";
import { describe, expect, it } from "vitest";
import { realmMaskError } from "../src/postgraphile.config.js";

describe("realmMaskError", () => {
  it("exposes whitelisted PostgreSQL domain error codes and messages", () => {
    const pgError = Object.assign(
      new Error("Permission denied: studio_director required"),
      { code: "42501" },
    );
    const gqlError = new GraphQLError("wrapped error", {
      path: ["transitionEntityStatus"],
      originalError: pgError,
    });

    const masked = realmMaskError(gqlError);
    expect(masked.message).toBe("Permission denied: studio_director required");
    expect(masked.path).toEqual(["transitionEntityStatus"]);
    expect(masked.extensions?.code).toBe("42501");
  });

  it("extracts whitelisted PostgreSQL error code from originalError.cause", () => {
    const rootCause = Object.assign(
      new Error("custom_attrs violates JSON Schema for asset:character"),
      { code: "23514" },
    );
    const wrapper = new Error("query failed", { cause: rootCause });
    const gqlError = new GraphQLError("wrapped error", {
      path: ["createAsset"],
      originalError: wrapper,
    });

    const masked = realmMaskError(gqlError);
    expect(masked.message).toBe(
      "custom_attrs violates JSON Schema for asset:character",
    );
    expect(masked.extensions?.code).toBe("23514");
  });

  it("masks non-whitelisted internal errors via defaultMaskError", () => {
    const internalError = Object.assign(
      new Error("relation omc_core.secret_table does not exist"),
      { code: "42P01" },
    );
    const gqlError = new GraphQLError("wrapped internal error", {
      path: ["v1AssetsList"],
      originalError: internalError,
    });

    const masked = realmMaskError(gqlError);
    expect(masked.message).not.toContain("omc_core.secret_table");
    expect(masked.extensions?.code).not.toBe("42P01");
  });

  it("exposes foreign key constraint violations (23503) for SKOS IRI validation", () => {
    const fkError = Object.assign(
      new Error(
        'insert or update on table "tasks" violates foreign key constraint "fk_tasks_has_task_type"',
      ),
      { code: "23503" },
    );
    const gqlError = new GraphQLError("wrapped fk error", {
      path: ["createTask"],
      originalError: fkError,
    });

    const masked = realmMaskError(gqlError);
    expect(masked.message).toContain("fk_tasks_has_task_type");
    expect(masked.extensions?.code).toBe("23503");
  });
});
