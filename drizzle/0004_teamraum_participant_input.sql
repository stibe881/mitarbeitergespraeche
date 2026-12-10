CREATE TABLE `teamraum_participant_input` (
	`id` varchar(36) NOT NULL,
	`ownerId` int NOT NULL,
	`personId` varchar(128) NOT NULL,
	`conversationId` varchar(128) NOT NULL,
	`data` json NOT NULL,
	`updatedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `teamraum_participant_input_id` PRIMARY KEY(`id`),
	CONSTRAINT `teamraum_participant_input_person_idx` UNIQUE(`ownerId`,`conversationId`,`personId`)
);
--> statement-breakpoint
ALTER TABLE `teamraum_participant_input` ADD CONSTRAINT `teamraum_participant_input_owner_fk` FOREIGN KEY (`ownerId`) REFERENCES `teamraum_workspaces`(`ownerId`) ON DELETE cascade ON UPDATE no action;