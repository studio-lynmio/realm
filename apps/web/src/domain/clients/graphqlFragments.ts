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
  status
  customAttrs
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
  assetType
  versionLabel
  dccSoftware
  usdPath
  r2ObjectKey
  mimeType
  byteSize
  checksumSha256
  contextId
  externalLinks
  notes
`;

export const TASK_FIELDS = `
  ${ENTITY_BASE_FIELDS}
  lensKeys
  taskFunctionalClass
  taskStructuralClass
  serviceConnectorType
  hasTaskType
  hasTaskStatus
  hasTaskFunctionalClass
  hasServiceTaskImplementation
  priority
  assigneeId
  contextId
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
  notes
`;

export const CONTEXT_FIELDS = `
  ${ENTITY_BASE_FIELDS}
  lensKeys
  contextType
  parentContextId
  frameStart
  frameEnd
  fps
  sortOrder
  externalLinks
  notes
`;

export const PARTICIPANT_FIELDS = `
  ${ENTITY_BASE_FIELDS}
  participantType
  roleTier
  department
  isActive
`;

export const CHANNEL_FIELDS = `
  ${ENTITY_BASE_FIELDS}
  lensKeys
  channelType
  platform
  channelUrl
  targetRegion
  ownerId
`;

export const DOCUMENT_FIELDS = `
  ${ENTITY_BASE_FIELDS}
  lensKeys
  docType
  parentDocId
  contextId
  sortOrder
  icon
  contentJson
  contentMd
  notes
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
