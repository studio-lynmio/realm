import { describe, expect, it } from "vitest";
import lynmioModdle from "../src/domain/bpmn/lynmioModdle.json";
import { LYNMIO_MODDLE_NAMESPACE } from "../src/domain/bpmn/types";

describe("lynmioModdle BPMN 2.0 extension descriptor", () => {
  it("defines the exact URI, name, and prefix matching Spec 011 and parser.py", () => {
    expect(lynmioModdle.name).toBe("Lynmio");
    expect(lynmioModdle.prefix).toBe("lynmio");
    expect(lynmioModdle.uri).toBe("https://lynmio.com/schema/bpmn/1.0");
    expect(lynmioModdle.uri).toBe(LYNMIO_MODDLE_NAMESPACE);
    // Must preserve PascalCase XML tags (<lynmio:Instructions>, <lynmio:FormSchema>, etc.)
    // to match apps/workflow-engine/src/workflow_engine/parser.py XPath queries.
    expect("xml" in lynmioModdle).toBe(false);
  });

  it("extends bpmn:UserTask with scalar attributes and zero taskStructuralClass", () => {
    const userTaskExt = lynmioModdle.types.find(
      (t) =>
        "extends" in t &&
        Array.isArray(t.extends) &&
        t.extends.includes("bpmn:UserTask"),
    );
    expect(userTaskExt).toBeDefined();
    expect(userTaskExt?.name).toBe("UserTaskExtension");

    const propNames = userTaskExt?.properties.map((p) => p.name) ?? [];
    expect(propNames).toContain("hasTaskFunctionalClass");
    expect(propNames).toContain("assigneeId");
    expect(propNames).toContain("isSkipable");
    expect(propNames).toContain("formSchemaKey");

    // Spec 010/011 invariant: task structural class maps 1:1 to BPMN XML tag
    expect(propNames).not.toContain("taskStructuralClass");

    // Check property types
    const taskFunctionalClassProp = userTaskExt?.properties.find(
      (p) => p.name === "hasTaskFunctionalClass",
    );
    expect(taskFunctionalClassProp?.type).toBe("String");
    expect(taskFunctionalClassProp).toHaveProperty("isAttr", true);

    const isSkipableProp = userTaskExt?.properties.find(
      (p) => p.name === "isSkipable",
    );
    expect(isSkipableProp?.type).toBe("Boolean");
    expect(isSkipableProp).toHaveProperty("isAttr", true);
  });

  it("extends bpmn:ServiceTask with scalar attributes and zero taskStructuralClass", () => {
    const serviceTaskExt = lynmioModdle.types.find(
      (t) =>
        "extends" in t &&
        Array.isArray(t.extends) &&
        t.extends.includes("bpmn:ServiceTask"),
    );
    expect(serviceTaskExt).toBeDefined();
    expect(serviceTaskExt?.name).toBe("ServiceTaskExtension");

    const propNames = serviceTaskExt?.properties.map((p) => p.name) ?? [];
    expect(propNames).toContain("hasTaskFunctionalClass");
    expect(propNames).toContain("hasServiceTaskImplementation");
    expect(propNames).toContain("actionKey");
    expect(propNames).toContain("maxAttempts");

    // Spec 010/011 invariant: task structural class maps 1:1 to BPMN XML tag
    expect(propNames).not.toContain("taskStructuralClass");

    const maxAttemptsProp = serviceTaskExt?.properties.find(
      (p) => p.name === "maxAttempts",
    );
    expect(maxAttemptsProp?.type).toBe("Integer");
    expect(maxAttemptsProp).toHaveProperty("isAttr", true);
  });

  it("defines structured extension elements with expected properties", () => {
    const typeMap = new Map(lynmioModdle.types.map((t) => [t.name, t]));

    // 1. Instructions
    const instructions = typeMap.get("Instructions");
    expect(instructions).toBeDefined();
    expect(instructions?.superClass).toContain("Element");
    expect(instructions?.properties).toEqual([
      { name: "body", isBody: true, type: "String" },
    ]);

    // 2. PotentialOwners
    const potentialOwners = typeMap.get("PotentialOwners");
    expect(potentialOwners).toBeDefined();
    expect(potentialOwners?.superClass).toContain("Element");
    expect(potentialOwners?.properties).toEqual([
      { name: "owners", type: "Owner", isMany: true },
    ]);

    // 3. Owner
    const owner = typeMap.get("Owner");
    expect(owner).toBeDefined();
    expect(owner?.superClass).toContain("Element");
    expect(owner?.properties).toEqual([
      { name: "participantId", isAttr: true, type: "String" },
    ]);

    // 4. FormSchema
    const formSchema = typeMap.get("FormSchema");
    expect(formSchema).toBeDefined();
    expect(formSchema?.superClass).toContain("Element");
    expect(formSchema?.properties).toEqual([
      { name: "body", isBody: true, type: "String" },
    ]);

    // 5. PayloadTemplate
    const payloadTemplate = typeMap.get("PayloadTemplate");
    expect(payloadTemplate).toBeDefined();
    expect(payloadTemplate?.superClass).toContain("Element");
    expect(payloadTemplate?.properties).toEqual([
      { name: "body", isBody: true, type: "String" },
    ]);
  });
});
