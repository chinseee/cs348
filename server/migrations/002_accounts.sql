-- Migration 2: user accounts (passwords + login sessions).

-- scrypt hash in the form  scrypt$N$r$p$<salt b64>$<hash b64>  (see server/auth/passwords.ts).
-- NULL only for users created before this migration; they can't sign in until given a password.
ALTER TABLE users ADD COLUMN password_hash TEXT;

-- One row per signed-in browser. The cookie holds a random token; only its SHA-256 is stored,
-- so a leaked database can't be used to hijack sessions.
CREATE TABLE sessions (
  token_hash TEXT    PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,                -- Unix epoch milliseconds (UTC)
  expires_at INTEGER NOT NULL                 -- Unix epoch milliseconds (UTC)
) STRICT;

CREATE INDEX idx_sessions_user ON sessions (user_id);
