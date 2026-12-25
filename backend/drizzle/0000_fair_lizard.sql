CREATE TABLE `audit_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text,
	`action` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text,
	`metadata` text,
	`timestamp` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `audit_logs_action_idx` ON `audit_logs` (`action`);--> statement-breakpoint
CREATE INDEX `audit_logs_timestamp_idx` ON `audit_logs` (`timestamp`);--> statement-breakpoint
CREATE TABLE `candidates` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`symbol` text NOT NULL,
	`description` text,
	`constituency_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`constituency_id`) REFERENCES `constituencies`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `candidates_constituency_idx` ON `candidates` (`constituency_id`);--> statement-breakpoint
CREATE TABLE `constituencies` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`district_id` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`district_id`) REFERENCES `districts`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `constituencies_name_unique` ON `constituencies` (`name`);--> statement-breakpoint
CREATE INDEX `constituencies_district_idx` ON `constituencies` (`district_id`);--> statement-breakpoint
CREATE TABLE `districts` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`code` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `districts_name_unique` ON `districts` (`name`);--> statement-breakpoint
CREATE UNIQUE INDEX `districts_code_unique` ON `districts` (`code`);--> statement-breakpoint
CREATE TABLE `elections` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`constituency_id` text NOT NULL,
	`status` text DEFAULT 'NOT_STARTED' NOT NULL,
	`start_time` integer,
	`close_time` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`constituency_id`) REFERENCES `constituencies`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `elections_constituency_idx` ON `elections` (`constituency_id`);--> statement-breakpoint
CREATE TABLE `polling_booths` (
	`id` text PRIMARY KEY NOT NULL,
	`booth_code` text NOT NULL,
	`name` text NOT NULL,
	`constituency_id` text NOT NULL,
	`location` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`constituency_id`) REFERENCES `constituencies`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `polling_booths_booth_code_unique` ON `polling_booths` (`booth_code`);--> statement-breakpoint
CREATE INDEX `polling_booths_constituency_idx` ON `polling_booths` (`constituency_id`);--> statement-breakpoint
CREATE TABLE `queries` (
	`id` text PRIMARY KEY NOT NULL,
	`raised_by_user_id` text NOT NULL,
	`raised_by_role` text NOT NULL,
	`origin_level` integer NOT NULL,
	`addressed_to_level` integer,
	`booth_id` text,
	`constituency_id` text,
	`district_id` text,
	`voter_id` text,
	`issue` text NOT NULL,
	`description` text NOT NULL,
	`status` text DEFAULT 'OPEN' NOT NULL,
	`resolution_note` text,
	`resolved_by_user_id` text,
	`resolved_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`raised_by_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`booth_id`) REFERENCES `polling_booths`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`constituency_id`) REFERENCES `constituencies`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`district_id`) REFERENCES `districts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`voter_id`) REFERENCES `voters`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`resolved_by_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `queries_booth_idx` ON `queries` (`booth_id`);--> statement-breakpoint
CREATE INDEX `queries_constituency_idx` ON `queries` (`constituency_id`);--> statement-breakpoint
CREATE INDEX `queries_district_idx` ON `queries` (`district_id`);--> statement-breakpoint
CREATE INDEX `queries_status_idx` ON `queries` (`status`);--> statement-breakpoint
CREATE INDEX `queries_addressed_to_level_idx` ON `queries` (`addressed_to_level`);--> statement-breakpoint
CREATE INDEX `queries_raised_by_idx` ON `queries` (`raised_by_user_id`);--> statement-breakpoint
CREATE TABLE `query_events` (
	`id` text PRIMARY KEY NOT NULL,
	`query_id` text NOT NULL,
	`type` text NOT NULL,
	`by_user_id` text NOT NULL,
	`by_role` text NOT NULL,
	`from_level` integer,
	`to_level` integer,
	`note` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`query_id`) REFERENCES `queries`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`by_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `query_events_query_idx` ON `query_events` (`query_id`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`password_hash` text NOT NULL,
	`role` text NOT NULL,
	`name` text NOT NULL,
	`face_reference_image` text,
	`constituency_id` text NOT NULL,
	`booth_id` text,
	`district_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`constituency_id`) REFERENCES `constituencies`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`booth_id`) REFERENCES `polling_booths`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`district_id`) REFERENCES `districts`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_username_unique` ON `users` (`username`);--> statement-breakpoint
CREATE INDEX `users_constituency_idx` ON `users` (`constituency_id`);--> statement-breakpoint
CREATE INDEX `users_booth_idx` ON `users` (`booth_id`);--> statement-breakpoint
CREATE INDEX `users_district_idx` ON `users` (`district_id`);--> statement-breakpoint
CREATE TABLE `voters` (
	`id` text PRIMARY KEY NOT NULL,
	`voter_id` text NOT NULL,
	`name` text NOT NULL,
	`age` integer NOT NULL,
	`constituency_id` text NOT NULL,
	`polling_booth_id` text NOT NULL,
	`face_reference_image` text,
	`registered` integer DEFAULT true NOT NULL,
	`has_voted` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`constituency_id`) REFERENCES `constituencies`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`polling_booth_id`) REFERENCES `polling_booths`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `voters_voter_id_unique` ON `voters` (`voter_id`);--> statement-breakpoint
CREATE INDEX `voters_constituency_idx` ON `voters` (`constituency_id`);--> statement-breakpoint
CREATE INDEX `voters_booth_idx` ON `voters` (`polling_booth_id`);--> statement-breakpoint
CREATE TABLE `votes` (
	`id` text PRIMARY KEY NOT NULL,
	`election_id` text NOT NULL,
	`voter_id` text NOT NULL,
	`candidate_id` text NOT NULL,
	`polling_booth_id` text NOT NULL,
	`constituency_id` text NOT NULL,
	`timestamp` integer NOT NULL,
	FOREIGN KEY (`election_id`) REFERENCES `elections`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`voter_id`) REFERENCES `voters`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`candidate_id`) REFERENCES `candidates`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`polling_booth_id`) REFERENCES `polling_booths`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`constituency_id`) REFERENCES `constituencies`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `votes_election_voter_unique` ON `votes` (`election_id`,`voter_id`);--> statement-breakpoint
CREATE INDEX `votes_election_candidate_idx` ON `votes` (`election_id`,`candidate_id`);--> statement-breakpoint
CREATE INDEX `votes_election_booth_idx` ON `votes` (`election_id`,`polling_booth_id`);