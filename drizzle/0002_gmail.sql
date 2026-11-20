CREATE TABLE `detected_expenses` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`gmail_message_id` text NOT NULL,
	`email_rule_id` integer,
	`from_address` text NOT NULL,
	`subject` text NOT NULL,
	`snippet` text,
	`received_at` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`currency` text DEFAULT 'USD' NOT NULL,
	`merchant` text,
	`suggested_category_id` integer,
	`suggested_account_id` integer,
	`possible_duplicate_id` integer,
	`status` text DEFAULT 'pending' NOT NULL,
	`transaction_id` integer,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`resolved_at` text,
	FOREIGN KEY (`email_rule_id`) REFERENCES `email_rules`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`suggested_category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`suggested_account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`possible_duplicate_id`) REFERENCES `transactions`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`transaction_id`) REFERENCES `transactions`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `detected_gmail_message_unique` ON `detected_expenses` (`gmail_message_id`);--> statement-breakpoint
CREATE INDEX `detected_status_idx` ON `detected_expenses` (`status`);--> statement-breakpoint
CREATE TABLE `email_rules` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`name` text NOT NULL,
	`from_pattern` text NOT NULL,
	`subject_pattern` text,
	`amount_regex` text NOT NULL,
	`merchant_regex` text,
	`default_category_id` integer,
	`default_account_id` integer,
	`active` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`default_category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`default_account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `gmail_accounts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`email` text NOT NULL,
	`refresh_token_enc` text NOT NULL,
	`last_sync_at` text,
	`active` integer DEFAULT true NOT NULL
);
