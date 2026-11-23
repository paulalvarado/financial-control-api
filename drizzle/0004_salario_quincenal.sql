ALTER TABLE `recurring_rules` ADD `early_days` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
-- Los recurrentes "Quincenal" se registraron como cada 14 días; el usuario cobra los días 15 y fin de mes.
-- Se pasan a semimonthly con la próxima fecha en el 15 o el fin de mes, y los ingresos pueden llegar hasta 3 días antes.
UPDATE `recurring_rules` SET `frequency` = 'semimonthly', `next_date` = CASE WHEN CAST(substr(`next_date`, 9, 2) AS INTEGER) <= 15 THEN substr(`next_date`, 1, 8) || '15' ELSE date(`next_date`, 'start of month', '+1 month', '-1 day') END, `early_days` = CASE WHEN `type` = 'income' THEN 3 ELSE 0 END WHERE `frequency` = 'biweekly';
