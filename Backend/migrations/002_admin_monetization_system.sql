-- Migration: Admin moderation system
-- Run once against your existing database:
--   mysql -u root -p studystay < migrations/002_admin_monetization_system.sql

USE `studystay`;

ALTER TABLE properties
ADD COLUMN approval_status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
ADD COLUMN rejection_reason TEXT NULL;

ALTER TABLE posts
ADD COLUMN approval_status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
ADD COLUMN rejection_reason TEXT NULL;

-- Don't hide everything you already had live behind the new gate.
UPDATE properties SET approval_status = 'approved' WHERE approval_status = 'pending';
UPDATE posts SET approval_status = 'approved' WHERE approval_status = 'pending';

ALTER TABLE users
ADD COLUMN is_suspended BOOLEAN NOT NULL DEFAULT FALSE;
