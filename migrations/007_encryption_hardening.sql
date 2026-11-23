-- Migration 007: Encryption at Rest & Security Hardening
-- Blind indexes and encrypted PII support

-- 1. Add blind_hash to user_identifiers for O(1) indexed lookup of encrypted identifiers (e.g. EMAIL)
ALTER TABLE user_identifiers ADD COLUMN blind_hash TEXT;
CREATE INDEX IF NOT EXISTS user_identifiers_blind_hash_idx ON user_identifiers(institution_id, kind, blind_hash);
CREATE UNIQUE INDEX IF NOT EXISTS user_identifiers_kind_blind_hash ON user_identifiers(institution_id, kind, blind_hash) WHERE blind_hash IS NOT NULL;

-- 2. Add email_encrypted and email_hash to users table for direct encrypted profile lookups
ALTER TABLE users ADD COLUMN email_encrypted TEXT;
ALTER TABLE users ADD COLUMN email_hash TEXT;
CREATE INDEX IF NOT EXISTS users_email_hash_idx ON users(institution_id, email_hash);
