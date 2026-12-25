-- Tournament calendar: per-match length, gender, competition and result text.
-- Legacy rows keep the defaults (5 overs, men, no series) so the original demo flow is untouched.
ALTER TABLE matches ADD COLUMN overs INTEGER NOT NULL DEFAULT 5;
ALTER TABLE matches ADD COLUMN gender TEXT NOT NULL DEFAULT 'men';
ALTER TABLE matches ADD COLUMN series TEXT;
ALTER TABLE matches ADD COLUMN match_no INTEGER;
ALTER TABLE matches ADD COLUMN venue TEXT;
ALTER TABLE matches ADD COLUMN scheduled_at TEXT;
ALTER TABLE matches ADD COLUMN result_text TEXT;
ALTER TABLE matches ADD COLUMN score_a TEXT;
ALTER TABLE matches ADD COLUMN score_b TEXT;
CREATE INDEX IF NOT EXISTS idx_matches_series ON matches(series, match_no);
