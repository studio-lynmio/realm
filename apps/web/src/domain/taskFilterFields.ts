import { TASK_STATUSES_BY_PHASE } from "./stateMachine";
import {
  getServiceConnectorPrefLabel,
  getTaskFunctionalClassPrefLabel,
  getTaskStructuralClassPrefLabel,
  SERVICE_CONNECTOR_TYPES,
  TASK_FUNCTIONAL_CLASSES,
  TASK_STRUCTURAL_CLASSES,
} from "./taskTaxonomy";
import { TASK_KINDS, TASK_PRIORITIES, TASK_TYPES } from "./types";

export interface FieldOption<V = string> {
  name?: string;
  value: V;
  label: string;
}

export interface FieldOptionGroup<O extends FieldOption = FieldOption> {
  label: string;
  options: O[];
}

export interface FieldOperator {
  name: string;
  label: string;
}

export interface Field {
  name: string;
  label: string;
  datatype?: string;
  operators?: readonly FieldOperator[];
  values?: readonly FieldOption[] | readonly FieldOptionGroup[];
  defaultValue?: unknown;
  placeholder?: string;
  [key: string]: unknown;
}

export const OPERATORS = {
  EQUAL: { name: "=", label: "=" },
  NOT_EQUAL: { name: "!=", label: "!=" },
  IN: { name: "in", label: "in" },
  NOT_IN: { name: "notIn", label: "not in" },
  LESS_THAN: { name: "<", label: "<" },
  LESS_THAN_OR_EQUAL: { name: "<=", label: "<=" },
  GREATER_THAN: { name: ">", label: ">" },
  GREATER_THAN_OR_EQUAL: { name: ">=", label: ">=" },
  NULL: { name: "null", label: "is empty" },
  NOT_NULL: { name: "notNull", label: "is not empty" },
} as const;

