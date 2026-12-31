import { describe, expect, it } from "vitest";
import { drizzle } from "drizzle-orm/mysql2";
import {
  ACHIEVEMENT_JOURNEY_LIMIT, buildDailyJourneyMetricsQuery,
  buildDistinctActivityDatesQuery, buildJourneyCountQuery,
  decodeDailyJourneyMetrics, decodeIntegerAggregate, decodeJourneyCount,
} from "./journey-stat-queries";

const db = drizzle.mock();
describe("actual Drizzle MySQL query generation: aggregate-only scope", () => {
  it("counts capped IDs without loading or sorting paths", () => {
    const query = buildJourneyCountQuery(db, 7).toSQL();
    expect(query.params).toEqual([7, ACHIEVEMENT_JOURNEY_LIMIT]);
    expect(query.sql).toContain("count(*)");
    expect(query.sql).toContain("select `id` from `journeys` where `journeys`.`userId` = ? limit ?");
    expect(query.sql).not.toMatch(/rawPathJson|snappedPathJson|order by/i);
  });
  it("sums and maximizes only the current user's exact date", () => {
    const query = buildDailyJourneyMetricsQuery(db, 7, "2026-01-02").toSQL();
    expect(query.params).toEqual([7, "2026-01-02"]);
    expect(query.sql).toContain("coalesce(sum(`distanceMeters`), 0)");
    expect(query.sql).toContain("coalesce(max(`maxSpeedKmhX100`), 0)");
    expect(query.sql).toContain("`journeys`.`userId` = ? and `journeys`.`activityDate` = ?");
    expect(query.sql).not.toMatch(/rawPathJson|snappedPathJson/i);
  });
  it("selects only distinct dates for the current user", () => {
    const query = buildDistinctActivityDatesQuery(db, 42).toSQL();
    expect(query.params).toEqual([42]);
    expect(query.sql).toContain("select distinct `activityDate` from `journeys`");
    expect(query.sql).toContain("`journeys`.`userId` = ?");
    expect(query.sql).not.toMatch(/rawPathJson|snappedPathJson/i);
  });
});
describe("aggregate integer decoding", () => {
  it("accepts MySQL integer-like strings, boundaries and genuine zero", () => {
    expect(decodeJourneyCount("5000")).toBe(5000);
    expect(decodeJourneyCount(0)).toBe(0);
    expect(decodeDailyJourneyMetrics({ distanceMeters: "0", maxSpeedKmhX100: 0 }))
      .toEqual({ distanceMeters: 0, maxSpeedKmhX100: 0 });
    expect(decodeDailyJourneyMetrics({ distanceMeters: "1234", maxSpeedKmhX100: "2000" }))
      .toEqual({ distanceMeters: 1234, maxSpeedKmhX100: 2000 });
    expect(decodeDailyJourneyMetrics({ distanceMeters: "-1", maxSpeedKmhX100: -2 }))
      .toEqual({ distanceMeters: -1, maxSpeedKmhX100: 0 });
  });
  it.each([null, undefined, "", "1e3", "1.1", "9007199254740992", true, NaN, Infinity])(
    "does not silently accept invalid/unsafe input %s",
    value => expect(() => decodeIntegerAggregate(value, "test")).toThrow(),
  );
  it("rejects an impossible count instead of silently granting a capped value", () => {
    expect(() => decodeJourneyCount(-1)).toThrow();
    expect(() => decodeJourneyCount(5001)).toThrow();
  });
});
