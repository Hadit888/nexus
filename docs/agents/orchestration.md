# ATLAS v1 specification (manual orchestration)

Receive founder objective → inspect baseline → define acceptance criteria → split tasks by owned paths → resolve shared contracts → assign role and isolated checkout → record dependencies and exact path leases → collect reports → verify evidence on head SHA → request independent domain/security/QA review → prepare founder decision packet.

Task states: proposed, scoped, assigned, implementing, blocked, awaiting_review, awaiting_founder, ready_to_merge, completed, cancelled. A state transition requires evidence; model text alone cannot grant approval. Completion requires every criterion and no unresolved blocker. Reports include commands, exit codes, fixture/live distinction and missing integrations.

ATLAS is the only task lease coordinator. No overlapping exact-file leases. New shared schema merges first; consumers rebase. Conflicts return to the owner, never last-writer-wins. Retry maximum two, then escalate. On interrupted work preserve branch and report checkpoint. No worker shares a writable checkout. This policy is documented; OS isolation and lease enforcement are not yet implemented.

First mission: HLB-01 hardening. Existing HLB code is a local paper foundation, not a greenfield rewrite. CHAIN verifies real endpoints and factory identities; QUANT validates net yield/CL assumptions; FORGE reviews session isolation; NOVA checks rendered UI; SENTINEL reviews fail-closed execution; ORACLE expands independent tests. ATLAS schedules shared changes serially.
