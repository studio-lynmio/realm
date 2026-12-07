import { describe, expect, it } from "vitest";
import {
  buildTaskTree,
  getSubtreeForTask,
  getTaskBreadcrumbs,
} from "../src/domain/taskTree";
import type { Relationship, Task } from "../src/domain/types";

function makeTask(
  id: string,
  code: string,
  status: Task["status"] = "todo",
): Task {
  return {
    id,
    entityKind: "task",
    code,
    name: `Task ${code}`,
    description: "",
    status,
    taskType: "animation",
    priority: "medium",
    assigneeId: null,
    contextId: null,
    startAt: null,
    dueAt: null,
    estimatedHours: null,
    actualHours: null,
    frameRange: null,
    customAttrs: {},
    createdBy: "test",
    createdAt: "2026-12-07T00:00:00Z",
    updatedAt: "2026-12-07T00:00:00Z",
    deletedAt: null,
  };
}

function makePartOf(
  id: string,
  childId: string,
  parentId: string,
): Relationship {
  return {
    id,
    sourceId: childId,
    targetId: parentId,
    relationshipType: "PART_OF",
    metadata: {},
    createdBy: "test",
    createdAt: "2026-12-07T00:00:00Z",
  };
}

describe("taskTree pure helpers", () => {
  const root = makeTask("t1", "TSK-ROOT", "in_progress");
  const child1 = makeTask("t2", "TSK-C1", "done");
  const child2 = makeTask("t3", "TSK-C2", "in_progress");
  const grandChild = makeTask("t4", "TSK-GC1", "done");
  const tasks = [root, child1, child2, grandChild];

  const rels: Relationship[] = [
    makePartOf("r1", "t2", "t1"),
    makePartOf("r2", "t3", "t1"),
    makePartOf("r3", "t4", "t3"),
    // Non-PART_OF and dangling edges should be ignored
    {
      ...makePartOf("r4", "t2", "t3"),
      relationshipType: "DEPENDS_ON",
    },
    makePartOf("r5", "t1", "non-existent-task"),
  ];

  it("builds multi-level task tree without attaching empty children arrays to leaves", () => {
    const tree = buildTaskTree(tasks, rels);
    expect(tree).toHaveLength(1);
    const rootNode = tree[0];
    if (!rootNode) {
      throw new Error("Expected root node");
    }
    expect(rootNode.task.id).toBe("t1");
    expect(rootNode.depth).toBe(0);
    expect(rootNode.totalDescendants).toBe(3);
    expect(rootNode.doneDescendants).toBe(2);
    expect(rootNode.children).toHaveLength(2);

    const c1Node = rootNode.children?.[0];
    if (!c1Node) {
      throw new Error("Expected c1Node");
    }
    expect(c1Node.task.id).toBe("t2");
    expect("children" in c1Node).toBe(false);

    const c2Node = rootNode.children?.[1];
    if (!c2Node) {
      throw new Error("Expected c2Node");
    }
    expect(c2Node.task.id).toBe("t3");
    expect(c2Node.totalDescendants).toBe(1);
    expect(c2Node.doneDescendants).toBe(1);
    expect(c2Node.children?.[0]?.task.id).toBe("t4");
    expect(c2Node.children?.[0]?.depth).toBe(2);
  });

  it("focuses into a parent task and computes breadcrumbs", () => {
    const focused = buildTaskTree(tasks, rels, "t1");
    expect(focused).toHaveLength(2);
    expect(focused[0]?.task.id).toBe("t2");
    expect(focused[0]?.depth).toBe(0);
    expect(focused[1]?.children?.[0]?.depth).toBe(1);

    const crumbs = getTaskBreadcrumbs("t4", tasks, rels);
    expect(crumbs.map((t) => t.id)).toEqual(["t1", "t3", "t4"]);
    expect(getTaskBreadcrumbs(null, tasks, rels)).toEqual([]);
  });

  it("builds subtree for a specific task and guards against cycles", () => {
    const subtree = getSubtreeForTask("t3", tasks, rels);
    expect(subtree?.task.id).toBe("t3");
    expect(subtree?.totalDescendants).toBe(1);
    expect(subtree?.doneDescendants).toBe(1);

    // Cycle: t1 -> t4 -> t3 -> t1
    const cyclicRels: Relationship[] = [
      makePartOf("c1", "t3", "t1"),
      makePartOf("c2", "t4", "t3"),
      makePartOf("c3", "t1", "t4"),
    ];
    const cyclicSubtree = getSubtreeForTask("t1", tasks, cyclicRels);
    expect(cyclicSubtree?.totalDescendants).toBe(2);
    expect(
      getTaskBreadcrumbs("t4", tasks, cyclicRels).length,
    ).toBeLessThanOrEqual(3);
  });
});
