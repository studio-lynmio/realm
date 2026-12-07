import { describe, expect, it } from "vitest";
import {
  buildTaskTree,
  computeFractionalSortOrder,
  getSubtreeForTask,
  getTaskBreadcrumbs,
  groupTaskTreeNodes,
  isDescendantTask,
} from "../src/domain/taskTree";
import type { Relationship, Task } from "../src/domain/types";

function makeTask(
  id: string,
  code: string,
  status: Task["status"] = "todo",
  sortOrder = 1000,
  priority: Task["priority"] = "medium",
): Task {
  return {
    id,
    entityKind: "task",
    code,
    name: `Task ${code}`,
    description: "",
    status,
    taskType: "animation",
    priority,
    assigneeId: null,
    contextId: null,
    startAt: null,
    deferUntil: null,
    plannedAt: null,
    dueAt: null,
    estimatedHours: null,
    actualHours: null,
    frameRange: null,
    sortOrder,
    taskKind: "task",
    customAttrs: {},
    createdBy: "test",
    createdAt: "2026-12-07T00:00:00Z",
    updatedAt: "2026-12-07T00:00:00Z",
    deletedAt: null,
    archivedAt: null,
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
  const root = makeTask("t1", "TSK-ROOT", "in_progress", 1000, "urgent");
  const child1 = makeTask("t2", "TSK-C1", "done", 2000, "low");
  const child2 = makeTask("t3", "TSK-C2", "in_progress", 500, "high");
  const grandChild = makeTask("t4", "TSK-GC1", "done", 1000, "medium");
  const tasks = [root, child1, child2, grandChild];

  const rels: Relationship[] = [
    makePartOf("r1", "t2", "t1"),
    makePartOf("r2", "t3", "t1"),
    makePartOf("r3", "t4", "t3"),
    {
      ...makePartOf("r4", "t2", "t3"),
      relationshipType: "DEPENDS_ON",
    },
    makePartOf("r5", "t1", "non-existent-task"),
  ];

  it("builds multi-level task tree sorted by sortOrder without empty subRows on leaves", () => {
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
    expect(rootNode.subRows).toHaveLength(2);

    // t3 has sortOrder=500 so it precedes t2 (sortOrder=2000)
    const firstChild = rootNode.subRows?.[0];
    const secondChild = rootNode.subRows?.[1];
    if (!firstChild || !secondChild) {
      throw new Error("Expected two child nodes");
    }
    expect(firstChild.task.id).toBe("t3");
    expect(firstChild.subRows?.[0]?.task.id).toBe("t4");
    expect(firstChild.subRows?.[0]?.depth).toBe(2);

    expect(secondChild.task.id).toBe("t2");
    expect("subRows" in secondChild).toBe(false);
  });

  it("focuses into a parent task and computes breadcrumbs", () => {
    const focused = buildTaskTree(tasks, rels, "t1");
    expect(focused).toHaveLength(2);
    expect(focused[0]?.task.id).toBe("t3");
    expect(focused[0]?.depth).toBe(0);
    expect(focused[0]?.subRows?.[0]?.depth).toBe(1);

    const crumbs = getTaskBreadcrumbs("t4", tasks, rels);
    expect(crumbs.map((t) => t.id)).toEqual(["t1", "t3", "t4"]);
    expect(getTaskBreadcrumbs(null, tasks, rels)).toEqual([]);
  });

  it("groups task tree nodes by status, priority, or none and guards against cycles", () => {
    const extraRoot = makeTask("t5", "TSK-TODO", "todo", 2000, "low");
    const forest = buildTaskTree([...tasks, extraRoot], rels);

    const byStatus = groupTaskTreeNodes(forest, "status");
    expect(byStatus.map((g) => g.key)).toEqual(["todo", "in_progress"]);
    expect(byStatus[0]?.nodes[0]?.task.id).toBe("t5");
    expect(byStatus[1]?.nodes[0]?.task.id).toBe("t1");

    const byStage = groupTaskTreeNodes(forest, "stage");
    expect(byStage.map((g) => g.key)).toEqual(["not_started", "active"]);

    const byPriority = groupTaskTreeNodes(forest, "priority");
    expect(byPriority.map((g) => g.key)).toEqual(["urgent", "low"]);

    const flat = groupTaskTreeNodes(forest, "none");
    expect(flat).toHaveLength(1);
    expect(flat[0]?.nodes).toHaveLength(2);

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

  it("checks descendant relationships and computes fractional sortOrder", () => {
    expect(isDescendantTask("t1", "t1", rels)).toBe(true);
    expect(isDescendantTask("t1", "t4", rels)).toBe(true);
    expect(isDescendantTask("t3", "t2", rels)).toBe(false);
    expect(isDescendantTask("t4", "t1", rels)).toBe(false);

    expect(computeFractionalSortOrder(1000, 2000)).toBe(1500);
    expect(computeFractionalSortOrder(2000, null)).toBe(3000);
    expect(computeFractionalSortOrder(null, 1000)).toBe(0);
    expect(computeFractionalSortOrder(null, null)).toBe(1000);
  });
});
