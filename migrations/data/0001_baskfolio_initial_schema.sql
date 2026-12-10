-- Baskfolio data Worker initial schema.
-- Captured from the validated preview D1 schema; contains schema only, no user data.
-- IF NOT EXISTS keeps this safe to apply to the already-initialized preview database.

CREATE TABLE IF NOT EXISTS alert_email_preferences (
  user_id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 0,
  cadence TEXT NOT NULL DEFAULT 'immediate',
  updated_at TEXT NOT NULL,
  last_digest_at TEXT
);

CREATE TABLE IF NOT EXISTS alert_email_queue (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  event_key TEXT NOT NULL,
  to_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  sent_at TEXT,
  last_error TEXT,
  UNIQUE(user_id, event_key)
);

CREATE TABLE IF NOT EXISTS alert_event_reads (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  event_key TEXT NOT NULL,
  read_at TEXT NOT NULL,
  UNIQUE(user_id, event_key)
);

CREATE TABLE IF NOT EXISTS alert_events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  symbol TEXT NOT NULL,
  event_key TEXT NOT NULL,
  event_type TEXT NOT NULL,
  title TEXT NOT NULL,
  source_url TEXT,
  published_at TEXT,
  priority TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(user_id, event_key)
);

CREATE TABLE IF NOT EXISTS alert_monitoring_state (
  symbol TEXT PRIMARY KEY,
  last_checked_at TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  error TEXT,
  items_seen INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS alert_preferences (
  user_id TEXT PRIMARY KEY,
  notify_elevated INTEGER NOT NULL DEFAULT 1,
  notify_standard INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS alert_push_queue (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  event_key TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  payload TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  sent_at TEXT,
  last_error TEXT,
  UNIQUE(user_id, event_key, endpoint)
);

CREATE TABLE IF NOT EXISTS alert_push_subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(user_id, endpoint)
);

CREATE TABLE IF NOT EXISTS alert_subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  symbol TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  min_priority TEXT NOT NULL DEFAULT 'all',
  token_address TEXT,
  UNIQUE(user_id, symbol)
);

CREATE TABLE IF NOT EXISTS auth_challenges (
  nonce TEXT PRIMARY KEY,
  address TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS evidence_review_history (
  id TEXT PRIMARY KEY,
  review_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  status TEXT NOT NULL,
  rationale TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS evidence_reviews (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  investigation_id TEXT NOT NULL,
  review_key TEXT NOT NULL,
  source_url TEXT,
  source_title TEXT,
  claim_text TEXT,
  status TEXT NOT NULL,
  rationale TEXT,
  reviewed_at TEXT NOT NULL,
  UNIQUE(user_id, investigation_id, review_key)
);

CREATE TABLE IF NOT EXISTS investigations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  wallet_address TEXT NOT NULL,
  symbol TEXT NOT NULL,
  issuer_name TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(user_id, wallet_address, symbol)
);

CREATE TABLE IF NOT EXISTS token_monitoring_state (
  address TEXT PRIMARY KEY,
  symbol TEXT NOT NULL,
  total_supply TEXT,
  paused_features TEXT NOT NULL DEFAULT '[]',
  nav_price TEXT,
  nav_updated_at TEXT,
  multiplier TEXT,
  decimals INTEGER,
  market_price_usd TEXT,
  liquidity_usd TEXT,
  market_observed_at TEXT,
  last_checked_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'success',
  error TEXT
);

CREATE TABLE IF NOT EXISTS token_transfer_monitor_state (
  address TEXT PRIMARY KEY,
  symbol TEXT NOT NULL,
  last_scanned_block INTEGER NOT NULL DEFAULT 0,
  last_checked_at TEXT,
  status TEXT NOT NULL DEFAULT 'not_configured',
  error TEXT,
  pending_from_block INTEGER,
  pending_to_block INTEGER,
  page_key TEXT,
  page_key_updated_at TEXT
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  auth_provider TEXT NOT NULL,
  provider_subject TEXT NOT NULL,
  last_seen_at TEXT
);

CREATE TABLE IF NOT EXISTS watchlist (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  token_address TEXT NOT NULL,
  symbol TEXT NOT NULL,
  issuer_name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(user_id, token_address)
);

CREATE INDEX IF NOT EXISTS idx_alert_email_queue_due
  ON alert_email_queue(status, next_attempt_at);

CREATE INDEX IF NOT EXISTS idx_alert_events_user_created
  ON alert_events(user_id, created_at);

CREATE INDEX IF NOT EXISTS idx_alert_push_queue_due
  ON alert_push_queue(status, next_attempt_at, created_at);

CREATE INDEX IF NOT EXISTS idx_auth_challenges_expiry
  ON auth_challenges(expires_at);

CREATE INDEX IF NOT EXISTS idx_evidence_review_history_review
  ON evidence_review_history(review_id, created_at);

CREATE INDEX IF NOT EXISTS idx_evidence_reviews_user_reviewed
  ON evidence_reviews(user_id, reviewed_at);

CREATE INDEX IF NOT EXISTS idx_watchlist_user_created
  ON watchlist(user_id, created_at);
