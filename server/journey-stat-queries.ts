import { and, eq, sql } from "drizzle-orm";
import type { drizzle } from "drizzle-orm/mysql2";
import { journeys } from "../drizzle/schema.ts";

type QueryDatabase = Pick<ReturnType<typeof drizzle>, "select" | "selectDistinct">;

export const ACHIEVEMENT_JOURNEY_LIMIT = 5_000;

export type DailyJourneyMetrics = {
  distanceMeters: number;
  maxSpeedKmhX100: number;
};

/** Count the same capped set as the old list length, without loading or sorting paths. */
export function buildJourneyCountQuery(db: QueryDatabase, userId: number) {
  const capped = db.select({ id: journeys.id }).from(journeys)
    .where(eq(journeys.userId, userId))
    .limit(ACHIEVEMENT_JOURNEY_LIMIT)
    .as("achievement_journeys");
  return db.select({ value: sql<unknown>`count(*)` }).from(capped);
}

/** The two values daily missions consume; no GPS data is selected. */
export function buildDailyJourneyMetricsQuery(db: QueryDatabase, userId: number, activityDate: string) {
  return db.select({
    distanceMeters: sql<unknown>`coalesce(sum(${journeys.distanceMeters}), 0)`,
    maxSpeedKmhX100: sql<unknown>`coalesce(max(${journeys.maxSpeedKmhX100}), 0)`,
  }).from(journeys).where(and(eq(journeys.userId, userId), eq(journeys.activityDate, activityDate)));
}

/** Streak computation already deduplicates and sorts dates; return just distinct dates. */
export function buildDistinctActivityDatesQuery(db: QueryDatabase, userId: number) {
  return db.selectDistinct({ activityDate: journeys.activityDate })
    .from(journeys).where(eq(journeys.userId, userId));
}

/** MySQL can return aggregates as strings. Reject invalid/unsafe data, rather than silently claiming zero. */
export function decodeIntegerAggregate(value: unknown, field: string): number {
  if (typeof value !== "number" && !(typeof value === "string" && /^-?\d+$/.test(value))) {
    throw new Error(`Invalid aggregate: ${field}`);
  }
  const number = Number(value);
  if (!Number.isSafeInteger(number)) throw new Error(`Unsafe aggregate: ${field}`);
  return number;
}

export function decodeJourneyCount(value: unknown): number {
  const count = decodeIntegerAggregate(value, "journey count");
  if (count < 0 || count > ACHIEVEMENT_JOURNEY_LIMIT) throw new Error("Invalid capped journey count");
  return count;
}

export function decodeDailyJourneyMetrics(row: { distanceMeters: unknown; maxSpeedKmhX100: unknown }): DailyJourneyMetrics {
  return {
    distanceMeters: decodeIntegerAggregate(row.distanceMeters, "daily distance"),
    maxSpeedKmhX100: Math.max(0, decodeIntegerAggregate(row.maxSpeedKmhX100, "daily speed")),
  };
}
