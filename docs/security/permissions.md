# Permissions

Workers: read assigned source, edit leased paths, run unprivileged fixture tests. No credentials, private keys, real transactions, deployments or merge rights. Role configs do not enforce permissions; use separate worktrees/containers and a future scoped broker.

CI uses contents: read and pull_request, never privileged pull_request_target execution. No secrets are injected. No deployment workflow exists. Dependency updates and workflow changes require SENTINEL and founder review. Future release credentials must live behind a founder-controlled environment or manual host-side approval. Application bearer paper tokens are not production authentication.