export const TASK_FILTER_FIELDS: readonly Field[] = [
  {
    name: "availability",
    label: "Availability",
    operators: [OPERATORS.EQUAL],
    values: [
      { name: "available", value: "available", label: "Available" },
      { name: "remaining", value: "remaining", label: "Remaining" },
    ],
    defaultValue: "available",
  },
  {
    name: "dependency",
    label: "Dependency",
    operators: [
      OPERATORS.EQUAL,
      OPERATORS.NOT_EQUAL,
      OPERATORS.IN,
      OPERATORS.NOT_IN,
    ],
    values: [
      { name: "blocked", value: "blocked", label: "Blocked" },
      { name: "blocking", value: "blocking", label: "Blocking" },
      { name: "none", value: "none", label: "None" },
    ],
    defaultValue: "blocked",
  },
  {
    name: "lifecyclePhase",
    label: "Lifecycle Phase",
    operators: [
      OPERATORS.EQUAL,
      OPERATORS.NOT_EQUAL,
      OPERATORS.IN,
      OPERATORS.NOT_IN,
    ],
    values: [
      { name: "initial", value: "initial", label: "Initial" },
      { name: "active", value: "active", label: "Active" },
      { name: "suspended", value: "suspended", label: "Suspended" },
      { name: "final", value: "final", label: "Final" },
    ],
    defaultValue: "active",
  },
  {
    name: "status",
    label: "Status",
    operators: [
      OPERATORS.EQUAL,
      OPERATORS.NOT_EQUAL,
      OPERATORS.IN,
      OPERATORS.NOT_IN,
    ],
    values: [
      {
        label: "Initial",
        options: TASK_STATUSES_BY_PHASE.initial.map((s) => ({
          name: s,
          value: s,
          label: s,
        })),
      },
      {
        label: "Active",
        options: TASK_STATUSES_BY_PHASE.active.map((s) => ({
          name: s,
          value: s,
          label: s,
        })),
      },
      {
        label: "Suspended",
        options: TASK_STATUSES_BY_PHASE.suspended.map((s) => ({
          name: s,
          value: s,
          label: s,
        })),
      },
      {
        label: "Final",
        options: TASK_STATUSES_BY_PHASE.final.map((s) => ({
          name: s,
          value: s,
          label: s,
        })),
      },
    ],
    defaultValue: "ready",
  },
  {
    name: "actualOwner",
    label: "Actual Owner",
    operators: [
      OPERATORS.EQUAL,
      OPERATORS.NOT_EQUAL,
      OPERATORS.NULL,
      OPERATORS.NOT_NULL,
    ],
    defaultValue: "$me",
  },
  {
    name: "priority",
    label: "Priority",
    operators: [
      OPERATORS.EQUAL,
      OPERATORS.NOT_EQUAL,
      OPERATORS.IN,
      OPERATORS.NOT_IN,
    ],
    values: TASK_PRIORITIES.map((p) => ({
      name: p,
      value: p,
      label: p === "none" ? "None" : p.charAt(0).toUpperCase() + p.slice(1),
    })),
    defaultValue: "medium",
  },
  {
    name: "taskStructuralClass",
    label: "Task Structural Class",
    operators: [OPERATORS.EQUAL, OPERATORS.NOT_EQUAL, OPERATORS.IN],
    values: TASK_STRUCTURAL_CLASSES.map((k) => ({
      name: k,
      value: k,
      label: getTaskStructuralClassPrefLabel(k),
    })),
    defaultValue: "abstract_task",
  },
  {
    name: "taskFunctionalClass",
    label: "Task Functional Class",
    operators: [
      OPERATORS.EQUAL,
      OPERATORS.NOT_EQUAL,
      OPERATORS.IN,
      OPERATORS.NOT_IN,
    ],
    values: TASK_FUNCTIONAL_CLASSES.map((t) => ({
      name: t,
      value: t,
      label: getTaskFunctionalClassPrefLabel(t),
    })),
    defaultValue: "modeling",
  },
  {
    name: "serviceConnectorType",
    label: "Service Connector",
    operators: [
      OPERATORS.EQUAL,
      OPERATORS.NOT_EQUAL,
      OPERATORS.IN,
      OPERATORS.NOT_IN,
      OPERATORS.NULL,
      OPERATORS.NOT_NULL,
    ],
    values: SERVICE_CONNECTOR_TYPES.map((c) => ({
      name: c,
      value: c,
      label: getServiceConnectorPrefLabel(c),
    })),
    defaultValue: "mail",
  },
  {
    name: "taskKind",
    label: "Task Kind",
    operators: [OPERATORS.EQUAL, OPERATORS.NOT_EQUAL, OPERATORS.IN],
    values: TASK_KINDS.map((k) => ({
      name: k,
      value: k,
      label: k,
    })),
    defaultValue: "task",
  },
  {
    name: "taskType",
    label: "Discipline / Type",
    operators: [
      OPERATORS.EQUAL,
      OPERATORS.NOT_EQUAL,
      OPERATORS.IN,
      OPERATORS.NOT_IN,
    ],
    values: TASK_TYPES.map((t) => ({
      name: t,
      value: t,
      label: t,
    })),
    defaultValue: "modeling",
  },
  {
    name: "contextId",
    label: "Context",
    operators: [
      OPERATORS.EQUAL,
      OPERATORS.NOT_EQUAL,
      OPERATORS.IN,
      OPERATORS.NULL,
      OPERATORS.NOT_NULL,
    ],
  },
  {
    name: "deferUntil",
    label: "Defer Until",
    operators: [
      OPERATORS.LESS_THAN,
      OPERATORS.LESS_THAN_OR_EQUAL,
      OPERATORS.GREATER_THAN,
      OPERATORS.GREATER_THAN_OR_EQUAL,
      OPERATORS.NULL,
      OPERATORS.NOT_NULL,
    ],
    datatype: "date",
  },
  {
    name: "dueAt",
    label: "Due Date",
    operators: [
      OPERATORS.LESS_THAN,
      OPERATORS.LESS_THAN_OR_EQUAL,
      OPERATORS.GREATER_THAN,
      OPERATORS.GREATER_THAN_OR_EQUAL,
      OPERATORS.NULL,
      OPERATORS.NOT_NULL,
    ],
    datatype: "date",
  },
  {
    name: "suspendUntil",
    label: "Suspend Until",
    operators: [
      OPERATORS.LESS_THAN,
      OPERATORS.LESS_THAN_OR_EQUAL,
      OPERATORS.GREATER_THAN,
      OPERATORS.GREATER_THAN_OR_EQUAL,
      OPERATORS.NULL,
      OPERATORS.NOT_NULL,
    ],
    datatype: "date",
  },
  {
    name: "isSkipable",
    label: "Skipable",
    operators: [OPERATORS.EQUAL],
    values: [
      { name: "true", value: "true", label: "True" },
      { name: "false", value: "false", label: "False" },
    ],
    defaultValue: "false",
    datatype: "boolean",
  },
  {
    name: "archived",
    label: "Archived",
    operators: [OPERATORS.EQUAL],
    values: [
      { name: "true", value: "true", label: "True" },
      { name: "false", value: "false", label: "False" },
    ],
    defaultValue: "false",
    datatype: "boolean",
  },
  {
    name: "hasFault",
    label: "Has Fault",
    operators: [OPERATORS.EQUAL],
    values: [
      { name: "true", value: "true", label: "True" },
      { name: "false", value: "false", label: "False" },
    ],
    defaultValue: "false",
    datatype: "boolean",
  },
];
