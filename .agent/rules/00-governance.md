# Governance & Spec-First Rules

1. **Repository Boundary**: Keep `realm` strictly focused on application code, pure W3C ontology (`lynmio-profile.ttl` + `lynmio-shapes.shacl.ttl`), and database schemas. Never add Kubernetes/Argo CD manifests belonging to `studio-lynmio/k8s-gitops`.
2. **Spec-First**: Follow `VocBench/SHACL pure W3C ontology -> generated contracts -> DB migrations & pgTAP -> PostGraphile api schema -> graphql-codegen -> React UI`. Do not bypass schema layers with ad-hoc untyped endpoints.
3. **Roadmap Discipline**: Only implement work scoped to the active phase. Do not scaffold future-phase business tables, routes, or pages prematurely.
4. **Verification Gate**: Always run `pnpm verify` before concluding any task or commit, and ensure 0 errors.
