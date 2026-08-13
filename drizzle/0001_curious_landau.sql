CREATE TABLE `dailyMissions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`missionDate` varchar(10) NOT NULL,
	`kind` enum('distance','speed') NOT NULL,
	`targetValue` int NOT NULL,
	`rewardXp` int NOT NULL,
	`completed` boolean NOT NULL DEFAULT false,
	`completedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `dailyMissions_id` PRIMARY KEY(`id`),
	CONSTRAINT `daily_missions_user_date_unique` UNIQUE(`userId`,`missionDate`)
);
--> statement-breakpoint
CREATE TABLE `journeys` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`sessionKey` varchar(80) NOT NULL,
	`activityDate` varchar(10) NOT NULL,
	`startedAt` timestamp NOT NULL,
	`endedAt` timestamp NOT NULL,
	`distanceMeters` int NOT NULL,
	`durationSeconds` int NOT NULL,
	`avgSpeedKmhX100` int NOT NULL,
	`maxSpeedKmhX100` int NOT NULL,
	`rawPathJson` text NOT NULL,
	`snappedPathJson` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `journeys_id` PRIMARY KEY(`id`),
	CONSTRAINT `journeys_user_session_unique` UNIQUE(`userId`,`sessionKey`)
);
--> statement-breakpoint
CREATE TABLE `playerProfiles` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`totalDistanceMeters` int NOT NULL DEFAULT 0,
	`totalDurationSeconds` int NOT NULL DEFAULT 0,
	`totalXp` int NOT NULL DEFAULT 0,
	`highestSpeedKmhX100` int NOT NULL DEFAULT 0,
	`currentStreak` int NOT NULL DEFAULT 0,
	`longestStreak` int NOT NULL DEFAULT 0,
	`lastActiveDate` varchar(10),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `playerProfiles_id` PRIMARY KEY(`id`),
	CONSTRAINT `player_profiles_user_unique` UNIQUE(`userId`)
);
--> statement-breakpoint
CREATE TABLE `unlockedAchievements` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`achievementKey` varchar(64) NOT NULL,
	`unlockedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `unlockedAchievements_id` PRIMARY KEY(`id`),
	CONSTRAINT `unlocked_achievements_user_key_unique` UNIQUE(`userId`,`achievementKey`)
);
--> statement-breakpoint
CREATE INDEX `journeys_user_date_idx` ON `journeys` (`userId`,`activityDate`);