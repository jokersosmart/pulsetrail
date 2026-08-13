import { TRPCError } from "@trpc/server";
import { z } from "zod";
import {
  completeDailyMission,
  createPrivacyMask,
  createJourney,
  deletePrivacyMask,
  getJourneyBySession,
  getOrCreateDailyMission,
  getOrCreatePlayerProfile,
  getPrivacyMasks,
  getRecentJourneys,
  getUnlockedAchievements,
  getUserActivityDates,
  getUserJourneysForDate,
  saveAchievements,
  updatePlayerProfile,
} from "../db.ts";
import { makeRequest, RoadsResult } from "../_core/map";
import { protectedProcedure, router } from "../_core/trpc";
import {
  findNewAchievementKeys,
  getDateStreak,
  getJourneyXp,
  getLevelProgress,
  getSpeedChallenge,
} from "../../shared/game.ts";

const coordinateSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  recordedAt: z.number().int().positive(),
});

const journeyInput = z.object({
  sessionKey: z.string().min(8).max(80),
  activityDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startedAt: z.number().int().positive(),
  endedAt: z.number().int().positive(),
  distanceMeters: z.number().int().min(0).max(1_000_000),
  durationSeconds: z.number().int().min(0).max(86_400),
  avgSpeedKmhX100: z.number().int().min(0).max(30_000),
  maxSpeedKmhX100: z.number().int().min(0).max(30_000),
  rawPath: z.array(coordinateSchema).min(1).max(5_000),
  snappedPath: z.array(coordinateSchema).max(5_000).optional(),
});

const privacyMaskInput = z.object({
  label: z.string().trim().min(1).max(80).default("私人區域"),
  center: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }),
  radiusMeters: z.number().int().min(50).max(5_000),
});

function serializePrivacyMask(mask: { id: number; label: string; centerLatE7: number; centerLngE7: number; radiusMeters: number; createdAt: Date }) {
  return {
    id: mask.id,
    label: mask.label,
    center: { lat: mask.centerLatE7 / 10_000_000, lng: mask.centerLngE7 / 10_000_000 },
    radiusMeters: mask.radiusMeters,
    createdAt: mask.createdAt,
  };
}

function getDayProgress(
  mission: { kind: "distance" | "speed"; targetValue: number },
  journeys: Array<{ distanceMeters: number; maxSpeedKmhX100: number }>,
) {
  const value =
    mission.kind === "distance"
      ? journeys.reduce((sum, journey) => sum + journey.distanceMeters, 0)
      : Math.max(0, ...journeys.map(journey => journey.maxSpeedKmhX100));
  return { value, percent: Math.min(100, Math.round((value / mission.targetValue) * 100)) };
}

