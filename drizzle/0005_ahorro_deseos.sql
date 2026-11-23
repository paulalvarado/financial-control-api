ALTER TABLE `wish_contributions` ADD `transaction_id` integer REFERENCES transactions(id) ON DELETE set null;
