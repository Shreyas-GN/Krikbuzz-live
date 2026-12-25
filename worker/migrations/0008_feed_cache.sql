-- Shared cache for the real-cricket feed. D1 (not per-isolate memory) so every Worker instance
-- together stays inside the provider's free daily quota.
CREATE TABLE IF NOT EXISTS feed_cache (
  key TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  fetched_at INTEGER NOT NULL
);
