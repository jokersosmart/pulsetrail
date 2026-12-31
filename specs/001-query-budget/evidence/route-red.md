# Red baseline before product changes

Frozen lock install pnpm 10.4.1, Vitest 2.1.9, Node 24.24.0. Source at `5a4eaf0268df505634144fb3c1cc5e52ef974331`; added same-case route test, no code changed. `env -u DATABASE_URL NODE_ENV=test ./node_modules/.bin/vitest run server/routers/tracker.queryBudget.test.ts` exit 1; **3 failed, 3 passed** in 2.46 s.

- finishJourney: expected scoped count function called with synthetic user ID 7, actual 0 calls.
- dashboard and empty speed mission: expected daily aggregate function with synthetic user ID 7/date, actual 0 calls.
- positive history (full private route), replay (no extra progress), mission completion controls passed.

Actual raw red log SHA256 `9ba806430f61f2e084215451574d3bdbb7715bae9490ec14d151fc8b61c63b96`; scope isolated/no MySQL or live data, Vitest mocks DB. Test blob `e1838cd330929fbaea137bb76fceb6b047468811`.
