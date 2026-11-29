# Development

Node >=22.18; Node 22.22.0 used locally. Existing app remains native ES modules with a TypeScript backend. Run npm ci --ignore-scripts to install pinned development tools from package-lock.json. The lockfile was generated and dependencies installed successfully using a writable temporary npm cache.

Commands: npm test; npm run lint; npm run typecheck; npm run build; npm run build:preview; npm start. Open http://localhost:4174. npm run hlb:scan and npm run smoke:live require network access and are separate from deterministic CI.

The initial TS gate uses noEmit and checks backend TS with implicit-any allowed during migration; it is not strict-mode certification. Lint checks source syntax and debug statements using Node, without a new lint dependency. Dependency audit is a vulnerability database check, not a security audit of application logic.

GitHub Actions runs tests, TS checking, lint, build and dependency audit on PR/push. It never deploys or merges. Agents are instruction/configuration files only; scheduling, credential broker, filesystem leases and trusted approval enforcement are future infrastructure. See docs/agents/orchestration.md.
