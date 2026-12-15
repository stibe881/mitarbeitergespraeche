CREATE TABLE `teamraum_meeting_notes` (
	`id` varchar(36) NOT NULL,
	`ownerId` int NOT NULL,
	`personId` varchar(128) NOT NULL,
	`conversationId` varchar(128) NOT NULL,
	`note` text NOT NULL,
	`updatedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `teamraum_meeting_notes_id` PRIMARY KEY(`id`),
	CONSTRAINT `teamraum_meeting_notes_person_idx` UNIQUE(`ownerId`,`conversationId`,`personId`)
);
--> statement-breakpoint
ALTER TABLE `teamraum_meeting_notes` ADD CONSTRAINT `teamraum_meeting_notes_owner_fk` FOREIGN KEY (`ownerId`) REFERENCES `teamraum_workspaces`(`ownerId`) ON DELETE cascade ON UPDATE no action;