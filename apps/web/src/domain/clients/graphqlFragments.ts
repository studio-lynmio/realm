import type { AuthSessionContext } from "./clientTypes";

export interface GraphqlResponse<TData> {
  data?: TData;
  errors?: Array<{ message: string }>;
}

export const ENTITY_BASE_FIELDS = `
  id: rowId
  entityKind
  code
  name
  description
  createdBy
  createdAt
  updatedAt
  deletedAt
  archivedAt
  entityIri
  entityType
  jsonldContextIri
  extraProperties
  customData
  asJsonld
`;

export const ASSET_FIELDS = `
  ${ENTITY_BASE_FIELDS}
  lensKeys
  r2ObjectKey
  externalLinks
`;

export const CREATIVE_WORK_FIELDS = `
  ${ENTITY_BASE_FIELDS}
  lensKeys
  externalLinks
`;

export const TASK_FIELDS = `
  ${ENTITY_BASE_FIELDS}
  lensKeys
  hasTaskType
  hasTaskStatus
  hasTaskFunctionalClass
  hasServiceTaskImplementation
  priority
  actualOwnerId
  startAt
  deferUntil
  plannedAt
  dueAt
  completedAt
  estimatedHours
  actualHours
  frameRange
  sortOrder
  isSkipable
  suspendUntil
  outputData
  faultName
  faultData
  externalLinks
`;

export const CONTEXT_FIELDS = `
  ${ENTITY_BASE_FIELDS}
  lensKeys
  sortOrder
  externalLinks
`;

export const PARTICIPANT_FIELDS = `
  ${ENTITY_BASE_FIELDS}
  roleTier
  isActive
`;

export const DOCUMENT_FIELDS = `
  ${ENTITY_BASE_FIELDS}
  lensKeys
  r2ObjectKey
  contentJson
  contentMd
  externalLinks
`;

export function buildAuthHeaders(
  auth: AuthSessionContext,
): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (auth.accessToken) {
    headers.Authorization = `Bearer ${auth.accessToken}`;
  } else if (import.meta.env.DEV) {
    headers["x-dev-role"] = auth.role;
    if (auth.sub) {
      headers["x-dev-sub"] = auth.sub;
    }
  }
  return headers;
}
