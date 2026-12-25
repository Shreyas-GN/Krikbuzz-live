-- Match format drives the over-prediction bucket ranges (T10, T20, ODI, TEST).
-- Existing rows are T20, which keeps the original '0-5' / '6-10' / '11+' labels valid.
ALTER TABLE matches ADD COLUMN format TEXT NOT NULL DEFAULT 'T20';

-- Bucket labels now vary per format, so the fixed CHECK on predictions.bucket is dropped and the
-- API validates the label against the match's format instead. SQLite cannot drop a CHECK in place,
-- so the table is rebuilt with the same columns, constraints and index.
CREATE TABLE predictions_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  innings INTEGER NOT NULL,
  over_num INTEGER NOT NULL,
  bucket TEXT NOT NULL,
  points_awarded INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(match_id, user_id, innings, over_num)
);

INSERT INTO predictions_new (id, match_id, user_id, innings, over_num, bucket, points_awarded, created_at)
SELECT id, match_id, user_id, innings, over_num, bucket, points_awarded, created_at FROM predictions;

DROP TABLE predictions;
ALTER TABLE predictions_new RENAME TO predictions;
CREATE INDEX IF NOT EXISTS idx_predictions_match_user ON predictions(match_id, user_id);
