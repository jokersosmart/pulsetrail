# Tasks and handoff

Scope receipt: explicitly user-authorized candidate isolated branch, `lee/pulsetrail-query-budget-2913077`, base `2913077ac21af087252dffb072cc1e92fcffb37f`; main only at initial check, zero PR/issues, no AgentQ governance branch. This is a project-local scoped handoff, not formal AgentQ enrollment/claim or production close.

- [x] QB-01 baseline / six synthetic queries / evidence backup (54/54, real SQLite not MySQL).
- [x] QB-02 red route/query test then count-only helper and use in finishJourney.
- [x] QB-03 daily aggregate helper and consumption; preserve complete map/history.
- [x] QB-04 distinct-date helper; preserve streak; combined verification.
- [ ] QB-05 official full typecheck, Vitest, MySQL/tRPC + privacy regression, validate query plan and actual metrics, independent review and normal merge/closure. No deployment.

See [report](../../docs/reports/2026-12-31-query-budget-baseline.md), [probe](evidence/probe.py), [observations](evidence/observations.json). To reproduce in separate working directory, copy evidence/probe.py and create source/ containing db.ts, schema.ts, tracker.ts, game.ts from the exact base SHA; verify Git blob hash in probe. Run python probe.py; timing is environment-dependent. Preserve original evidence.

Candidate route red 3 fail/3 pass → 6/6, full suite 48 pass/2 explicit native MySQL integration skipped, typecheck exit 0, actual generated SQL replay 54/54 on synthetic SQLite. Native MySQL 8.4.13 initialized privately but socket bind denied in runtime; actual DB/tRPC execution and independent review remain required before merge. No main changes.

Post-review follow-up: two independent scoped reviews of exact head 2f14234 passed valid-data code contract, NOT production Gate. Three no-DB tests failed then pass after explicit unavailable error; five isolated MySQL identity controls pass; full typecheck passed, 56 tests passed, 2 actual MySQL still skipped. Review the new head before any production merge. See docs/reports/2026-12-31-query-budget-review-followup.md.
