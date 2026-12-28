-- Idempotent migration for existing databases to support public doctor directory fields.
ALTER TABLE doctors ADD COLUMN IF NOT EXISTS slug text DEFAULT '';
ALTER TABLE doctors ADD COLUMN IF NOT EXISTS experience text DEFAULT '';
ALTER TABLE doctors ADD COLUMN IF NOT EXISTS languages text DEFAULT 'English';
ALTER TABLE doctors ADD COLUMN IF NOT EXISTS consultation_fee text DEFAULT '₹500';
ALTER TABLE doctors ADD COLUMN IF NOT EXISTS bio text DEFAULT '';
ALTER TABLE doctors ADD COLUMN IF NOT EXISTS focus_areas text DEFAULT '';
ALTER TABLE doctors ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;
