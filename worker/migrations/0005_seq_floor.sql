-- Keeps ball seq strictly increasing across simulator loops: a new fixture on the same
-- match id continues numbering after seq_floor instead of restarting at 1.
ALTER TABLE matches ADD COLUMN seq_floor INTEGER NOT NULL DEFAULT 0;
