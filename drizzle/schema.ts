import {
  boolean,
  index,
  int,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";

/** Core user table backing the Manus OAuth flow. */
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

/** A completed GPS movement session. Distances are kept as integer metres for precision. */
export const journeys = mysqlTable(
  "journeys",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId").notNull(),
    sessionKey: varchar("sessionKey", { length: 80 }).notNull(),
    activityDate: varchar("activityDate", { length: 10 }).notNull(),
    startedAt: timestamp("startedAt").notNull(),
    endedAt: timestamp("endedAt").notNull(),
    distanceMeters: int("distanceMeters").notNull(),
    durationSeconds: int("durationSeconds").notNull(),
    avgSpeedKmhX100: int("avgSpeedKmhX100").notNull(),
    maxSpeedKmhX100: int("maxSpeedKmhX100").notNull(),
    rawPathJson: text("rawPathJson").notNull(),
    snappedPathJson: text("snappedPathJson"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    uniqueIndex("journeys_user_session_unique").on(table.userId, table.sessionKey),
    index("journeys_user_date_idx").on(table.userId, table.activityDate),
  ],
);

/** Aggregate player state used to render a fast personal dashboard. */
export const playerProfiles = mysqlTable(
  "playerProfiles",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId").notNull(),
    totalDistanceMeters: int("totalDistanceMeters").default(0).notNull(),
    totalDurationSeconds: int("totalDurationSeconds").default(0).notNull(),
    totalXp: int("totalXp").default(0).notNull(),
    highestSpeedKmhX100: int("highestSpeedKmhX100").default(0).notNull(),
    currentStreak: int("currentStreak").default(0).notNull(),
    longestStreak: int("longestStreak").default(0).notNull(),
    lastActiveDate: varchar("lastActiveDate", { length: 10 }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [uniqueIndex("player_profiles_user_unique").on(table.userId)],
);

/** A daily distance or speed objective assigned to an individual player. */
export const dailyMissions = mysqlTable(
  "dailyMissions",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId").notNull(),
    missionDate: varchar("missionDate", { length: 10 }).notNull(),
    kind: mysqlEnum("kind", ["distance", "speed"]).notNull(),
    targetValue: int("targetValue").notNull(),
    rewardXp: int("rewardXp").notNull(),
    completed: boolean("completed").default(false).notNull(),
    completedAt: timestamp("completedAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    uniqueIndex("daily_missions_user_date_unique").on(table.userId, table.missionDate),
  ],
);

/** An achievement is only persisted after a real movement milestone is unlocked. */
export const unlockedAchievements = mysqlTable(
  "unlockedAchievements",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId").notNull(),
    achievementKey: varchar("achievementKey", { length: 64 }).notNull(),
    unlockedAt: timestamp("unlockedAt").defaultNow().notNull(),
  },
  table => [
    uniqueIndex("unlocked_achievements_user_key_unique").on(
      table.userId,
      table.achievementKey,
    ),
  ],
);

/** A user-owned circular region that must be hidden whenever a journey is exported. */
export const privacyMasks = mysqlTable(
  "privacyMasks",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId").notNull(),
    label: varchar("label", { length: 80 }).notNull(),
    centerLatE7: int("centerLatE7").notNull(),
    centerLngE7: int("centerLngE7").notNull(),
    radiusMeters: int("radiusMeters").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [index("privacy_masks_user_idx").on(table.userId)],
);

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
export type Journey = typeof journeys.$inferSelect;
export type PlayerProfile = typeof playerProfiles.$inferSelect;
export type DailyMission = typeof dailyMissions.$inferSelect;
export type UnlockedAchievement = typeof unlockedAchievements.$inferSelect;
export type PrivacyMask = typeof privacyMasks.$inferSelect;
