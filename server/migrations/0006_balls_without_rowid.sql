-- Cut D1 row writes per delivery from ~4 to 1 (D1 bills every index entry as a written row).
-- balls becomes a clustered table keyed by (match_id, seq): no rowid, no secondary indexes.
-- `id` stays as a plain column holding the seq, so API payloads are unchanged.
CREATE TABLE balls_new (
  id INTEGER NOT NULL,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  innings INTEGER NOT NULL,
  over_num INTEGER NOT NULL,
  ball_in_over INTEGER NOT NULL,
  batsman TEXT NOT NULL,
  bowler TEXT NOT NULL,
  runs INTEGER NOT NULL DEFAULT 0,
  extras INTEGER NOT NULL DEFAULT 0,
  extra_type TEXT CHECK(extra_type IN ('wide', 'noball')),
  is_wicket INTEGER NOT NULL DEFAULT 0,
  wicket_type TEXT,
  commentary TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (match_id, seq)
) WITHOUT ROWID;

INSERT INTO balls_new (id, match_id, seq, innings, over_num, ball_in_over, batsman, bowler, runs, extras, extra_type, is_wicket, wicket_type, commentary, created_at)
SELECT seq, match_id, seq, innings, over_num, ball_in_over, batsman, bowler, runs, extras, extra_type, is_wicket, wicket_type, commentary, created_at FROM balls;

DROP TABLE balls;
ALTER TABLE balls_new RENAME TO balls;
