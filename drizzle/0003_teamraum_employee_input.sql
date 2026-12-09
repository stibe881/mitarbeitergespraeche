CREATE TABLE `teamraum_employee_input` (
	`id` varchar(36) NOT NULL,
	`ownerId` int NOT NULL,
	`personId` varchar(128) NOT NULL,
	`conversationId` varchar(128) NOT NULL,
	`data` json NOT NULL,
	`updatedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `teamraum_employee_input_id` PRIMARY KEY(`id`),
	CONSTRAINT `teamraum_employee_input_conversation_idx` UNIQUE(`ownerId`,`conversationId`)
);
--> statement-breakpoint
ALTER TABLE `teamraum_employee_input` ADD CONSTRAINT `teamraum_employee_input_ownerId_teamraum_workspaces_ownerId_fk` FOREIGN KEY (`ownerId`) REFERENCES `teamraum_workspaces`(`ownerId`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `teamraum_employee_input_person_idx` ON `teamraum_employee_input` (`ownerId`,`personId`);