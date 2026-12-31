import { afterEach, describe, expect, it, vi } from "vitest";
import { getDailyJourneyMetrics, getDistinctUserActivityDates, getJourneyCountForAchievements } from "./db.ts";

describe("Query-budget metrics distinguish unavailable DB from an empty result", () => {
  afterEach(() => vi.unstubAllEnvs());
  it.each([
    ["count", () => getJourneyCountForAchievements(7)],
    ["daily aggregate", () => getDailyJourneyMetrics(7, "2026-01-02")],
    ["distinct dates", () => getDistinctUserActivityDates(7)],
  ] as const)("refuses to fabricate %s when the database is not configured", async (_name, read) => {
    vi.stubEnv("DATABASE_URL", "");
    await expect(read()).rejects.toThrow("Journey statistics database unavailable");
  });
});
