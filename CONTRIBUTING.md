# Contributing

Branches: feat/<issue>-<agent>-<slug>, fix/<issue>-<agent>-<slug>, docs/<issue>-<agent>-<slug>. One task per PR. Base changes invalidate dependent evidence; rebase and rerun affected checks.

Every PR requires independent domain review, ORACLE evidence and Alvaro approval on the current head SHA. SENTINEL reviews auth, risk, execution and workflow changes. QUANT reviews economic assumptions; CHAIN reviews protocol semantics. Self-review does not count. Merge approval never authorizes deployment. No auto-merge or direct main pushes.

Recommended main ruleset: require PR, current code-owner review, dismiss stale approvals, require approval of latest push, resolved conversations, successful checks and no force push/deletion/bypass. Required checks: tests, typecheck, lint, build, dependencies. Set these only once real runs exist. CODEOWNERS requires real GitHub identities; do not put role aliases in it. Multiple code owners do not enforce approval by every role.

These recommendations are not remotely configured: this workspace has no Git remote and the connected GitHub repository list was empty. Founder identity, repository access and plan capabilities must be resolved before protection activation. Until then the founder merges manually. CI does not verify founder identity by itself.
