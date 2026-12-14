CREATE INDEX IF NOT EXISTS `account_provider_account_idx` ON `account` (`provider_id`,`account_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `session_expires_at_idx` ON `session` (`expires_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `user_role_idx` ON `user` (`role`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `user_created_at_idx` ON `user` (`created_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `verification_expires_at_idx` ON `verification` (`expires_at`);