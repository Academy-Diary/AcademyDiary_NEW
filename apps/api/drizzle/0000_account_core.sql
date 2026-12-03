CREATE TABLE `academy` (
	`id` bigint AUTO_INCREMENT NOT NULL,
	`name` varchar(100) NOT NULL,
	`address` varchar(255),
	`phone` varchar(20),
	`teacher_join_key` varchar(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin,
	`teacher_join_key_issued_at` datetime,
	`status` enum('PENDING','APPROVED','REJECTED','SUSPENDED') NOT NULL DEFAULT 'PENDING',
	`reviewed_by_user_id` bigint,
	`reviewed_at` datetime,
	`reject_reason` varchar(255),
	`reapplied_at` datetime,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `academy_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_academy_teacher_join_key` UNIQUE(`teacher_join_key`),
	CONSTRAINT `ck_academy_teacher_join_key_upper` CHECK(`academy`.`teacher_join_key` IS NULL OR `academy`.`teacher_join_key` = UPPER(`academy`.`teacher_join_key`)),
	CONSTRAINT `ck_academy_review_state` CHECK((`academy`.`status` = 'PENDING') = (`academy`.`reviewed_at` IS NULL) AND (`academy`.`reviewed_at` IS NULL) = (`academy`.`reviewed_by_user_id` IS NULL)),
	CONSTRAINT `ck_academy_reject_reason` CHECK(`academy`.`status` = 'REJECTED' OR `academy`.`reject_reason` IS NULL)
);
--> statement-breakpoint
CREATE TABLE `academy_member` (
	`id` bigint AUTO_INCREMENT NOT NULL,
	`academy_id` bigint NOT NULL,
	`user_id` bigint NOT NULL,
	`role` enum('CHIEF','TEACHER','PARENT','STUDENT') NOT NULL,
	`status` enum('PENDING','ACTIVE','REJECTED','LEFT') NOT NULL,
	`family_id` bigint,
	`joined_at` datetime,
	`left_at` datetime,
	`academy_approval_acked_at` datetime,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `academy_member_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_academy_member_academy_id_user_id` UNIQUE(`academy_id`,`user_id`),
	CONSTRAINT `ck_academy_member_family_role` CHECK((`academy_member`.`role` IN ('PARENT', 'STUDENT') AND `academy_member`.`family_id` IS NOT NULL) OR (`academy_member`.`role` IN ('CHIEF', 'TEACHER') AND `academy_member`.`family_id` IS NULL)),
	CONSTRAINT `ck_academy_member_status_dates` CHECK((`academy_member`.`status` IN ('ACTIVE', 'LEFT')) = (`academy_member`.`joined_at` IS NOT NULL) AND (`academy_member`.`status` = 'LEFT') = (`academy_member`.`left_at` IS NOT NULL)),
	CONSTRAINT `ck_academy_member_approval_ack` CHECK(`academy_member`.`role` = 'CHIEF' OR `academy_member`.`academy_approval_acked_at` IS NULL)
);
--> statement-breakpoint
CREATE TABLE `family` (
	`id` bigint AUTO_INCREMENT NOT NULL,
	`academy_id` bigint NOT NULL,
	`code` varchar(12) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
	`label` varchar(50),
	`code_issued_at` datetime NOT NULL,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `family_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_family_code` UNIQUE(`code`),
	CONSTRAINT `uq_family_id_academy_id` UNIQUE(`id`,`academy_id`),
	CONSTRAINT `ck_family_code_upper` CHECK(`family`.`code` = UPPER(`family`.`code`))
);
--> statement-breakpoint
CREATE TABLE `user` (
	`id` bigint AUTO_INCREMENT NOT NULL,
	`login_id` varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
	`password_hash` varchar(255) NOT NULL,
	`name` varchar(50) NOT NULL,
	`birth_date` date,
	`phone` varchar(20),
	`email` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin,
	`profile_image_url` varchar(500),
	`status` enum('PENDING_CONSENT','ACTIVE','WITHDRAWN') NOT NULL,
	`system_role` enum('USER','ADMIN') NOT NULL DEFAULT 'USER',
	`password_must_change` boolean NOT NULL DEFAULT false,
	`last_web_academy_id` bigint,
	`last_mobile_academy_id` bigint,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `user_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_user_login_id` UNIQUE(`login_id`),
	CONSTRAINT `uq_user_email` UNIQUE(`email`),
	CONSTRAINT `ck_user_login_id_lower` CHECK(`user`.`login_id` = LOWER(`user`.`login_id`)),
	CONSTRAINT `ck_user_email_lower` CHECK(`user`.`email` IS NULL OR `user`.`email` = LOWER(`user`.`email`)),
	CONSTRAINT `ck_user_phone_digits` CHECK(`user`.`phone` IS NULL OR `user`.`phone` REGEXP '^[0-9]{9,11}$')
);
--> statement-breakpoint
CREATE TABLE `auth_session` (
	`id` bigint AUTO_INCREMENT NOT NULL,
	`user_id` bigint NOT NULL,
	`product` enum('WEB','MOBILE') NOT NULL,
	`refresh_transport` enum('COOKIE','BODY') NOT NULL,
	`last_used_at` datetime NOT NULL,
	`expires_at` datetime NOT NULL,
	`revoked_at` datetime,
	`revoke_reason` enum('LOGOUT','PASSWORD_CHANGED','PASSWORD_RESET','PASSWORD_RESET_BY_CHIEF','PASSWORD_RESET_BY_PARENT','REFRESH_REUSED','WITHDRAWN'),
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `auth_session_id` PRIMARY KEY(`id`),
	CONSTRAINT `ck_auth_session_revoke` CHECK((`auth_session`.`revoked_at` IS NULL) = (`auth_session`.`revoke_reason` IS NULL)),
	CONSTRAINT `ck_auth_session_expiry` CHECK(`auth_session`.`expires_at` > `auth_session`.`created_at`)
);
--> statement-breakpoint
CREATE TABLE `refresh_token` (
	`id` bigint AUTO_INCREMENT NOT NULL,
	`session_id` bigint NOT NULL,
	`token_hash` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
	`expires_at` datetime NOT NULL,
	`used_at` datetime,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `refresh_token_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_refresh_token_token_hash` UNIQUE(`token_hash`),
	CONSTRAINT `ck_refresh_token_hash_len` CHECK(CHAR_LENGTH(`refresh_token`.`token_hash`) = 64)
);
--> statement-breakpoint
ALTER TABLE `academy` ADD CONSTRAINT `fk_academy_reviewed_by_user_id` FOREIGN KEY (`reviewed_by_user_id`) REFERENCES `user`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `academy_member` ADD CONSTRAINT `fk_academy_member_academy_id` FOREIGN KEY (`academy_id`) REFERENCES `academy`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `academy_member` ADD CONSTRAINT `fk_academy_member_user_id` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `academy_member` ADD CONSTRAINT `fk_academy_member_family_id_academy_id` FOREIGN KEY (`family_id`,`academy_id`) REFERENCES `family`(`id`,`academy_id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `family` ADD CONSTRAINT `fk_family_academy_id` FOREIGN KEY (`academy_id`) REFERENCES `academy`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `user` ADD CONSTRAINT `fk_user_last_web_academy_id` FOREIGN KEY (`last_web_academy_id`) REFERENCES `academy`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `user` ADD CONSTRAINT `fk_user_last_mobile_academy_id` FOREIGN KEY (`last_mobile_academy_id`) REFERENCES `academy`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `auth_session` ADD CONSTRAINT `fk_auth_session_user_id` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `refresh_token` ADD CONSTRAINT `fk_refresh_token_session_id` FOREIGN KEY (`session_id`) REFERENCES `auth_session`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `ix_academy_status_created_at` ON `academy` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `ix_academy_member_family_id_academy_id_role` ON `academy_member` (`family_id`,`academy_id`,`role`);--> statement-breakpoint
CREATE INDEX `ix_auth_session_user_id_revoked_at` ON `auth_session` (`user_id`,`revoked_at`);--> statement-breakpoint
CREATE INDEX `ix_auth_session_expires_at` ON `auth_session` (`expires_at`);--> statement-breakpoint
CREATE INDEX `ix_auth_session_revoked_at` ON `auth_session` (`revoked_at`);