# Security & Local Sandbox Isolation

1. **Zero Plaintext Secrets**: Never write, print, or commit real API keys, JWT secrets, OIDC client secrets, or database passwords. Keep `.env` and `.env.local` gitignored.
2. **Local Sandbox Only**: Local PostgreSQL (`docker-compose.yml`) binds exclusively to `127.0.0.1:5432` and serves `realm_dev` and `realm_test`. Never configure local environments to connect directly to production CloudNativePG.
3. **Production Secret Management**: Production secrets live in Infisical and are synced by External Secrets Operator inside `studio-lynmio/k8s-gitops`, never in this repository.
