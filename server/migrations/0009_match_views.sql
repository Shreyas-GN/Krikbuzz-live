-- Page-view counter shown on each match. Incremented by POST /api/matches/:id/view (rate limited per visitor).
ALTER TABLE matches ADD COLUMN views INTEGER NOT NULL DEFAULT 0;
