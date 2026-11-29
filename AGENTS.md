# AlvaroFi engineering rules

Read DEVELOPMENT.md and your agents/<ROLE>/instructions.md before work. A role configuration is not a running agent.

Use one isolated checkout and feature branch per task. Obtain an ATLAS task with base SHA, exact allowed files, dependencies and acceptance criteria. No simultaneous writers to a file. Shared files (package.json, server.mjs, api/app.mjs, models, workflows, execution engine) require an exclusive task lease and domain review. Config ownership is guidance; it does not grant filesystem permissions.

Preserve existing endpoints, frontend and calculations. Data must distinguish live, derived, assumed and unavailable. No private keys, source secrets, write RPC, mainnet transactions or contract deployments. No autonomous deployments. Never merge without founder approval for the current commit.

Run npm test, npm run lint, npm run typecheck, npm run build and npm run build:preview as available. Report failed/unavailable checks honestly. Native TS execution is not typechecking. Use docs/agents/report-template.json. Do not edit tests merely to obtain a pass.
