PRAGMA foreign_keys = OFF;

CREATE TABLE matches_new (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  team_a TEXT NOT NULL,
  team_b TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'live' CHECK (status IN ('live', 'innings_break', 'completed', 'upcoming')),
  current_innings INTEGER NOT NULL DEFAULT 1,
  target INTEGER,
  innings_summary TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO matches_new (id, title, team_a, team_b, status, current_innings, target, innings_summary, created_at)
SELECT id, title, team_a, team_b, status, current_innings, target, innings_summary, created_at FROM matches;

DROP TABLE matches;
ALTER TABLE matches_new RENAME TO matches;

UPDATE matches SET status = 'upcoming' WHERE id = 'pak-sa';

PRAGMA foreign_keys = ON;
