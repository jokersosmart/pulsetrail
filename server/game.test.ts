import { describe, expect, it } from "vitest";
import {
  findNewAchievementKeys,
  getDateStreak,
  getLevelProgress,
  getSpeedChallenge,
} from "../shared/game";

describe("遊戲化規則", () => {
  it("會依累積經驗值回傳正確的等級與進度", () => {
    expect(getLevelProgress(0)).toMatchObject({
      level: 1,
      title: "啟程旅人",
      progressPercent: 0,
    });
    expect(getLevelProgress(150)).toMatchObject({
      level: 2,
      currentLevelXp: 100,
      nextLevelXp: 400,
      progressPercent: 17,
    });
  });

  it("只計算連續日期的移動紀錄", () => {
    expect(
      getDateStreak(["2026-08-12", "2026-08-11", "2026-08-10", "2026-08-08"]),
    ).toBe(3);
    expect(getDateStreak([])).toBe(0);
  });

  it("會僅回傳尚未解鎖的里程與速度成就", () => {
    expect(
      findNewAchievementKeys({
        journeyCount: 1,
        totalDistanceMeters: 10_000,
        currentStreak: 1,
        highestSpeedKmhX100: 2_000,
        unlockedKeys: ["first_trace"],
      }),
    ).toEqual(["ten_kilometres", "speed_twenty"]);
  });

  it("會提供速度挑戰的進度與已完成狀態", () => {
    expect(
      getSpeedChallenge({
        highestSpeedKmhX100: 1_250,
        achievements: [],
      }),
    ).toMatchObject({
      targetKmhX100: 2_000,
      progressValue: 1_250,
      progressPercent: 63,
      completed: false,
      rewardXp: 50,
    });

    const unlockedAt = new Date("2026-08-12T08:00:00.000Z");
    expect(
      getSpeedChallenge({
        highestSpeedKmhX100: 2_100,
        achievements: [{ achievementKey: "speed_twenty", unlockedAt }],
      }),
    ).toMatchObject({
      progressPercent: 100,
      completed: true,
      completedAt: unlockedAt,
    });
  });
});
