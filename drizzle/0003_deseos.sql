CREATE TABLE `wish_contributions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`wish_id` integer NOT NULL,
	`date` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`notes` text,
	FOREIGN KEY (`wish_id`) REFERENCES `wishes`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "wish_contributions_amount_positive" CHECK("wish_contributions"."amount_cents" > 0)
);
--> statement-breakpoint
CREATE INDEX `wish_contributions_wish_date_idx` ON `wish_contributions` (`wish_id`,`date`);--> statement-breakpoint
CREATE TABLE `wishes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`name` text NOT NULL,
	`price_cents` integer NOT NULL,
	`category_id` integer,
	`priority` text DEFAULT 'medium' NOT NULL,
	`annual_interest_rate_bp` integer,
	`target_date` text,
	`url` text,
	`notes` text,
	`status` text DEFAULT 'active' NOT NULL,
	`purchased_at` text,
	`transaction_id` integer,
	`debt_id` integer,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`transaction_id`) REFERENCES `transactions`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`debt_id`) REFERENCES `debts`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "wishes_price_positive" CHECK("wishes"."price_cents" > 0),
	CONSTRAINT "wishes_rate_non_negative" CHECK("wishes"."annual_interest_rate_bp" IS NULL OR "wishes"."annual_interest_rate_bp" >= 0)
);
--> statement-breakpoint
CREATE INDEX `wishes_status_idx` ON `wishes` (`status`);