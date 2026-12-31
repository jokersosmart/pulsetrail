# Plan

1. Freeze existing source and measured synthetic proof, no real GPS/database or external service.
2. Write failing route/query contract tests against base, retaining positive history/tenant/mission controls. Add only aggregate helpers and change explicit consumers; preserve existing exported retrieval helpers for compatibility. Use SQL query builder with user scope and explicit capped count; aggregate decode handles numeric string and safe integer.
3. Test each of count, daily aggregate, dates independently and combined; validate generated SQL with real Drizzle when dependencies available; typecheck/Vitest full suite and actual MySQL before merge. No schema migration; atomic mutation safety/XP semantics out of scope.
4. Record exact git commits and remote readback. Revert candidate commits or drop isolated branch if not accepted; never force overwrite main. On competing work, stop and hand off. No automatic deployment or closing task without evidence.
