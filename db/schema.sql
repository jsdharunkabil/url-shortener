CREATE SEQUENCE IF NOT EXISTS url_id_seq START 100000;

CREATE TABLE IF NOT EXISTS urls (
  id         BIGINT PRIMARY KEY,
  code       VARCHAR(12) UNIQUE NOT NULL,
  long_url   TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now(),
  expires_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS clicks (
  id         BIGSERIAL PRIMARY KEY,
  event_id   TEXT UNIQUE NOT NULL,      -- Redis stream ID, makes inserts idempotent
  code       VARCHAR(12) NOT NULL,
  clicked_at TIMESTAMPTZ NOT NULL,
  ip         TEXT,
  user_agent TEXT
);

CREATE INDEX IF NOT EXISTS idx_clicks_code_time ON clicks (code, clicked_at DESC);