export type LevelProgress = {
  level: number;
  title: string;
  currentLevelXp: number;
  nextLevelXp: number;
  progressPercent: number;
};

export const achievementCatalog = {
  first_trace: {
    title: "第一道軌跡",
    description: "完成第一趟移動記錄",
    icon: "Sparkles",
  },
  ten_kilometres: {
    title: "十公里漫遊者",
    description: "累積移動 10 公里",
    icon: "Milestone",
  },
  fifty_kilometres: {
    title: "城市探索家",
    description: "累積移動 50 公里",
    icon: "Map",
  },
  hundred_kilometres: {
    title: "百里行者",
    description: "累積移動 100 公里",
    icon: "Trophy",
  },
  seven_day_streak: {
    title: "七日律動",
    description: "連續 7 天完成移動記錄",
    icon: "Flame",
  },
  speed_twenty: {
    title: "疾行時刻",
    description: "單次最高速度達到 20 km/h",
    icon: "Zap",
  },
} as const;

export type AchievementKey = keyof typeof achievementCatalog;

const levelTitles = [
  "啟程旅人",
  "街區行者",
  "城市漫遊者",
  "路線策展人",
  "星圖探險家",
  "傳奇足跡",
] as const;

/** Each level has a cumulative threshold of 100 × (level - 1)² experience. */
export function getLevelProgress(totalXp: number): LevelProgress {
  const safeXp = Math.max(0, totalXp);
  const level = Math.floor(Math.sqrt(safeXp / 100)) + 1;
  const currentLevelXp = 100 * (level - 1) ** 2;
  const nextLevelXp = 100 * level ** 2;
  const progressPercent = Math.min(
    100,
    Math.round(((safeXp - currentLevelXp) / (nextLevelXp - currentLevelXp)) * 100),
  );

  return {
    level,
    title: levelTitles[Math.min(level - 1, levelTitles.length - 1)],
    currentLevelXp,
    nextLevelXp,
    progressPercent,
  };
}

export function getJourneyXp(distanceMeters: number): number {
  return Math.max(10, Math.floor(Math.max(0, distanceMeters) / 100));
}

export const speedChallengeBlueprint = {
  key: "speed_twenty",
  targetKmhX100: 2_000,
  rewardXp: 50,
  title: "疾行時刻",
  description: "在單次行程中達到 20 km/h",
} as const;

export function getSpeedChallenge(input: {
  highestSpeedKmhX100: number;
  achievements: ReadonlyArray<{ achievementKey: string; unlockedAt: Date }>;
}) {
  const completedAchievement = input.achievements.find(
    achievement => achievement.achievementKey === speedChallengeBlueprint.key,
  );
  const progressValue = Math.max(0, input.highestSpeedKmhX100);
  return {
    ...speedChallengeBlueprint,
    progressValue,
    progressPercent: Math.min(
      100,
      Math.round((progressValue / speedChallengeBlueprint.targetKmhX100) * 100),
    ),
    completed: Boolean(completedAchievement),
    completedAt: completedAchievement?.unlockedAt ?? null,
  };
}

export function findNewAchievementKeys(input: {
  journeyCount: number;
  totalDistanceMeters: number;
  currentStreak: number;
  highestSpeedKmhX100: number;
  unlockedKeys: readonly string[];
}): AchievementKey[] {
  const unlocked = new Set(input.unlockedKeys);
  const candidates: Array<[AchievementKey, boolean]> = [
    ["first_trace", input.journeyCount >= 1],
    ["ten_kilometres", input.totalDistanceMeters >= 10_000],
    ["fifty_kilometres", input.totalDistanceMeters >= 50_000],
    ["hundred_kilometres", input.totalDistanceMeters >= 100_000],
    ["seven_day_streak", input.currentStreak >= 7],
    ["speed_twenty", input.highestSpeedKmhX100 >= 2_000],
  ];

  return candidates
    .filter(([key, achieved]) => achieved && !unlocked.has(key))
    .map(([key]) => key);
}

export function getDateStreak(activityDates: readonly string[]): number {
  const dates = Array.from(new Set(activityDates)).sort((a, b) => b.localeCompare(a));
  if (dates.length === 0) return 0;

  let streak = 1;
  let previous = new Date(`${dates[0]}T00:00:00.000Z`);
  for (const date of dates.slice(1)) {
    const candidate = new Date(`${date}T00:00:00.000Z`);
    const expected = new Date(previous);
    expected.setUTCDate(expected.getUTCDate() - 1);
    if (candidate.toISOString().slice(0, 10) !== expected.toISOString().slice(0, 10)) {
      break;
    }
    streak += 1;
    previous = candidate;
  }
  return streak;
}

export function getMissionBlueprint(missionDate: string): {
  kind: "distance" | "speed";
  targetValue: number;
  rewardXp: number;
} {
  const seed = Array.from(missionDate).reduce(
    (total, char) => total + char.charCodeAt(0),
    0,
  );
  return seed % 2 === 0
    ? { kind: "distance", targetValue: 3_000, rewardXp: 60 }
    : { kind: "speed", targetValue: 1_500, rewardXp: 75 };
}
