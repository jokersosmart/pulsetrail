import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "../_core/context";

const dbMocks = vi.hoisted(() => ({
  completeDailyMission: vi.fn(),
  createJourney: vi.fn(),
  createPrivacyMask: vi.fn(),
  deletePrivacyMask: vi.fn(),
  getJourneyBySession: vi.fn(),
  getOrCreateDailyMission: vi.fn(),
  getOrCreatePlayerProfile: vi.fn(),
  getPrivacyMasks: vi.fn(),
  getRecentJourneys: vi.fn(),
  getUnlockedAchievements: vi.fn(),
  getUserActivityDates: vi.fn(),
  getUserJourneysForDate: vi.fn(),
  getJourneyCountForAchievements: vi.fn(),
  getDailyJourneyMetrics: vi.fn(),
  getDistinctUserActivityDates: vi.fn(),
  saveAchievements: vi.fn(),
  updatePlayerProfile: vi.fn(),
}));

vi.mock("../db.ts", () => dbMocks);

import { trackerRouter } from "./tracker";

function createContext(userId: number): TrpcContext {
  return {
    user: {
      id: userId,
      openId: `user-${userId}`,
      name: `User ${userId}`,
      email: null,
      loginMethod: "manus",
      role: "user",
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    },
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  };
}

describe("tracker.privacyMasks", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("以目前使用者 ID 建立與序列化手動遮罩", async () => {
    dbMocks.createPrivacyMask.mockResolvedValue({
      id: 31,
      userId: 7,
      label: "住家附近",
      centerLatE7: 250337640,
      centerLngE7: 1215644720,
      radiusMeters: 300,
      createdAt: new Date("2026-08-12T00:00:00.000Z"),
    });
    const caller = trackerRouter.createCaller(createContext(7));

    const result = await caller.createPrivacyMask({
      label: "住家附近",
      center: { lat: 25.033764, lng: 121.564472 },
      radiusMeters: 300,
    });

    expect(dbMocks.createPrivacyMask).toHaveBeenCalledWith(expect.objectContaining({
      userId: 7,
      centerLatE7: 250337640,
      centerLngE7: 1215644720,
      radiusMeters: 300,
    }));
    expect(result).toMatchObject({
      id: 31,
      label: "住家附近",
      center: { lat: 25.033764, lng: 121.564472 },
      radiusMeters: 300,
    });
  });

  it("只讀取目前使用者的遮罩，並以該使用者 ID 刪除遮罩", async () => {
    dbMocks.getPrivacyMasks.mockResolvedValue([{ id: 42, userId: 7, label: "公司", centerLatE7: 250000000, centerLngE7: 1215000000, radiusMeters: 250, createdAt: new Date() }]);
    dbMocks.deletePrivacyMask.mockResolvedValue(true);
    const caller = trackerRouter.createCaller(createContext(7));

    await expect(caller.privacyMasks()).resolves.toHaveLength(1);
    await expect(caller.deletePrivacyMask({ id: 42 })).resolves.toEqual({ deleted: true });

    expect(dbMocks.getPrivacyMasks).toHaveBeenCalledWith(7);
    expect(dbMocks.deletePrivacyMask).toHaveBeenCalledWith(7, 42);
    expect(dbMocks.deletePrivacyMask).not.toHaveBeenCalledWith(expect.anything(), 8);
  });

  it("不會宣告已刪除不屬於目前使用者或不存在的遮罩", async () => {
    dbMocks.deletePrivacyMask.mockResolvedValue(false);
    const caller = trackerRouter.createCaller(createContext(7));

    await expect(caller.deletePrivacyMask({ id: 99 })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(dbMocks.deletePrivacyMask).toHaveBeenCalledWith(7, 99);
  });
});
