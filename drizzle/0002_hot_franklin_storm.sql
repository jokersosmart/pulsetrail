CREATE TABLE `privacyMasks` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`label` varchar(80) NOT NULL,
	`centerLatE7` int NOT NULL,
	`centerLngE7` int NOT NULL,
	`radiusMeters` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `privacyMasks_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `privacy_masks_user_idx` ON `privacyMasks` (`userId`);