export const trackerRouter = router({
  dashboard: protectedProcedure.input(z.object({ activityDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) })).query(async ({ ctx, input }) => {
    const profile = await getOrCreatePlayerProfile(ctx.user.id);
    if (!profile) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "無法取得玩家資料" });
    const [recentJourneys, achievements, mission, todayJourneys] = await Promise.all([
      getRecentJourneys(ctx.user.id),
      getUnlockedAchievements(ctx.user.id),
      getOrCreateDailyMission(ctx.user.id, input.activityDate),
      getUserJourneysForDate(ctx.user.id, input.activityDate),
    ]);
    if (!mission) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "無法建立每日任務" });

    return {
      profile,
      level: getLevelProgress(profile.totalXp),
      achievements,
      mission: { ...mission, progress: getDayProgress(mission, todayJourneys) },
      speedChallenge: getSpeedChallenge({
        highestSpeedKmhX100: profile.highestSpeedKmhX100,
        achievements,
      }),
      recentJourneys,
    };
  }),

  history: protectedProcedure.query(({ ctx }) => getRecentJourneys(ctx.user.id, 50)),

  privacyMasks: protectedProcedure.query(async ({ ctx }) => (await getPrivacyMasks(ctx.user.id)).map(serializePrivacyMask)),

  createPrivacyMask: protectedProcedure.input(privacyMaskInput).mutation(async ({ ctx, input }) => {
    const mask = await createPrivacyMask({
      userId: ctx.user.id,
      label: input.label,
      centerLatE7: Math.round(input.center.lat * 10_000_000),
      centerLngE7: Math.round(input.center.lng * 10_000_000),
      radiusMeters: input.radiusMeters,
    });
    if (!mask) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "無法儲存隱私遮罩" });
    return serializePrivacyMask(mask);
  }),

  deletePrivacyMask: protectedProcedure.input(z.object({ id: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
    const deleted = await deletePrivacyMask(ctx.user.id, input.id);
    if (!deleted) throw new TRPCError({ code: "NOT_FOUND", message: "找不到此隱私遮罩" });
    return { deleted: true } as const;
  }),

  snapToRoads: protectedProcedure
    .input(z.object({ points: z.array(coordinateSchema).min(2).max(100) }))
    .mutation(async ({ input }) => {
      const path = input.points.map(point => `${point.lat},${point.lng}`).join("|");
      const result = await makeRequest<RoadsResult>("/v1/snapToRoads", { path, interpolate: true });
      return result.snappedPoints.map((point, index) => ({
        lat: point.location.lat,
        lng: point.location.lng,
        recordedAt: input.points[point.originalIndex ?? Math.min(index, input.points.length - 1)].recordedAt,
      }));
    }),

  finishJourney: protectedProcedure.input(journeyInput).mutation(async ({ ctx, input }) => {
    const existing = await getJourneyBySession(ctx.user.id, input.sessionKey);
    if (existing) return { journey: existing, earnedXp: 0, unlockedAchievementKeys: [] as string[] };
    if (input.endedAt < input.startedAt) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "行程結束時間不能早於開始時間" });
    }

    const journey = await createJourney({
      userId: ctx.user.id,
      sessionKey: input.sessionKey,
      activityDate: input.activityDate,
      startedAt: new Date(input.startedAt),
      endedAt: new Date(input.endedAt),
      distanceMeters: input.distanceMeters,
      durationSeconds: input.durationSeconds,
      avgSpeedKmhX100: input.avgSpeedKmhX100,
      maxSpeedKmhX100: input.maxSpeedKmhX100,
      rawPathJson: JSON.stringify(input.rawPath),
      snappedPathJson: input.snappedPath ? JSON.stringify(input.snappedPath) : null,
    });
    if (!journey) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "無法儲存行程" });

    const profile = await getOrCreatePlayerProfile(ctx.user.id);
    const mission = await getOrCreateDailyMission(ctx.user.id, input.activityDate);
    if (!profile || !mission) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "無法更新玩家進度" });

    const [activityDates, achievements, todayJourneys, allJourneys] = await Promise.all([
      getUserActivityDates(ctx.user.id),
      getUnlockedAchievements(ctx.user.id),
      getUserJourneysForDate(ctx.user.id, input.activityDate),
      getRecentJourneys(ctx.user.id, 5_000),
    ]);
    const currentStreak = getDateStreak(activityDates);
    const totalDistanceMeters = profile.totalDistanceMeters + input.distanceMeters;
    const totalDurationSeconds = profile.totalDurationSeconds + input.durationSeconds;
    const highestSpeedKmhX100 = Math.max(profile.highestSpeedKmhX100, input.maxSpeedKmhX100);
    const newAchievementKeys = findNewAchievementKeys({
      journeyCount: allJourneys.length,
      totalDistanceMeters,
      currentStreak,
      highestSpeedKmhX100,
      unlockedKeys: achievements.map(achievement => achievement.achievementKey),
    });
    const missionProgress = getDayProgress(mission, todayJourneys);
    const justCompletedMission = !mission.completed && missionProgress.value >= mission.targetValue;
    const earnedXp =
      getJourneyXp(input.distanceMeters) +
      newAchievementKeys.length * 50 +
      (justCompletedMission ? mission.rewardXp : 0);

    await Promise.all([
      updatePlayerProfile(ctx.user.id, {
        totalDistanceMeters,
        totalDurationSeconds,
        highestSpeedKmhX100,
        totalXp: profile.totalXp + earnedXp,
        currentStreak,
        longestStreak: Math.max(profile.longestStreak, currentStreak),
        lastActiveDate: input.activityDate,
      }),
      saveAchievements(ctx.user.id, newAchievementKeys),
      ...(justCompletedMission ? [completeDailyMission(mission.id)] : []),
    ]);

    return { journey, earnedXp, unlockedAchievementKeys: newAchievementKeys };
  }),
});
