import type { TreeDataNode, TreeProps } from "antd";
import { Button, Dropdown, Input, type MenuProps, Tooltip, Tree } from "antd";
import type React from "react";
import { useCallback, useMemo, useState } from "react";
import {
  FIELD_ICONS,
  IconAdd,
  IconGroup,
  IconMore,
  IconPage,
  IconRename,
  IconTrash,
} from "../icons";
import "./doc-tree.css";

export interface DocTreeNodeData {
  key: string;
  title: string;
  icon?: string | null | undefined;
  docType: string;
  contextId?: string | null | undefined;
  contextName?: string | null | undefined;
  isLeaf?: boolean | undefined;
  children?: DocTreeNodeData[] | undefined;
}

export interface DocContextGroupData {
  key: string;
  contextId: string | null;
  contextName: string;
  totalCount: number;
  treeData: DocTreeNodeData[];
}

export interface DocPageTreeProps {
  treeData: DocTreeNodeData[];
  contextGroups?: DocContextGroupData[];
  activeContextId?: string | null;
  selectedDocId: string | null;
  onSelectDoc: (docId: string) => void;
  onCreateDoc: (
    parentDocId?: string | null,
    overrideContextId?: string | null,
  ) => void;
  onDeleteDoc?: (docId: string) => void;
  onRenameDoc?: (docId: string, newTitle: string) => void;
  onMoveDoc?: (
    sourceDocId: string,
    targetParentId: string | null,
    dropPosition: number,
  ) => void;
  searchValue?: string;
  onSearchChange?: (val: string) => void;
}

