// SQLite storage, using Node's built-in driver (no native packages to install).
import { DatabaseSync } from 'node:sqlite';

export function openDb(file = process.env.DB_FILE || 'megalith.db') {
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS players (
      id INTEGER PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      name TEXT,
      house TEXT,
      plot_x INTEGER, plot_y INTEGER,
      food REAL NOT NULL DEFAULT 20,
      stone REAL NOT NULL DEFAULT 5,
      timber REAL NOT NULL DEFAULT 5,
      ore REAL NOT NULL DEFAULT 0,
      villagers INTEGER NOT NULL DEFAULT 3,
      fortify INTEGER NOT NULL DEFAULT 0,
      moves_day TEXT,
      moves_used INTEGER NOT NULL DEFAULT 0,
      settled_at INTEGER NOT NULL,
      last_seen INTEGER,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS login_tokens (
      token TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );

    -- Where a player's villagers are working. One order per player for now.
    CREATE TABLE IF NOT EXISTS orders (
      player_id INTEGER PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
      x INTEGER NOT NULL, y INTEGER NOT NULL,
      villagers INTEGER NOT NULL
    );

    -- Blocks a player has placed on their own plot (free building).
    CREATE TABLE IF NOT EXISTS plot_blocks (
      player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      bx INTEGER NOT NULL, by INTEGER NOT NULL,
      kind TEXT NOT NULL,
      PRIMARY KEY (player_id, bx, by)
    );

    -- First-week goals a player has claimed the reward for.
    CREATE TABLE IF NOT EXISTS goal_claims (
      player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      goal TEXT NOT NULL,
      at INTEGER NOT NULL,
      PRIMARY KEY (player_id, goal)
    );

    -- What happened while a player was away, shown as the overnight report.
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY,
      player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      at INTEGER NOT NULL,
      text TEXT NOT NULL
    );
  `);
  // Columns added after the first release. Adding one that exists throws, which is fine.
  for (const sql of ['ALTER TABLE players ADD COLUMN tutorial_step INTEGER NOT NULL DEFAULT 0']) {
    try { db.exec(sql); } catch { /* already there */ }
  }
  return db;
}
