import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "../_core/context";

const db = vi.hoisted(() => ({
  completeDailyMission: vi.fn(), createJourney: vi.fn(), createPrivacyMask: vi.fn(),
  deletePrivacyMask: vi.fn(), getJourneyBySession: vi.fn(), getOrCreateDailyMission: vi.fn(),
  getOrCreatePlayerProfile: vi.fn(), getPrivacyMasks: vi.fn(), getRecentJourneys: vi.fn(),
  getUnlockedAchievements: vi.fn(), getUserActivityDates: vi.fn(), getUserJourneysForDate: vi.fn(),
  getJourneyCountForAchievements: vi.fn(), getDailyJourneyMetrics: vi.fn(),
  getDistinctUserActivityDates: vi.fn(), saveAchievements: vi.fn(), updatePlayerProfile: vi.fn(),
}));
vi.mock("../db.ts", () => db);
import { trackerRouter } from "./tracker";

const userId = 7;
const activityDate = "2026-01-02";
const timestamp = 1767312000000;
const journey = {
  id: 1, userId, sessionKey: "fictional-session", activityDate,
  startedAt: new Date(timestamp), endedAt: new Date(timestamp + 1000),
  distanceMeters: 200, durationSeconds: 1, avgSpeedKmhX100: 1500,
  maxSpeedKmhX100: 2000, rawPathJson: "[]", snappedPathJson: null,
  createdAt: new Date(timestamp),
};
const profile = {
  id: 1, userId, totalDistanceMeters: 0, totalDurationSeconds: 0, totalXp: 0,
  highestSpeedKmhX100: 0, currentStreak: 0, longestStreak: 0, lastActiveDate: null,
  createdAt: new Date(timestamp), updatedAt: new Date(timestamp),
};
const mission = {
  id: 5, userId, missionDate: activityDate, kind: "distance" as const,
  targetValue: 1000, rewardXp: 50, completed: false, completedAt: null,
  createdAt: new Date(timestamp),
};
const input = {
  sessionKey: journey.sessionKey, activityDate, startedAt: timestamp, endedAt: timestamp + 1000,
  distanceMeters: journey.distanceMeters, durationSeconds: journey.durationSeconds,
  avgSpeedKmhX100: journey.avgSpeedKmhX100, maxSpeedKmhX100: journey.maxSpeedKmhX100,
  rawPath: [{ lat: 0, lng: 0, recordedAt: timestamp }],
};
function caller() {
  const ctx = {
    user: { id: userId, openId: "synthetic-user", name: null, email: null, loginMethod: null,
      role: "user" as const, createdAt: new Date(timestamp), updatedAt: new Date(timestamp),
      lastSignedIn: new Date(timestamp) },
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  };
  return trackerRouter.createCaller(ctx);
}
describe("tracker query budget", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    db.getJourneyBySession.mockResolvedValue(undefined);
    db.createJourney.mockResolvedValue(journey);
    db.getOrCreatePlayerProfile.mockResolvedValue(profile);
    db.getOrCreateDailyMission.mockResolvedValue(mission);
    db.getUnlockedAchievements.mockResolvedValue([]);
    db.getRecentJourneys.mockResolvedValue([journey]);
    db.getUserActivityDates.mockResolvedValue([activityDate, activityDate, "2026-01-01"]);
    db.getUserJourneysForDate.mockResolvedValue([journey]);
    db.getJourneyCountForAchievements.mockResolvedValue(1);
    db.getDailyJourneyMetrics.mockResolvedValue({ distanceMeters: 200, maxSpeedKmhX100: 2000 });
    db.getDistinctUserActivityDates.mockResolvedValue([activityDate, "2026-01-01"]);
  });
  it("finish uses scoped capped count, aggregate and distinct dates without fetching historical routes", async () => {
    const result = await caller().finishJourney(input);
    expect(result.journey).toEqual(journey);
    expect(result.unlockedAchievementKeys).toEqual(["first_trace", "speed_twenty"]);
    expect(db.getJourneyCountForAchievements).toHaveBeenCalledWith(userId);
    expect(db.getDailyJourneyMetrics).toHaveBeenCalledWith(userId, activityDate);
    expect(db.getDistinctUserActivityDates).toHaveBeenCalledWith(userId);
    expect(db.getRecentJourneys).not.toHaveBeenCalled();
    expect(db.getUserJourneysForDate).not.toHaveBeenCalled();
    expect(db.getUserActivityDates).not.toHaveBeenCalled();
    expect(db.updatePlayerProfile).toHaveBeenCalledWith(userId, expect.objectContaining({
      currentStreak: 2, longestStreak: 2, totalDistanceMeters: 200,
    }));
    expect(db.completeDailyMission).not.toHaveBeenCalled();
  });
  it("dashboard retains full history for maps but uses aggregate-only daily progress", async () => {
    const result = await caller().dashboard({ activityDate });
    expect(result.recentJourneys).toEqual([journey]);
    expect(result.mission.progress).toEqual({ value: 200, percent: 20 });
    expect(db.getRecentJourneys).toHaveBeenCalledWith(userId);
    expect(db.getDailyJourneyMetrics).toHaveBeenCalledWith(userId, activityDate);
    expect(db.getUserJourneysForDate).not.toHaveBeenCalled();
  });
  it("history still retrieves complete private journey data", async () => {
    expect(await caller().history()).toEqual([journey]);
    expect(db.getRecentJourneys).toHaveBeenCalledWith(userId, 50);
  });
  it("same session returns existing journey with no further progress or data read", async () => {
    db.getJourneyBySession.mockResolvedValue(journey);
    const result = await caller().finishJourney(input);
    expect(result).toEqual({ journey, earnedXp: 0, unlockedAchievementKeys: [] });
    expect(db.createJourney).not.toHaveBeenCalled();
    expect(db.getJourneyCountForAchievements).not.toHaveBeenCalled();
    expect(db.getDailyJourneyMetrics).not.toHaveBeenCalled();
    expect(db.getDistinctUserActivityDates).not.toHaveBeenCalled();
    expect(db.updatePlayerProfile).not.toHaveBeenCalled();
  });
  it("empty speed mission remains zero and preserves map paths", async () => {
    db.getOrCreateDailyMission.mockResolvedValue({ ...mission, kind: "speed", targetValue: 2000 });
    db.getUserJourneysForDate.mockResolvedValue([]);
    db.getDailyJourneyMetrics.mockResolvedValue({ distanceMeters: 0, maxSpeedKmhX100: 0 });
    const result = await caller().dashboard({ activityDate });
    expect(result.mission.progress).toEqual({ value: 0, percent: 0 });
    expect(result.recentJourneys).toEqual([journey]);
    expect(db.getDailyJourneyMetrics).toHaveBeenCalledWith(userId, activityDate);
  });
  it("mission completion still grants its reward and updates it once", async () => {
    const complete = { ...mission, targetValue: 200 };
    db.getOrCreateDailyMission.mockResolvedValue(complete);
    const result = await caller().finishJourney(input);
    expect(db.completeDailyMission).toHaveBeenCalledOnce();
    expect(db.completeDailyMission).toHaveBeenCalledWith(5);
    expect(db.updatePlayerProfile).toHaveBeenCalledWith(userId, expect.objectContaining({
      totalXp: result.earnedXp,
    }));
    expect(result.earnedXp).toBeGreaterThanOrEqual(50);
  });
});
