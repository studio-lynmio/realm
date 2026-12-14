import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { GraphqlRealmClient } from "../../domain/client";
import type { RealmDataClient } from "../../domain/clients/clientTypes";
import type { SkosConcept, ValidationSchemaRecord } from "../../domain/types";

let defaultClient: RealmDataClient | null = null;

function getDefaultClient(): RealmDataClient {
  if (!defaultClient) {
    defaultClient = new GraphqlRealmClient();
  }
  return defaultClient;
}

export function useSkosConcepts(schemeIri?: string, client?: RealmDataClient) {
  const activeClient = client ?? getDefaultClient();
  return useQuery({
    queryKey: ["ontology", "skosConcepts", schemeIri ?? "all"],
    queryFn: () => activeClient.listSkosConcepts(schemeIri),
    staleTime: Number.POSITIVE_INFINITY,
  });
}

export function useValidationSchemas(
  entityType?: string,
  client?: RealmDataClient,
) {
  const activeClient = client ?? getDefaultClient();
  return useQuery({
    queryKey: ["ontology", "validationSchemas", entityType ?? "all"],
    queryFn: () => activeClient.listValidationSchemas(entityType),
    staleTime: Number.POSITIVE_INFINITY,
  });
}

export interface OntologyMetadataState {
  concepts: readonly SkosConcept[];
  conceptsByScheme: ReadonlyMap<string, readonly SkosConcept[]>;
  conceptsByIri: ReadonlyMap<string, SkosConcept>;
  schemas: readonly ValidationSchemaRecord[];
  schemasByEntityType: ReadonlyMap<string, ValidationSchemaRecord>;
  isLoading: boolean;
  error: Error | null;
}

export function useOntologyMetadata(
  client?: RealmDataClient,
): OntologyMetadataState {
  const conceptsQuery = useSkosConcepts(undefined, client);
  const schemasQuery = useValidationSchemas(undefined, client);

  const concepts = conceptsQuery.data ?? [];
  const schemas = schemasQuery.data ?? [];

  const conceptsByScheme = useMemo(() => {
    const map = new Map<string, SkosConcept[]>();
    for (const concept of concepts) {
      const list = map.get(concept.schemeIri);
      if (list) {
        list.push(concept);
      } else {
        map.set(concept.schemeIri, [concept]);
      }
    }
    return map;
  }, [concepts]);

  const conceptsByIri = useMemo(() => {
    const map = new Map<string, SkosConcept>();
    for (const concept of concepts) {
      map.set(concept.conceptIri, concept);
    }
    return map;
  }, [concepts]);

  const schemasByEntityType = useMemo(() => {
    const map = new Map<string, ValidationSchemaRecord>();
    for (const schema of schemas) {
      map.set(schema.entityType, schema);
    }
    return map;
  }, [schemas]);

  return {
    concepts,
    conceptsByScheme,
    conceptsByIri,
    schemas,
    schemasByEntityType,
    isLoading: conceptsQuery.isLoading || schemasQuery.isLoading,
    error: (conceptsQuery.error ?? schemasQuery.error ?? null) as Error | null,
  };
}
