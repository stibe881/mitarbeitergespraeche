CREATE TABLE `teamraum_access` (
	`id` varchar(36) NOT NULL,
	`ownerId` int NOT NULL,
	`role` enum('employee','hr') NOT NULL,
	`personId` varchar(128) NOT NULL DEFAULT '',
	`email` varchar(320) NOT NULL,
	`tokenHash` char(64) NOT NULL,
	`status` enum('invited','pending','active','revoked') NOT NULL DEFAULT 'invited',
	`userId` int,
	`applicantName` varchar(200) NOT NULL DEFAULT '',
	`applicantEmail` varchar(320) NOT NULL DEFAULT '',
	`bindingKey` varchar(200),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`expiresAt` timestamp NOT NULL,
	CONSTRAINT `teamraum_access_id` PRIMARY KEY(`id`),
	CONSTRAINT `teamraum_access_tokenHash_unique` UNIQUE(`tokenHash`),
	CONSTRAINT `teamraum_access_bindingKey_unique` UNIQUE(`bindingKey`)
);
--> statement-breakpoint
CREATE TABLE `teamraum_audit` (
	`id` varchar(36) NOT NULL,
	`ownerId` int NOT NULL,
	`actorUserId` int,
	`actorName` varchar(200) NOT NULL,
	`action` varchar(80) NOT NULL,
	`resource` varchar(200) NOT NULL,
	`at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `teamraum_audit_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `teamraum_submissions` (
	`id` varchar(36) NOT NULL,
	`ownerId` int NOT NULL,
	`conversationId` varchar(128) NOT NULL,
	`versionNumber` int NOT NULL,
	`snapshotKey` varchar(200) NOT NULL,
	`version` json NOT NULL,
	`employeeName` varchar(200) NOT NULL,
	`status` enum('pending','received','needs_changes') NOT NULL DEFAULT 'pending',
	`submittedAt` timestamp NOT NULL DEFAULT (now()),
	`respondedAt` timestamp,
	`response` text NOT NULL,
	`respondedBy` varchar(200) NOT NULL DEFAULT '',
	CONSTRAINT `teamraum_submissions_id` PRIMARY KEY(`id`),
	CONSTRAINT `teamraum_submissions_snapshotKey_unique` UNIQUE(`snapshotKey`)
);
--> statement-breakpoint
ALTER TABLE `teamraum_access` ADD CONSTRAINT `teamraum_access_ownerId_teamraum_workspaces_ownerId_fk` FOREIGN KEY (`ownerId`) REFERENCES `teamraum_workspaces`(`ownerId`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `teamraum_access` ADD CONSTRAINT `teamraum_access_userId_users_id_fk` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `teamraum_audit` ADD CONSTRAINT `teamraum_audit_ownerId_users_id_fk` FOREIGN KEY (`ownerId`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `teamraum_submissions` ADD CONSTRAINT `teamraum_submissions_ownerId_teamraum_workspaces_ownerId_fk` FOREIGN KEY (`ownerId`) REFERENCES `teamraum_workspaces`(`ownerId`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `teamraum_access_owner_idx` ON `teamraum_access` (`ownerId`);--> statement-breakpoint
CREATE INDEX `teamraum_access_user_idx` ON `teamraum_access` (`userId`);--> statement-breakpoint
CREATE INDEX `teamraum_audit_owner_at_idx` ON `teamraum_audit` (`ownerId`,`at`);--> statement-breakpoint
CREATE INDEX `teamraum_submissions_owner_idx` ON `teamraum_submissions` (`ownerId`);