CREATE TABLE `teamraum_shares` (
	`tokenHash` char(64) NOT NULL,
	`ownerId` int NOT NULL,
	`conversationId` varchar(128) NOT NULL,
	`expiresAt` timestamp NOT NULL,
	CONSTRAINT `teamraum_shares_tokenHash` PRIMARY KEY(`tokenHash`)
);
--> statement-breakpoint
CREATE TABLE `teamraum_workspaces` (
	`ownerId` int NOT NULL,
	`data` json NOT NULL,
	`revision` int NOT NULL DEFAULT 1,
	CONSTRAINT `teamraum_workspaces_ownerId` PRIMARY KEY(`ownerId`)
);
--> statement-breakpoint
ALTER TABLE `teamraum_shares` ADD CONSTRAINT `teamraum_shares_ownerId_teamraum_workspaces_ownerId_fk` FOREIGN KEY (`ownerId`) REFERENCES `teamraum_workspaces`(`ownerId`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `teamraum_workspaces` ADD CONSTRAINT `teamraum_workspaces_ownerId_users_id_fk` FOREIGN KEY (`ownerId`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `teamraum_shares_owner_conversation_idx` ON `teamraum_shares` (`ownerId`,`conversationId`);