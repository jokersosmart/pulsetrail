import { afterAll, beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs/promises";
import mysql from "mysql2/promise";
import type { Connection } from "mysql2/promise";
import type { TrpcContext } from "./_core/context";
import { getDateStreak } from "../shared/game.ts";
import { assertIsolatedMySqlIdentity, readExpectedIsolatedMySqlIdentity } from "./testing/isolated-mysql-guard.ts";

// Opt-in test socket for an isolated local server only. Never use a production DATABASE_URL.
const socket = process.env.PULSETRAIL_QB_MYSQL_SOCKET;
const database = `pulsetrail_qb_${process.pid}`;
let root: Connection | undefined;
let created = false;
let conn: Connection | undefined;
let db: typeof import("./db.ts");
let tracker: typeof import("./routers/tracker.ts").trackerRouter;
const priorUrl = process.env.DATABASE_URL;

describe.skipIf(!socket)("local MySQL journey aggregate + tRPC integration", () => {
  beforeAll(async () => {
    if (!socket || priorUrl) throw new Error("Isolated test socket only; DATABASE_URL must be unset");
    const expected = await readExpectedIsolatedMySqlIdentity(socket);
    root = await mysql.createConnection({ user: "root", socketPath: socket });
    const [metadata] = await root.query("SELECT @@server_uuid AS uuid, @@datadir AS datadir, @@socket AS socket, @@skip_networking AS skipNetworking");
    const identity = (metadata as Array<{ uuid: unknown; datadir: unknown; socket: unknown; skipNetworking: unknown }>)[0];
    if (!identity) throw new Error("Missing MySQL server identity");
    assertIsolatedMySqlIdentity(expected, identity);
    await root.query(`CREATE DATABASE \`${database}\``);
    created = true;
    conn = await mysql.createConnection({ user: "root", socketPath: socket, database });
    for (const name of ["0000_bizarre_mister_sinister.sql", "0001_curious_landau.sql", "0002_hot_franklin_storm.sql"]) {
      const migration = await fs.readFile(new URL(`../drizzle/${name}`, import.meta.url), "utf8");
      for (const statement of migration.split("--> statement-breakpoint").map(s => s.trim()).filter(Boolean)) {
        await conn.query(statement);
      }
    }
    process.env.DATABASE_URL = `mysql://root@localhost/${database}?socketPath=${encodeURIComponent(socket)}`;
    db = await import("./db.ts");
    tracker = (await import("./routers/tracker.ts")).trackerRouter;
    const tests = await db.getDb();
    if (!tests) throw new Error("Test DB unavailable");

    const syntheticPath = JSON.stringify(Array.from({ length: 100 }, (_, i) => ({ lat: 0, lng: 0, recordedAt: i+1 })));
    const rows = Array.from({length:5200}, (_, i) => ({
      userId: 7, sessionKey: `synthetic-${i}`,
      activityDate: new Date(Date.UTC(2026,0,2+Math.floor(i/20))).toISOString().slice(0,10),
      startedAt: "2026-01-02 00:00:00", endedAt: "2026-01-02 00:00:01",
      distanceMeters: (i%17)*100, durationSeconds: 20, avgSpeedKmhX100: (i%10)*100,
      maxSpeedKmhX100: (i%30)*100, rawPathJson: syntheticPath, snappedPathJson: i%2 ? null : syntheticPath,
    }));
    rows.push({ ...rows[0], userId: 8, sessionKey: "other-owner", distanceMeters: 999999, maxSpeedKmhX100: 9999 });
    const keys = Object.keys(rows[0]);
    for(let i=0;i<rows.length;i+=200) {
      const part=rows.slice(i,i+200).map(row=>keys.map(key=>row[key as keyof typeof row]));
      await conn.query(`insert into journeys (${keys.map(k=>`\`${k}\``).join(",")}) values ?`, [part]);
    }
  },60_000);

  afterAll(async () => {
    const failures: unknown[] = [];
    const cleanup = async (step: () => Promise<unknown>) => {
      try { await step(); } catch (error) { failures.push(error); }
    };
    try {
      if (db) await cleanup(async () => {
        const pool = (await db.getDb())?.$client;
        if (pool) await new Promise<void>((resolve,reject) => pool.end(error => error ? reject(error) : resolve()));
      });
      if (conn) await cleanup(() => conn!.end());
      if (root && created) await cleanup(() => root!.query(`DROP DATABASE \`${database}\``));
      if (root) await cleanup(() => root!.end());
    } finally {
      if (priorUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = priorUrl;
    }
    if (failures.length) throw new AggregateError(failures, "Isolated MySQL test cleanup failed");
  });

  it("actual MySQL preserves capped count, date streak, day stats and isolation on 5,200 journeys", async () => {
    const actual = await db.getRecentJourneys(7, 5000);
    const dayRows = await db.getUserJourneysForDate(7, "2026-01-02");
    const priorDates = await db.getUserActivityDates(7);
    expect(actual).toHaveLength(5000);
    expect(await db.getJourneyCountForAchievements(7)).toBe(actual.length);
    expect(await db.getDailyJourneyMetrics(7, "2026-01-02")).toEqual({
      distanceMeters: dayRows.reduce((n,r)=>n+r.distanceMeters,0),
      maxSpeedKmhX100: Math.max(0,...dayRows.map(r=>r.maxSpeedKmhX100)),
    });
    const distinctDates = await db.getDistinctUserActivityDates(7);
    expect([...distinctDates].sort()).toEqual([...new Set(priorDates)].sort());
    expect(getDateStreak(distinctDates)).toBe(getDateStreak(priorDates));
    expect(await db.getJourneyCountForAchievements(8)).toBe(1);
    expect(await db.getDailyJourneyMetrics(8,"2026-01-02")).toEqual({ distanceMeters:999999,maxSpeedKmhX100:9999 });
    expect(await db.getDailyJourneyMetrics(7,"2025-01-01")).toEqual({ distanceMeters:0,maxSpeedKmhX100:0 });
    expect(await db.getJourneyCountForAchievements(9)).toBe(0);
    expect(await db.getDistinctUserActivityDates(9)).toEqual([]);
    expect(actual[0].rawPathJson.length).toBeGreaterThan(100);
  },30_000);

  it("actual tRPC finishes, replays and reads the private synthetic path without changing another account", async () => {
    const when = Date.UTC(2026,0,2);
    const user = { id:9, openId:"synthetic-9", name:null,email:null,loginMethod:null,role:"user" as const,
      createdAt:new Date(when),updatedAt:new Date(when),lastSignedIn:new Date(when) };
    const ctx:TrpcContext={ user, req:{ protocol:"https",headers:{} } as TrpcContext["req"],res:{} as TrpcContext["res"] };
    const caller = tracker.createCaller(ctx);
    const input={ sessionKey:"qb-synthetic-9",activityDate:"2026-01-02",startedAt:when,endedAt:when+1000,
      distanceMeters:1000,durationSeconds:1,avgSpeedKmhX100:1000,maxSpeedKmhX100:2000,
      rawPath:[{lat:0,lng:0,recordedAt:when}] };
    const before=await db.getDailyJourneyMetrics(8,"2026-01-02");
    const first=await caller.finishJourney(input);
    expect(first.earnedXp).toBeGreaterThan(0);
    const persistedProgress = async () => {
      const [profiles] = await conn!.query("SELECT totalXp,totalDistanceMeters,totalDurationSeconds,highestSpeedKmhX100,currentStreak,longestStreak,lastActiveDate FROM playerProfiles WHERE userId=?", [9]);
      const [missions] = await conn!.query("SELECT missionDate,completed,completedAt FROM dailyMissions WHERE userId=? ORDER BY missionDate", [9]);
      const [achievements] = await conn!.query("SELECT achievementKey,unlockedAt FROM unlockedAchievements WHERE userId=? ORDER BY achievementKey", [9]);
      return { profiles, missions, achievements };
    };
    const progressBeforeReplay = await persistedProgress();
    const second=await caller.finishJourney(input);
    expect(second.earnedXp).toBe(0);
    expect(await persistedProgress()).toEqual(progressBeforeReplay);
    const history=await caller.history();
    expect(history).toHaveLength(1);
    expect(JSON.parse(history[0].rawPathJson)).toEqual(input.rawPath);
    expect((await caller.dashboard({activityDate:input.activityDate})).recentJourneys).toHaveLength(1);
    expect(await db.getJourneyCountForAchievements(9)).toBe(1);
    expect(await db.getDailyJourneyMetrics(8,"2026-01-02")).toEqual(before);
  },30_000);
});
