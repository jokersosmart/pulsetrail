# Tasks and handoff

Scope receipt: explicitly user-authorized candidate isolated branch, `lee/pulsetrail-query-budget-2913077`, base `2913077ac21af087252dffb072cc1e92fcffb37f`; main only at initial check, zero PR/issues, no AgentQ governance branch. This is a project-local scoped handoff, not formal AgentQ enrollment/claim or production close.

- [x] QB-01 baseline / six synthetic queries / evidence backup (54/54, real SQLite not MySQL).
- [ ] QB-02 red route/query test then count-only helper and use in finishJourney.
- [ ] QB-03 daily aggregate helper and consumption; preserve complete map/history.
- [ ] QB-04 distinct-date helper; preserve streak; combined verification.
- [ ] QB-05 official full typecheck, Vitest, MySQL/tRPC + privacy regression, validate query plan and actual metrics, independent review and normal merge/closure. No deployment.

See [report](../../docs/reports/2026-12-31-query-budget-baseline.md), [probe](evidence/probe.py), [observations](evidence/observations.json). To reproduce in separate working directory, copy evidence/probe.py and create source/ containing db.ts, schema.ts, tracker.ts, game.ts from the exact base SHA; verify Git blob hash in probe. Run python probe.py; timing is environment-dependent. Preserve original evidence.
