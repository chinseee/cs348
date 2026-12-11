-- Migration 1: initial schema. See docs/database-design.md for the reasoning behind each choice.
-- Applied by server/db.ts when PRAGMA user_version < 1. Never edit a migration that has shipped; add a new one.

CREATE TABLE users (
  id          INTEGER PRIMARY KEY,
  username    TEXT    NOT NULL UNIQUE COLLATE NOCASE
                      CHECK (length(username) BETWEEN 3 AND 20),
  country     TEXT    NOT NULL
                      CHECK (length(country) = 2 AND country = upper(country)),
  date_joined INTEGER NOT NULL                -- Unix epoch milliseconds (UTC)
) STRICT;

CREATE TABLE game_results (
  id          INTEGER PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  duration_ms INTEGER NOT NULL CHECK (duration_ms >= 0),
  result      TEXT    NOT NULL CHECK (result IN ('win', 'loss')),
  ended_at    INTEGER NOT NULL,               -- Unix epoch milliseconds (UTC)
  difficulty  TEXT    NOT NULL CHECK (difficulty IN ('beginner', 'intermediate', 'expert'))
) STRICT;

-- Leaderboard: fastest wins per difficulty.
CREATE INDEX idx_game_results_leaderboard
  ON game_results (difficulty, result, duration_ms);

-- A user's history, newest first.
CREATE INDEX idx_game_results_user
  ON game_results (user_id, ended_at DESC);
