CREATE TABLE `rental_workspaces` (
	`id` text PRIMARY KEY NOT NULL,
	`state` text NOT NULL,
	`role` text DEFAULT 'guest' NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
