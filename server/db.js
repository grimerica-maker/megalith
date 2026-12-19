import {migrateCoast} from "./coast.js";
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

    -- A player's island settlement, put away while they play a game and given back when they leave it.
    CREATE TABLE IF NOT EXISTS island_saves (
      player_id INTEGER PRIMARY KEY,
      saved_at INTEGER NOT NULL,
      data TEXT NOT NULL
    );

    -- How many great stones each House had hauled when a Flood came, kept so every member is scored alike.
    CREATE TABLE IF NOT EXISTS house_floods (
      board_id INTEGER NOT NULL DEFAULT 0,
      house TEXT NOT NULL,
      season INTEGER NOT NULL,
      stones INTEGER NOT NULL,
      PRIMARY KEY (board_id, house, season)
    );
    -- Every disaster that struck a settlement (and every Great Flood), kept so it can be watched again:
    -- the settlement as it stood, the event and the seed re-run the same physics exactly.
    -- Buildings knocked down by a disaster or a raid, which can be put back for timber for a few days.
    CREATE TABLE IF NOT EXISTS fallen (
      player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      bx INTEGER NOT NULL, by INTEGER NOT NULL, kind TEXT NOT NULL, braced INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL,
      PRIMARY KEY (player_id, bx, by)
    );
    CREATE TABLE IF NOT EXISTS strikes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      label TEXT NOT NULL,
      event TEXT NOT NULL,
      level TEXT NOT NULL,
      seed INTEGER NOT NULL,
      result TEXT NOT NULL,
      at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS strikes_player ON strikes (player_id, id);

    -- Boards: one game of Megalith, played out from the first dawn to the Great Flood by a handful of players.
    -- Each runs on its own clock: a live board's day lasts day_secs real seconds; a slow board's a real day.
    CREATE TABLE IF NOT EXISTS boards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL,
      name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      seats INTEGER NOT NULL,
      days INTEGER NOT NULL,
      every INTEGER NOT NULL,
      day_secs INTEGER NOT NULL,
      seed INTEGER NOT NULL,
      created_by INTEGER,
      created_at INTEGER NOT NULL,
      starts_at INTEGER,
      ended_at INTEGER,
      results TEXT
    );
    -- Each finished game, per player: where they placed and what it did to their rating.
    CREATE TABLE IF NOT EXISTS board_results (
      board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
      player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      place INTEGER NOT NULL,
      score INTEGER NOT NULL,
      tier TEXT NOT NULL,
      rating_before INTEGER, rating_after INTEGER,
      at INTEGER NOT NULL,
      PRIMARY KEY (board_id, player_id)
    );

    -- The marks of the old script each player has learned (beyond the ones every apprentice starts with).
    CREATE TABLE IF NOT EXISTS glyphs_known (
      player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      glyph TEXT NOT NULL,
      PRIMARY KEY (player_id, glyph)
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
    -- One row per player per game day they tried the daily myth.
    CREATE TABLE IF NOT EXISTS myth_days (
      player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      day TEXT NOT NULL,
      myth_id TEXT NOT NULL,
      tries INTEGER NOT NULL DEFAULT 0,
      done INTEGER NOT NULL DEFAULT 0,
      solved INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (player_id, day)
    );

    -- Fragments of the hidden story a player has found: myths read, secrets uncovered.
    CREATE TABLE IF NOT EXISTS lore (
      player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      key TEXT NOT NULL,
      at INTEGER NOT NULL,
      PRIMARY KEY (player_id, key)
    );

    -- A player's progress through each expedition: room, items carried, what has been done.
    CREATE TABLE IF NOT EXISTS expedition_runs (
      player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      exp_id TEXT NOT NULL,
      state TEXT NOT NULL,
      PRIMARY KEY (player_id, exp_id)
    );

    -- House chat, and reports on it.
    CREATE TABLE IF NOT EXISTS chat (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      house TEXT NOT NULL,
      player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      text TEXT NOT NULL,
      at INTEGER NOT NULL,
      hidden INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS chat_house ON chat (house, id);
    CREATE TABLE IF NOT EXISTS chat_reports (
      message_id INTEGER NOT NULL REFERENCES chat(id) ON DELETE CASCADE,
      player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      at INTEGER NOT NULL,
      PRIMARY KEY (message_id, player_id)
    );

    -- How each player came through each season's Great Flood.
    CREATE TABLE IF NOT EXISTS season_results (
      season INTEGER NOT NULL,
      player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      house TEXT,
      score INTEGER NOT NULL,
      tier TEXT NOT NULL,
      parts TEXT NOT NULL,
      stage INTEGER NOT NULL DEFAULT 0,
      at INTEGER NOT NULL,
      seen INTEGER NOT NULL DEFAULT 0,
      survival TEXT,
      PRIMARY KEY (season, player_id)
    );

    -- Work crews: villagers set to gather on one tile. A player can run several.
    CREATE TABLE IF NOT EXISTS crews (
      player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      x INTEGER NOT NULL, y INTEGER NOT NULL,
      villagers INTEGER NOT NULL,
      PRIMARY KEY (player_id, x, y)
    );

    -- Blocks a player has placed on their own plot (free building).
    CREATE TABLE IF NOT EXISTS plot_blocks (
      player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      bx INTEGER NOT NULL, by INTEGER NOT NULL,
      kind TEXT NOT NULL,
      PRIMARY KEY (player_id, bx, by)
    );

    -- First-week goals a player has claimed the reward for.
    -- A catapult raid: the level as it was at the start, and every shot fired.
    CREATE TABLE IF NOT EXISTS raids (
      id INTEGER PRIMARY KEY,
      attacker_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      defender_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      level TEXT NOT NULL,
      shots TEXT NOT NULL DEFAULT '[]',
      seed INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'live',
      result TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS raids_defender_day ON raids(defender_id,created_at DESC);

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
  db.exec(`
    CREATE TABLE IF NOT EXISTS civilizations(pid INTEGER,board INTEGER,data TEXT,PRIMARY KEY(pid,board));
    CREATE TABLE IF NOT EXISTS artifacts(pid INTEGER,item TEXT,PRIMARY KEY(pid,item));
    CREATE TABLE IF NOT EXISTS monuments(id INTEGER PRIMARY KEY,pid INTEGER,board INTEGER,season INTEGER,data TEXT,UNIQUE(pid,board,season));
    CREATE TABLE IF NOT EXISTS diplomacy(id INTEGER PRIMARY KEY AUTOINCREMENT,board INTEGER,season INTEGER,sender INTEGER,receiver INTEGER,kind TEXT,give TEXT,want TEXT,active INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS guest_claims(token TEXT PRIMARY KEY REFERENCES login_tokens(token) ON DELETE CASCADE, pid INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS rooms(board INTEGER PRIMARY KEY REFERENCES boards(id) ON DELETE CASCADE, code TEXT UNIQUE NOT NULL);
    CREATE TABLE IF NOT EXISTS visits(pid INTEGER NOT NULL, day INTEGER NOT NULL, PRIMARY KEY(pid,day));
    CREATE TABLE IF NOT EXISTS starts(pid INTEGER PRIMARY KEY, day INTEGER NOT NULL, guest INTEGER NOT NULL);
  `);
  migrate(db);
  migrateCoast(db);
  return db;
}

// Bring a database from an older build up to date. Safe to run more than once.
export function migrate(db) {
  // Columns added after the first release. Adding one that exists throws, which is fine.
  for (const sql of [
    'ALTER TABLE players ADD COLUMN tutorial_step INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE players ADD COLUMN peaceful INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE players ADD COLUMN disasters_seen INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE players ADD COLUMN npc INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE players ADD COLUMN npc_day TEXT',
    'ALTER TABLE players ADD COLUMN secrets INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE players ADD COLUMN hauled INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE players ADD COLUMN floods_seen INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE players ADD COLUMN chat_banned INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE players ADD COLUMN reminders INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE players ADD COLUMN remind_token TEXT',
    'ALTER TABLE players ADD COLUMN reminded_day TEXT',
    'ALTER TABLE players ADD COLUMN party_day TEXT',
    'ALTER TABLE players ADD COLUMN streak INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE players ADD COLUMN streak_day TEXT',
    'ALTER TABLE players ADD COLUMN last_seen INTEGER',
    'ALTER TABLE plot_blocks ADD COLUMN placed_at INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE players ADD COLUMN walls_moved INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE players ADD COLUMN moves_banked INTEGER NOT NULL DEFAULT 3',
    'ALTER TABLE players ADD COLUMN board_id INTEGER',
    'ALTER TABLE players ADD COLUMN rating INTEGER NOT NULL DEFAULT 1000',
    'ALTER TABLE players ADD COLUMN games INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE players ADD COLUMN wins INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE players ADD COLUMN bot_day TEXT',
    'ALTER TABLE players ADD COLUMN bot INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE chat ADD COLUMN board_id INTEGER',
    'ALTER TABLE season_results ADD COLUMN survival TEXT',
    'ALTER TABLE players ADD COLUMN hungry INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE players ADD COLUMN trade_day TEXT',
    'ALTER TABLE players ADD COLUMN catapult_wrecked INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE players ADD COLUMN bot_level INTEGER NOT NULL DEFAULT 1',
    'ALTER TABLE plot_blocks ADD COLUMN braced INTEGER NOT NULL DEFAULT 0',
  ]) {
    try { db.exec(sql); } catch { /* already there */ }
  }
  // ALTER preserves the terms of already pending trades. Fail visibly on
  // migration errors so the service never accepts half-migrated proposals.
  const columns=db.prepare('PRAGMA table_info(diplomacy)').all();
  for(const name of ['give_qty','want_qty']){
    if(!columns.some(c=>c.name===name))db.exec(`ALTER TABLE diplomacy ADD COLUMN ${name} INTEGER NOT NULL DEFAULT 10`);
  }
  // The first builds allowed one gather order per player, in an "orders" table. Move those into crews.
  const old = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'orders'").get();
  if (old) {
    db.exec(`INSERT OR IGNORE INTO crews (player_id, x, y, villagers) SELECT player_id, x, y, villagers FROM orders;
             DROP TABLE orders;`);
  }
  // Players who read the first tablet before fragments were kept get it in their list.
  db.exec(`INSERT OR IGNORE INTO lore (player_id, key, at) SELECT id, 'first', created_at FROM players WHERE tutorial_step >= 6 AND tutorial_step < 200 AND npc = 0`);
  // Plots from the first build used flat blocks. Map them onto settlement buildings.
  db.exec(`UPDATE OR IGNORE plot_blocks SET kind = 'wall_stone' WHERE kind = 'stone';
           UPDATE OR IGNORE plot_blocks SET kind = 'wall_timber' WHERE kind = 'timber';
           DELETE FROM plot_blocks WHERE kind NOT IN ('seawall','wall_stone','wall_timber','home','granary','workshop','tower',
             'temple','observatory','shelter','vault','banner','ruin');
           DELETE FROM plot_blocks WHERE bx >= 12 OR by >= 8;`);
}
