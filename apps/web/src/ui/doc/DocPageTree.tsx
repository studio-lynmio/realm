import type { InputRef, TreeDataNode, TreeProps } from "antd";
import {
  App,
  Button,
  Dropdown,
  Input,
  type MenuProps,
  Tag,
  Tooltip,
  Tree,
} from "antd";
import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FIELD_ICONS,
  IconAdd,
  IconCheck,
  IconChevronDown,
  IconCopyLink,
  IconGroup,
  IconMore,
  IconPage,
  IconRename,
  IconSearch,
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

function getAllKeys(nodes: DocTreeNodeData[]): string[] {
  const keys: string[] = [];
  const traverse = (items: DocTreeNodeData[]) => {
    for (const item of items) {
      keys.push(item.key);
      if (item.children && item.children.length > 0) {
        traverse(item.children);
      }
    }
  };
  traverse(nodes);
  return keys;
}

function getAllParentKeys(nodes: DocTreeNodeData[]): string[] {
  const keys: string[] = [];
  const traverse = (items: DocTreeNodeData[]) => {
    for (const item of items) {
      if (item.children && item.children.length > 0) {
        keys.push(item.key);
        traverse(item.children);
      }
    }
  };
  traverse(nodes);
  return keys;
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
  const { message } = App.useApp();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [showSearch, setShowSearch] = useState(false);
  const searchInputRef = useRef<InputRef>(null);

  const [groupByContext, setGroupByContext] = useState<boolean>(() => {
    const saved = localStorage.getItem("realm.docsGroupByContext");
    if (saved !== null) {
      return saved === "true";
    }
    return true;
  });

  const [collapsedGroupKeys, setCollapsedGroupKeys] = useState<Set<string>>(
    () => new Set(),
  );

  const allNodes = useMemo(() => {
    if (groupByContext && contextGroups && contextGroups.length > 0) {
      return contextGroups.flatMap((g) => g.treeData);
    }
    return treeData;
  }, [groupByContext, contextGroups, treeData]);

  const [expandedKeys, setExpandedKeys] = useState<string[]>(() =>
    getAllParentKeys(allNodes),
  );

  // Auto-expand newly added parent nodes
  useEffect(() => {
    const parentKeys = getAllParentKeys(allNodes);
    setExpandedKeys((prev) => {
      const existing = new Set(prev);
      let changed = false;
      for (const pk of parentKeys) {
        if (!existing.has(pk)) {
          existing.add(pk);
          changed = true;
        }
      }
      return changed ? Array.from(existing) : prev;
    });
  }, [allNodes]);

  useEffect(() => {
    if (showSearch) {
      setTimeout(() => {
        searchInputRef.current?.focus();
      }, 50);
    }
  }, [showSearch]);

  const handleToggleGroupByContext = useCallback(() => {
    setGroupByContext((prev) => {
      const next = !prev;
      localStorage.setItem("realm.docsGroupByContext", String(next));
      return next;
    });
  }, []);

  const handleToggleGroup = useCallback((groupKey: string) => {
    setCollapsedGroupKeys((prev) => {
      const next = new Set(prev);
      if (next.has(groupKey)) {
        next.delete(groupKey);
      } else {
        next.add(groupKey);
      }
      return next;
    });
  }, []);

  const handleExpandAll = useCallback(() => {
    setCollapsedGroupKeys(new Set());
    setExpandedKeys(getAllKeys(allNodes));
  }, [allNodes]);

  const handleCollapseAll = useCallback(() => {
    if (contextGroups) {
      setCollapsedGroupKeys(new Set(contextGroups.map((g) => g.key)));
    }
    setExpandedKeys([]);
  }, [contextGroups]);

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

  const handleCopyLink = useCallback(
    (docId: string) => {
      const url = new URL(window.location.href);
      url.searchParams.set("view", "pages");
      url.searchParams.set("doc", docId);
      void navigator.clipboard.writeText(url.toString());
      void message.success("Page link copied to clipboard");
    },
    [message],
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
          {
            key: "copy-link",
            label: "Copy link",
            icon: <IconCopyLink size={13} />,
            onClick: () => handleCopyLink(node.key),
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
          <Dropdown
            key={`dropdown-${node.key}`}
            trigger={["contextMenu"]}
            menu={{ items: menuItems }}
          >
            <div
              key={`content-${node.key}`}
              role="treeitem"
              tabIndex={-1}
              onContextMenu={(e) => {
                e.stopPropagation();
              }}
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
          </Dropdown>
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
      handleCopyLink,
      onDeleteDoc,
    ],
  );

  const antdTreeData = useMemo(() => {
    return renderTreeNodes(treeData, false);
  }, [treeData, renderTreeNodes]);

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

  const moreMenuItems: MenuProps["items"] = [
    {
      key: "group-by-context",
      label: (
        <span
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            minWidth: 150,
          }}
        >
          <span>Group by Context</span>
          {groupByContext && <IconCheck size={12} color="#1677ff" />}
        </span>
      ),
      icon: <IconGroup size={13} />,
      onClick: handleToggleGroupByContext,
    },
    { type: "divider" },
    {
      key: "expand-all",
      label: "Expand all",
      onClick: handleExpandAll,
    },
    {
      key: "collapse-all",
      label: "Collapse all",
      onClick: handleCollapseAll,
    },
  ];

  const createMenuProps: MenuProps = {
    items: [
      {
        key: "create-page",
        label: "Page",
        icon: <IconPage size={13} />,
        onClick: () => onCreateDoc(null),
      },
      { type: "divider" },
      {
        key: "embed-docs",
        disabled: true,
        label: (
          <span
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <span>Embed Docs / URL</span>
            <Tag
              bordered={false}
              style={{
                margin: 0,
                fontSize: 10,
                padding: "0 4px",
                backgroundColor: "rgba(255, 255, 255, 0.08)",
                color: "#888888",
              }}
            >
              Soon
            </Tag>
          </span>
        ),
      },
      {
        key: "pdf-file",
        disabled: true,
        label: (
          <span
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <span>PDF / File</span>
            <Tag
              bordered={false}
              style={{
                margin: 0,
                fontSize: 10,
                padding: "0 4px",
                backgroundColor: "rgba(255, 255, 255, 0.08)",
                color: "#888888",
              }}
            >
              Soon
            </Tag>
          </span>
        ),
      },
      {
        key: "whiteboard",
        disabled: true,
        label: (
          <span
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <span>Whiteboard</span>
            <Tag
              bordered={false}
              style={{
                margin: 0,
                fontSize: 10,
                padding: "0 4px",
                backgroundColor: "rgba(255, 255, 255, 0.08)",
                color: "#888888",
              }}
            >
              Soon
            </Tag>
          </span>
        ),
      },
      {
        key: "sheet",
        disabled: true,
        label: (
          <span
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <span>Sheet</span>
            <Tag
              bordered={false}
              style={{
                margin: 0,
                fontSize: 10,
                padding: "0 4px",
                backgroundColor: "rgba(255, 255, 255, 0.08)",
                color: "#888888",
              }}
            >
              Soon
            </Tag>
          </span>
        ),
      },
    ],
  };

  return (
    <div
      className="doc-page-tree"
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        backgroundColor: "#141414",
        borderRight: "1px solid rgba(255, 255, 255, 0.07)",
        userSelect: "none",
      }}
    >
      <div
        style={{
          padding: "10px 12px 6px 12px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderBottom: "1px solid rgba(255, 255, 255, 0.05)",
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
        <div style={{ display: "flex", alignItems: "center", gap: 2 }}>
          <Tooltip title="Search pages">
            <Button
              type="text"
              size="small"
              icon={<IconSearch size={13} />}
              onClick={() => {
                setShowSearch((prev) => !prev);
              }}
              style={{
                color: showSearch ? "#1677ff" : "#888888",
                height: 22,
                width: 22,
                padding: 0,
              }}
            />
          </Tooltip>
          <Dropdown menu={{ items: moreMenuItems }} trigger={["click"]}>
            <Button
              type="text"
              size="small"
              icon={<IconMore size={13} />}
              style={{ color: "#888888", height: 22, width: 22, padding: 0 }}
            />
          </Dropdown>
        </div>
      </div>

      {showSearch && onSearchChange && (
        <div style={{ padding: "6px 8px" }}>
          <Input
            ref={searchInputRef}
            size="small"
            placeholder="Search pages... (Esc to close)"
            value={searchValue}
            onChange={(e) => onSearchChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.stopPropagation();
                onSearchChange("");
                setShowSearch(false);
              }
            }}
            allowClear
            prefix={<IconSearch size={12} color="#666666" />}
            style={{
              width: "100%",
              fontSize: 12,
              backgroundColor: "#1c1c1c",
              borderColor: "rgba(255, 255, 255, 0.12)",
            }}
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
            No pages yet. Click Add Page below to create one.
          </div>
        ) : groupByContext && contextGroups && contextGroups.length > 0 ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {contextGroups.map((group, idx) => {
              const groupTreeData = renderTreeNodes(group.treeData, true);
              const isCollapsed = collapsedGroupKeys.has(group.key);

              return (
                <div key={`group-${group.key}`}>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "6px 8px 4px 8px",
                      marginTop: idx === 0 ? 0 : 4,
                      borderBottom: "1px solid rgba(255, 255, 255, 0.05)",
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleGroup(group.key)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        minWidth: 0,
                        overflow: "hidden",
                        border: "none",
                        background: "none",
                        padding: 0,
                        cursor: "pointer",
                        flex: 1,
                        textAlign: "left",
                        userSelect: "none",
                      }}
                    >
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          transform: isCollapsed
                            ? "rotate(-90deg)"
                            : "rotate(0deg)",
                          transition: "transform 0.15s ease",
                          flexShrink: 0,
                        }}
                      >
                        <IconChevronDown size={11} color="#666666" />
                      </span>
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
                    </button>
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
                  {!isCollapsed &&
                    (group.treeData.length === 0 ? (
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
                        draggable={onMoveDoc ? { icon: false } : false}
                        expandedKeys={expandedKeys}
                        onExpand={(keys) => setExpandedKeys(keys as string[])}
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
                    ))}
                </div>
              );
            })}
          </div>
        ) : (
          <Tree
            blockNode
            draggable={onMoveDoc ? { icon: false } : false}
            expandedKeys={expandedKeys}
            onExpand={(keys) => setExpandedKeys(keys as string[])}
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

      <div
        style={{
          padding: "8px 10px",
          borderTop: "1px solid rgba(255, 255, 255, 0.06)",
          display: "flex",
          alignItems: "center",
          gap: 4,
        }}
      >
        <Button
          type="text"
          size="small"
          icon={<IconAdd size={13} />}
          onClick={() => onCreateDoc(null)}
          style={{
            flex: 1,
            height: 28,
            display: "flex",
            alignItems: "center",
            justifyContent: "flex-start",
            padding: "0 8px",
            backgroundColor: "rgba(255, 255, 255, 0.04)",
            color: "#cccccc",
            fontSize: 12,
            borderRadius: 4,
          }}
        >
          Add Page
        </Button>
        <Dropdown
          menu={createMenuProps}
          trigger={["click"]}
          placement="topRight"
        >
          <Button
            type="text"
            size="small"
            icon={<IconChevronDown size={12} />}
            style={{
              width: 28,
              height: 28,
              padding: 0,
              backgroundColor: "rgba(255, 255, 255, 0.04)",
              color: "#888888",
              borderRadius: 4,
            }}
          />
        </Dropdown>
      </div>
    </div>
  );
};
