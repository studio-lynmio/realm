import { describe, expect, it } from "vitest";
import {
  buildMultiContextBreadcrumb,
  buildTaskTree,
  computeFractionalSortOrder,
  getEntityContextIds,
  getSubtreeForTask,
  getTaskBreadcrumbs,
  groupTaskTreeNodes,
  isDescendantTask,
} from "../src/domain/taskTree";
import type { Context, Relationship, Task } from "../src/domain/types";

function makeTask(
  id: string,
  code: string,
  status: Task["status"] = "ready",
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
    taskFunctionalClass: "animation",
    taskStructuralClass: "abstract_task",
    serviceConnectorType: null,
    taskType: "animation",
    priority,
    assigneeId: null,
    contextId: null,
    startAt: null,
    deferUntil: null,
    plannedAt: null,
    dueAt: null,
    completedAt: null,
    estimatedHours: null,
    actualHours: null,
    frameRange: null,
    sortOrder,
    taskKind: "abstract_task",
    customAttrs: {},
    isSkipable: false,
    suspendUntil: null,
    outputData: null,
    faultName: null,
    faultData: null,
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
  const child1 = makeTask("t2", "TSK-C1", "completed", 2000, "low");
  const child2 = makeTask("t3", "TSK-C2", "in_progress", 500, "high");
  const grandChild = makeTask("t4", "TSK-GC1", "completed", 1000, "medium");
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
    const extraRoot = makeTask("t5", "TSK-TODO", "ready", 2000, "low");
    const forest = buildTaskTree([...tasks, extraRoot], rels);

    const byStatus = groupTaskTreeNodes(forest, "status");
    expect(byStatus.map((g) => g.key)).toEqual(["in_progress", "ready"]);
    expect(byStatus[0]?.nodes[0]?.task.id).toBe("t1");
    expect(byStatus[1]?.nodes[0]?.task.id).toBe("t5");

    const byStatusAsc = groupTaskTreeNodes(
      forest,
      "status",
      undefined,
      undefined,
      "asc",
    );
    expect(byStatusAsc.map((g) => g.key)).toEqual(["ready", "in_progress"]);

    const byStage = groupTaskTreeNodes(forest, "stage");
    expect(byStage.map((g) => g.key)).toEqual(["active"]);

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

  describe("peer multi-context & LCA breadcrumb", () => {
    function makeContext(
      id: string,
      code: string,
      name: string,
      parentContextId: string | null = null,
      sortOrder = 1000,
    ): Context {
      return {
        id,
        entityKind: "context",
        code,
        name,
        description: "",
        status: "active",
        contextType: "project",
        parentContextId,
        sortOrder,
        frameStart: null,
        frameEnd: null,
        fps: null,
        customAttrs: {},
        createdBy: "test",
        createdAt: "2026-12-07T00:00:00Z",
        updatedAt: "2026-12-07T00:00:00Z",
        deletedAt: null,
      };
    }

    function makeInContext(
      id: string,
      entityId: string,
      contextId: string,
    ): Relationship {
      return {
        id,
        sourceId: entityId,
        targetId: contextId,
        relationshipType: "IN_CONTEXT",
        metadata: {},
        createdBy: "test",
        createdAt: "2026-12-07T00:00:00Z",
      };
    }

    it("getEntityContextIds deduplicates contextId + IN_CONTEXT relationships", () => {
      const taskWithContext = { id: "t1", contextId: "ctx-1" };
      const inContextRels: Relationship[] = [
        makeInContext("r1", "t1", "ctx-1"), // duplicate of contextId
        makeInContext("r2", "t1", "ctx-2"),
        makeInContext("r3", "t1", "ctx-3"),
        makeInContext("r4", "t2", "ctx-4"), // another task
        makePartOf("r5", "t1", "p1"), // non-IN_CONTEXT
      ];

      const ids = getEntityContextIds(taskWithContext, inContextRels);
      expect(ids).toEqual(["ctx-1", "ctx-2", "ctx-3"]);

      const taskWithoutContext = { id: "t1", contextId: null };
      expect(getEntityContextIds(taskWithoutContext, inContextRels)).toEqual([
        "ctx-1",
        "ctx-2",
        "ctx-3",
      ]);
    });

    it("buildMultiContextBreadcrumb handles single context returning singleChain", () => {
      const rootCtx = makeContext("root", "ROOT", "Root Context");
      const childCtx = makeContext("c1", "C1", "Child 1", "root");
      const contexts = [rootCtx, childCtx];

      const bc = buildMultiContextBreadcrumb(["c1"], contexts, []);
      expect(bc.singleChain.map((c) => c.id)).toEqual(["root", "c1"]);
      expect(bc.lca).toBeNull();
      expect(bc.hasHiddenIntermediate).toBe(false);
      expect(bc.peers).toHaveLength(1);
      expect(bc.peers[0]?.context.id).toBe("c1");
    });

    it("buildMultiContextBreadcrumb handles 2 contexts with shared LCA & skipped intermediate levels", () => {
      // Tree hierarchy:
      // GlobalRoot -> ProjectRoot (LCA) -> Seq1 -> Shot1
      //                                 -> Shot2 (direct child of ProjectRoot)
      const globalRoot = makeContext("groot", "GROOT", "Global Root");
      const projectRoot = makeContext("lca", "PROJ", "Project LCA", "groot");
      const seq1 = makeContext("seq1", "SEQ1", "Sequence 1", "lca");
      const shot1 = makeContext("shot1", "S1", "Shot 1", "seq1");
      const shot2 = makeContext("shot2", "S2", "Shot 2", "lca");
      const contexts = [globalRoot, projectRoot, seq1, shot1, shot2];

      const bc = buildMultiContextBreadcrumb(["shot1", "shot2"], contexts, []);
      expect(bc.singleChain).toEqual([]);
      expect(bc.lca?.id).toBe("lca");
      // shot1 chain: groot -> lca (idx 1) -> seq1 (idx 2) -> shot1 (idx 3)
      // shot1 has intermediate level 'seq1' between lca and shot1, so hasHiddenIntermediate is true
      expect(bc.hasHiddenIntermediate).toBe(true);
      expect(bc.peers.map((p) => p.context.id)).toEqual(["shot1", "shot2"]);
      expect(bc.peers[0]?.fullChain.map((c) => c.id)).toEqual([
        "groot",
        "lca",
        "seq1",
        "shot1",
      ]);
      expect(bc.peers[1]?.fullChain.map((c) => c.id)).toEqual([
        "groot",
        "lca",
        "shot2",
      ]);
    });

    it("buildMultiContextBreadcrumb handles 2 direct sibling contexts under LCA", () => {
      // Tree hierarchy:
      // ProjectRoot (LCA) -> Seq1
      //                   -> Seq2
      const projectRoot = makeContext("lca", "PROJ", "Project LCA");
      const seq1 = makeContext("seq1", "SEQ1", "Sequence 1", "lca");
      const seq2 = makeContext("seq2", "SEQ2", "Sequence 2", "lca");
      const contexts = [projectRoot, seq1, seq2];

      const bc = buildMultiContextBreadcrumb(["seq1", "seq2"], contexts, []);
      expect(bc.singleChain).toEqual([]);
      expect(bc.lca?.id).toBe("lca");
      expect(bc.hasHiddenIntermediate).toBe(false);
      expect(bc.peers.map((p) => p.context.id)).toEqual(["seq1", "seq2"]);
    });

    it("buildMultiContextBreadcrumb handles 2 contexts under disjoint root trees", () => {
      // RootA -> A1
      // RootB -> B1
      const rootA = makeContext("rootA", "RA", "Root A");
      const a1 = makeContext("a1", "A1", "A 1", "rootA");
      const rootB = makeContext("rootB", "RB", "Root B");
      const b1 = makeContext("b1", "B1", "B 1", "rootB");
      const contexts = [rootA, a1, rootB, b1];

      const bc = buildMultiContextBreadcrumb(["a1", "b1"], contexts, []);
      expect(bc.singleChain).toEqual([]);
      expect(bc.lca).toBeNull();
      expect(bc.hasHiddenIntermediate).toBe(false);
      expect(bc.peers.map((p) => p.context.id)).toEqual(["a1", "b1"]);
    });

    it("groupTaskTreeNodes with groupBy = 'context' places a multi-context task into every attached context group", () => {
      const multiTask = makeTask("tm", "TSK-MULTI");
      multiTask.contextId = "c1";
      const singleTask = makeTask("ts", "TSK-SINGLE");
      singleTask.contextId = "c2";
      const noCtxTask = makeTask("tn", "TSK-NONE");

      const tree = buildTaskTree([multiTask, singleTask, noCtxTask], []);
      const rels: Relationship[] = [
        makeInContext("r1", "tm", "c2"),
        makeInContext("r2", "tm", "c3"),
      ];

      const contextNameMap = new Map([
        ["c1", "Context 1"],
        ["c2", "Context 2"],
        ["c3", "Context 3"],
      ]);

      const groups = groupTaskTreeNodes(tree, "context", contextNameMap, rels);

      // Groups should be Context 1, Context 2, Context 3, and No Context
      const keys = groups.map((g) => g.key);
      expect(keys).toEqual(["c1", "c2", "c3", "__no_context__"]);

      // multiTask should appear in c1, c2, c3
      const c1Nodes = groups.find((g) => g.key === "c1")?.nodes ?? [];
      const c2Nodes = groups.find((g) => g.key === "c2")?.nodes ?? [];
      const c3Nodes = groups.find((g) => g.key === "c3")?.nodes ?? [];
      const noCtxNodes =
        groups.find((g) => g.key === "__no_context__")?.nodes ?? [];

      expect(c1Nodes.map((n) => n.task.id)).toEqual(["tm"]);
      expect(c2Nodes.map((n) => n.task.id)).toContain("tm");
      expect(c2Nodes.map((n) => n.task.id)).toContain("ts");
      expect(c3Nodes.map((n) => n.task.id)).toEqual(["tm"]);
      expect(noCtxNodes.map((n) => n.task.id)).toEqual(["tn"]);
    });

    it("sorts task tree by priority desc and asc (Engage mode)", () => {
      const taskUrgent = makeTask("p1", "TSK-P1", "ready", 1000, "urgent");
      const taskLow = makeTask("p2", "TSK-P2", "ready", 100, "low");
      const taskHigh = makeTask("p3", "TSK-P3", "ready", 500, "high");

      const treeDesc = buildTaskTree(
        [taskLow, taskUrgent, taskHigh],
        [],
        null,
        "priority",
        "desc",
      );
      expect(treeDesc.map((n) => n.task.id)).toEqual(["p1", "p3", "p2"]);

      const treeAsc = buildTaskTree(
        [taskLow, taskUrgent, taskHigh],
        [],
        null,
        "priority",
        "asc",
      );
      expect(treeAsc.map((n) => n.task.id)).toEqual(["p2", "p3", "p1"]);
    });

    it("sorts task tree chronologically by completedAt (Reflect mode)", () => {
      const taskOld = makeTask("c1", "TSK-C1", "completed", 1000, "medium");
      taskOld.completedAt = "2026-12-01T10:00:00Z";
      const taskNew = makeTask("c2", "TSK-C2", "completed", 2000, "medium");
      taskNew.completedAt = "2026-12-08T10:00:00Z";

      const treeNewest = buildTaskTree(
        [taskOld, taskNew],
        [],
        null,
        "completed_at",
        "desc",
      );
      expect(treeNewest.map((n) => n.task.id)).toEqual(["c2", "c1"]);

      const treeOldest = buildTaskTree(
        [taskOld, taskNew],
        [],
        null,
        "completed_at",
        "asc",
      );
      expect(treeOldest.map((n) => n.task.id)).toEqual(["c1", "c2"]);
    });

    it("orders status groups by statusGroupOrder ('desc' progress vs 'asc' workflow)", () => {
      const taskCreated = makeTask("s1", "TSK-S1", "created");
      const taskReady = makeTask("s2", "TSK-S2", "ready");
      const taskInProg = makeTask("s3", "TSK-S3", "in_progress");
      const taskDone = makeTask("s4", "TSK-S4", "completed");

      const tree = buildTaskTree(
        [taskCreated, taskReady, taskInProg, taskDone],
        [],
      );

      const groupsDesc = groupTaskTreeNodes(
        tree,
        "status",
        undefined,
        undefined,
        "desc",
      );
      const keysDesc = groupsDesc.map((g) => g.key);
      expect(keysDesc).toEqual([
        "completed",
        "in_progress",
        "ready",
        "created",
      ]);

      const groupsAsc = groupTaskTreeNodes(
        tree,
        "status",
        undefined,
        undefined,
        "asc",
      );
      const keysAsc = groupsAsc.map((g) => g.key);
      expect(keysAsc).toEqual(["created", "ready", "in_progress", "completed"]);
    });
  });
});
