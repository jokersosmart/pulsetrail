# PulseTrail: Journey completion query budget

Status: proposed implementation, user-authorized isolated candidate branch; base `2913077ac21af087252dffb072cc1e92fcffb37f`. No AgentQ governance branch or existing PR/issue was present at inspection; scope recorded on this candidate branch, not a fabricated formal AgentQ claim. Product authority: [PRD](../../PRD.md) §4.1, 4.3, 4.4, 5, 6, 9.

**Intent**: retain existing journey completion, dashboard stats, private paths, achievements and user isolation while avoiding unnecessary retrieval of raw/snapped GPS for aggregate-only logic.

- FR-001: finishJourney achievement count shall use only capped count, retaining legacy max 5,000; no path/record transfer for this calculation. Truly selected per-user rows only.
- FR-002: daily mission progress shall use per-user/day sum of distance and maximum speed, preserving zero-empty, nonnegative max, rounding, percentages and existing response semantics. DB aggregate numbers must be safely representable; no silent false zero/overflow.
- FR-003: streak shall use distinct activity dates scoped to user; existing getDateStreak semantics and order/dedup remain unchanged.
- FR-004: dashboard/history routes still return the existing actual journey objects for map/display; never change private raw or snapped path preservation, consent or masking. Keep mutation, XP, rewards, idempotence, transaction ordering and returned API shape unchanged. Known concurrency risks are separate scope, not fixed here.
- FR-005: each query uses an independently testable helper; no new dependencies, schema migrations, deployment or data change required. Failures preserve existing explicit error behavior; do not synthesize success from absent/invalid aggregates.

Acceptance: synthetic baseline six workloads including no rows, one zero row, missing dates, 200, 1000 gap, 5200/cap and separate user. Compare legacy same output (54 checks). Native MySQL/Drizzle + tRPC test (typecheck and Vitest), idempotent repeat and privacy tests, no source changes, ensure raw query still used where necessary; actual production cost/latency not claimed. Same hardware/load data for benchmark. Empty synthetic case can return two tiny aggregate rows; do not hide this.