export const DocPageTree: React.FC<DocPageTreeProps> = ({
  treeData,
  contextGroups,
  activeContextId,
  selectedDocId,
  onSelectDoc,
  onCreateDoc,
  onDeleteDoc,
  onRenameDoc,
  onMoveDoc,
  searchValue = "",
  onSearchChange,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");

  const [groupByContext, setGroupByContext] = useState<boolean>(() => {
    const saved = localStorage.getItem("realm.docsGroupByContext");
    if (saved !== null) {
      return saved === "true";
    }
    return (contextGroups?.length ?? 0) > 1;
  });

  const handleToggleGroupByContext = useCallback(() => {
    setGroupByContext((prev) => {
      const next = !prev;
      localStorage.setItem("realm.docsGroupByContext", String(next));
      return next;
    });
  }, []);

  const handleStartRename = useCallback((id: string, currentTitle: string) => {
    setEditingId(id);
    setEditingTitle(currentTitle);
  }, []);

  const handleFinishRename = useCallback(
    (id: string) => {
      if (editingTitle.trim() && onRenameDoc) {
        onRenameDoc(id, editingTitle.trim());
      }
      setEditingId(null);
    },
    [editingTitle, onRenameDoc],
  );

  const renderTreeNodes = useCallback(
    (nodes: DocTreeNodeData[], isGrouped = false): TreeDataNode[] => {
      return nodes.map((node) => {
        const isSelected = selectedDocId === node.key;
        const isEditing = editingId === node.key;

        const menuItems: MenuProps["items"] = [
          {
            key: "add-subpage",
            label: "Add subpage",
            icon: <IconAdd size={13} />,
            onClick: () => onCreateDoc(node.key),
          },
          {
            key: "rename",
            label: "Rename",
            icon: <IconRename size={13} />,
            onClick: () => handleStartRename(node.key, node.title),
          },
          ...(onDeleteDoc
            ? [
                { type: "divider" as const },
                {
                  key: "delete",
                  label: "Delete",
                  danger: true,
                  icon: <IconTrash size={13} />,
                  onClick: () => onDeleteDoc(node.key),
                },
              ]
            : []),
        ];

        const titleContent = isEditing ? (
          <Input
            key={`input-${node.key}`}
            size="small"
            value={editingTitle}
            autoFocus
            onChange={(e) => setEditingTitle(e.target.value)}
            onBlur={() => handleFinishRename(node.key)}
            onPressEnter={() => handleFinishRename(node.key)}
            onClick={(e) => e.stopPropagation()}
            style={{ width: "80%", fontSize: 13, height: 24 }}
          />
        ) : (
          <div
            key={`content-${node.key}`}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              width: "100%",
              paddingRight: 4,
              overflow: "hidden",
              gap: 6,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                minWidth: 0,
                flex: 1,
                overflow: "hidden",
              }}
            >
              <span
                style={{
                  fontSize: 13,
                  display: "inline-flex",
                  alignItems: "center",
                  flexShrink: 0,
                }}
              >
                {node.icon ? (
                  <span>{node.icon}</span>
                ) : (
                  <IconPage size={13} color="#8c8c8c" />
                )}
              </span>
              <span
                style={{
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                  fontSize: 13,
                  fontWeight: isSelected ? 600 : 400,
                  color: isSelected ? "#ffffff" : "#cccccc",
                }}
              >
                {node.title || "Untitled"}
              </span>
              {!isGrouped &&
                node.contextId &&
                node.contextId !== activeContextId &&
                node.contextName && (
                  <span
                    style={{
                      fontSize: 10,
                      color: "#666666",
                      backgroundColor: "#1a1a1a",
                      padding: "1px 5px",
                      borderRadius: 3,
                      border: "1px solid #262626",
                      flexShrink: 0,
                      maxWidth: 80,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {node.contextName}
                  </span>
                )}
            </div>
            <div
              className="doc-tree-node-actions"
              style={{
                display: "flex",
                alignItems: "center",
                gap: 2,
                flexShrink: 0,
              }}
            >
              <Tooltip title="Add subpage">
                <Button
                  type="text"
                  size="small"
                  icon={<IconAdd size={12} />}
                  onClick={(e) => {
                    e.stopPropagation();
                    onCreateDoc(node.key);
                  }}
                  style={{
                    width: 20,
                    height: 20,
                    padding: 0,
                    color: "#888888",
                  }}
                />
              </Tooltip>
              <Dropdown menu={{ items: menuItems }} trigger={["click"]}>
                <Button
                  type="text"
                  size="small"
                  icon={<IconMore size={12} />}
                  onClick={(e) => e.stopPropagation()}
                  style={{
                    width: 20,
                    height: 20,
                    padding: 0,
                    color: "#888888",
                  }}
                />
              </Dropdown>
            </div>
          </div>
        );

        const treeNode: TreeDataNode = {
          key: node.key,
          title: titleContent,
        };
        if (node.children && node.children.length > 0) {
          treeNode.children = renderTreeNodes(node.children, isGrouped);
        }
        return treeNode;
      });
    },
    [
      selectedDocId,
      editingId,
      editingTitle,
      activeContextId,
      onCreateDoc,
      handleStartRename,
      handleFinishRename,
      onDeleteDoc,
    ],
  );

  const antdTreeData = useMemo(() => {
    return renderTreeNodes(treeData, false);
  }, [treeData, renderTreeNodes]);

  const allNodes = useMemo(() => {
    if (groupByContext && contextGroups && contextGroups.length > 0) {
      return contextGroups.flatMap((g) => g.treeData);
    }
    return treeData;
  }, [groupByContext, contextGroups, treeData]);

  const handleDrop: TreeProps["onDrop"] = (info) => {
    if (!onMoveDoc) return;
    const dropKey = String(info.node.key);
    const dragKey = String(info.dragNode.key);
    const dropPos = info.dropPosition;
    const dropToGap = info.dropToGap;

    if (!dropToGap) {
      // Dropped directly on node -> make it a child of dropKey
      onMoveDoc(dragKey, dropKey, 0);
    } else {
      // Dropped before or after dropKey at same level
      const findParent = (
        nodes: DocTreeNodeData[],
        targetKey: string,
        parentId: string | null = null,
      ): string | null | undefined => {
        for (const n of nodes) {
          if (n.key === targetKey) return parentId;
          if (n.children) {
            const res = findParent(n.children, targetKey, n.key);
            if (res !== undefined) return res;
          }
        }
        return undefined;
      };
      const parentId = findParent(allNodes, dropKey) ?? null;
      onMoveDoc(dragKey, parentId, dropPos);
    }
  };

  return (
    <div
      className="doc-page-tree"
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        backgroundColor: "#111111",
        borderRight: "1px solid #1f1f1f",
        userSelect: "none",
      }}
    >
      <div
        style={{
          padding: "10px 12px 6px 12px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderBottom: "1px solid #1a1a1a",
        }}
      >
        <span
          style={{
            fontSize: 11,
            fontWeight: 700,
            textTransform: "uppercase",
            letterSpacing: "0.06em",
            color: "#777777",
          }}
        >
          Pages
        </span>
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <Tooltip
            title={groupByContext ? "Ungroup contexts" : "Group by context"}
          >
            <Button
              type="text"
              size="small"
              icon={<IconGroup size={14} />}
              onClick={handleToggleGroupByContext}
              style={{
                color: groupByContext ? "#1677ff" : "#777777",
                backgroundColor: groupByContext ? "#112233" : "transparent",
                height: 24,
                width: 24,
                padding: 0,
              }}
            />
          </Tooltip>
          <Tooltip title="Create top-level page">
            <Button
              type="text"
              size="small"
              icon={<IconAdd size={14} />}
              onClick={() => onCreateDoc(null)}
              style={{ color: "#aaaaaa", height: 24, width: 24, padding: 0 }}
            />
          </Tooltip>
        </div>
      </div>

      {onSearchChange && (
        <div style={{ padding: "6px 10px" }}>
          <Input.Search
            size="small"
            placeholder="Search pages..."
            value={searchValue}
            onChange={(e) => onSearchChange(e.target.value)}
            allowClear
            style={{ width: "100%" }}
          />
        </div>
      )}

      <div
        style={{
          flex: 1,
          overflowY: "auto",
          padding: "6px 4px",
        }}
      >
        {treeData.length === 0 ? (
          <div
            style={{
              padding: "24px 12px",
              textAlign: "center",
              color: "#555555",
              fontSize: 12,
            }}
          >
            No pages yet. Click + to create one.
          </div>
        ) : groupByContext && contextGroups && contextGroups.length > 0 ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {contextGroups.map((group, idx) => {
              const groupTreeData = renderTreeNodes(group.treeData, true);
              return (
                <div key={`group-${group.key}`}>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "6px 8px 4px 8px",
                      marginTop: idx === 0 ? 0 : 4,
                      borderBottom: "1px solid #1a1a1a",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        minWidth: 0,
                        overflow: "hidden",
                      }}
                    >
                      <FIELD_ICONS.context size={13} color="#888888" />
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 600,
                          textTransform: "uppercase",
                          letterSpacing: "0.04em",
                          color: "#888888",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {group.contextName}
                      </span>
                      <span style={{ fontSize: 10, color: "#555555" }}>
                        {group.totalCount}
                      </span>
                    </div>
                    <Tooltip title={`Add page to ${group.contextName}`}>
                      <Button
                        type="text"
                        size="small"
                        icon={<IconAdd size={12} />}
                        onClick={(e) => {
                          e.stopPropagation();
                          onCreateDoc(null, group.contextId);
                        }}
                        style={{
                          width: 20,
                          height: 20,
                          padding: 0,
                          color: "#888888",
                        }}
                      />
                    </Tooltip>
                  </div>
                  {group.treeData.length === 0 ? (
                    <div
                      style={{
                        padding: "6px 12px",
                        color: "#444444",
                        fontSize: 11,
                      }}
                    >
                      No pages in context
                    </div>
                  ) : (
                    <Tree
                      blockNode
                      draggable={Boolean(onMoveDoc)}
                      selectedKeys={selectedDocId ? [selectedDocId] : []}
                      onSelect={(keys) => {
                        if (keys.length > 0) {
                          onSelectDoc(String(keys[0]));
                        }
                      }}
                      onDrop={handleDrop}
                      treeData={groupTreeData}
                      style={{
                        backgroundColor: "transparent",
                        color: "#cccccc",
                      }}
                    />
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <Tree
            blockNode
            draggable={Boolean(onMoveDoc)}
            selectedKeys={selectedDocId ? [selectedDocId] : []}
            onSelect={(keys) => {
              if (keys.length > 0) {
                onSelectDoc(String(keys[0]));
              }
            }}
            onDrop={handleDrop}
            treeData={antdTreeData}
            style={{
              backgroundColor: "transparent",
              color: "#cccccc",
            }}
          />
        )}
      </div>

      <div style={{ padding: "8px 10px", borderTop: "1px solid #1a1a1a" }}>
        <Button
          type="dashed"
          block
          size="small"
          icon={<IconAdd size={13} />}
          onClick={() => onCreateDoc(null)}
          style={{
            color: "#888888",
            borderColor: "#262626",
            fontSize: 12,
          }}
        >
          Add page
        </Button>
      </div>
    </div>
  );
};
