import { and, desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import {
  DailyMission,
  InsertUser,
  Journey,
  PlayerProfile,
  PrivacyMask,
  UnlockedAchievement,
  dailyMissions,
  journeys,
  playerProfiles,
  privacyMasks,
  unlockedAchievements,
  users,
} from "../drizzle/schema.ts";
import { getMissionBlueprint } from "../shared/game.ts";
import { ENV } from "./_core/env";
import {
  buildDailyJourneyMetricsQuery,
  buildDistinctActivityDatesQuery,
  buildJourneyCountQuery,
  decodeDailyJourneyMetrics,
  decodeJourneyCount,
  type DailyJourneyMetrics,
} from "./journey-stat-queries.ts";

let _db: ReturnType<typeof drizzle> | null = null;

export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = drizzle(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) throw new Error("User openId is required for upsert");
  const db = await getDb();
  if (!db) return;

  const values: InsertUser = { openId: user.openId, lastSignedIn: new Date() };
  const updateSet: Record<string, unknown> = { lastSignedIn: new Date() };
  (["name", "email", "loginMethod"] as const).forEach(field => {
    if (user[field] !== undefined) {
      values[field] = user[field] ?? null;
      updateSet[field] = user[field] ?? null;
    }
  });
  values.role = user.role ?? (user.openId === ENV.ownerOpenId ? "admin" : "user");
  updateSet.role = values.role;
  await db.insert(users).values(values).onDuplicateKeyUpdate({ set: updateSet });
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
  return result[0];
}

export async function getOrCreatePlayerProfile(userId: number): Promise<PlayerProfile | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  await db
    .insert(playerProfiles)
    .values({ userId })
    .onDuplicateKeyUpdate({ set: { updatedAt: new Date() } });
  const result = await db
    .select()
    .from(playerProfiles)
    .where(eq(playerProfiles.userId, userId))
    .limit(1);
  return result[0];
}

export async function getOrCreateDailyMission(
  userId: number,
  missionDate: string,
): Promise<DailyMission | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const blueprint = getMissionBlueprint(missionDate);
  await db
    .insert(dailyMissions)
    .values({ userId, missionDate, ...blueprint })
    .onDuplicateKeyUpdate({ set: { missionDate } });
  const result = await db
    .select()
    .from(dailyMissions)
    .where(and(eq(dailyMissions.userId, userId), eq(dailyMissions.missionDate, missionDate)))
    .limit(1);
  return result[0];
}

export async function getRecentJourneys(userId: number, limit = 20): Promise<Journey[]> {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(journeys)
    .where(eq(journeys.userId, userId))
    .orderBy(desc(journeys.startedAt))
    .limit(limit);
}

export async function getJourneyBySession(userId: number, sessionKey: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db
    .select()
    .from(journeys)
    .where(and(eq(journeys.userId, userId), eq(journeys.sessionKey, sessionKey)))
    .limit(1);
  return result[0];
}

export async function createJourney(values: typeof journeys.$inferInsert) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.insert(journeys).values(values);
  const id = Number(result[0].insertId);
  const journey = await db.select().from(journeys).where(eq(journeys.id, id)).limit(1);
  return journey[0];
}

export async function getUserJourneysForDate(userId: number, activityDate: string): Promise<Journey[]> {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(journeys)
    .where(and(eq(journeys.userId, userId), eq(journeys.activityDate, activityDate)));
}

export async function getUserActivityDates(userId: number): Promise<string[]> {
  const db = await getDb();
  if (!db) return [];
  const rows = await db
    .select({ activityDate: journeys.activityDate })
    .from(journeys)
    .where(eq(journeys.userId, userId));
  return rows.map(row => row.activityDate);
}

/** Dedicated aggregate readers preserve the full retrieval helpers used by history/maps. */
export async function getJourneyCountForAchievements(userId: number): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Journey statistics database unavailable");
  const [row] = await buildJourneyCountQuery(db, userId);
  return decodeJourneyCount(row?.value);
}

export async function getDailyJourneyMetrics(userId: number, activityDate: string): Promise<DailyJourneyMetrics> {
  const db = await getDb();
  if (!db) throw new Error("Journey statistics database unavailable");
  const [row] = await buildDailyJourneyMetricsQuery(db, userId, activityDate);
  if (!row) throw new Error("Daily journey metrics query returned no aggregate row");
  return decodeDailyJourneyMetrics(row);
}

export async function getDistinctUserActivityDates(userId: number): Promise<string[]> {
  const db = await getDb();
  if (!db) throw new Error("Journey statistics database unavailable");
  const rows = await buildDistinctActivityDatesQuery(db, userId);
  return rows.map(row => row.activityDate);
}

export async function getUnlockedAchievements(userId: number): Promise<UnlockedAchievement[]> {
  const db = await getDb();
  if (!db) return [];
  return db
    .select()
    .from(unlockedAchievements)
    .where(eq(unlockedAchievements.userId, userId))
    .orderBy(desc(unlockedAchievements.unlockedAt));
}

export async function saveAchievements(userId: number, achievementKeys: string[]) {
  const db = await getDb();
  if (!db || achievementKeys.length === 0) return;
  await db
    .insert(unlockedAchievements)
    .values(achievementKeys.map(achievementKey => ({ userId, achievementKey })))
    .onDuplicateKeyUpdate({ set: { unlockedAt: new Date() } });
}

export async function updatePlayerProfile(userId: number, values: Partial<typeof playerProfiles.$inferInsert>) {
  const db = await getDb();
  if (!db) return;
  await db.update(playerProfiles).set(values).where(eq(playerProfiles.userId, userId));
}

export async function completeDailyMission(missionId: number) {
  const db = await getDb();
  if (!db) return;
  await db
    .update(dailyMissions)
    .set({ completed: true, completedAt: new Date() })
    .where(eq(dailyMissions.id, missionId));
}

export async function getPrivacyMasks(userId: number): Promise<PrivacyMask[]> {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(privacyMasks).where(eq(privacyMasks.userId, userId)).orderBy(desc(privacyMasks.createdAt));
}

export async function createPrivacyMask(values: typeof privacyMasks.$inferInsert): Promise<PrivacyMask | undefined> {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.insert(privacyMasks).values(values);
  const created = await db.select().from(privacyMasks).where(eq(privacyMasks.id, Number(result[0].insertId))).limit(1);
  return created[0];
}

export async function deletePrivacyMask(userId: number, maskId: number) {
  const db = await getDb();
  if (!db) return false;
  const result = await db.delete(privacyMasks).where(and(eq(privacyMasks.id, maskId), eq(privacyMasks.userId, userId)));
  return result[0].affectedRows > 0;
}
