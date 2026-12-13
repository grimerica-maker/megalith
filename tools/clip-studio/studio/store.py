"""Clip Studio's memory: one SQLite file with settings, linked accounts, episodes, clips and posts."""
import json
import os
import sqlite3
import threading
import time
from pathlib import Path

DATA = Path(os.environ.get("STUDIO_DATA", "/var/lib/clip-studio"))
DB_PATH = DATA / "studio.db"
_lock = threading.RLock()
_conn = None


def db():
    global _conn
    if _conn is None:
        DATA.mkdir(parents=True, exist_ok=True)
        _conn = sqlite3.connect(DB_PATH, check_same_thread=False, isolation_level=None)
        _conn.row_factory = sqlite3.Row
        _conn.execute("PRAGMA journal_mode=WAL")
        _conn.executescript(SCHEMA)
    return _conn


SCHEMA = """
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
-- A linked account: a YouTube channel, a Facebook Page or an Instagram account. Secrets live in 'secret' (JSON).
CREATE TABLE IF NOT EXISTS accounts (
  id INTEGER PRIMARY KEY, platform TEXT NOT NULL, ext_id TEXT NOT NULL, name TEXT NOT NULL,
  secret TEXT NOT NULL DEFAULT '{}', linked_at INTEGER NOT NULL, UNIQUE(platform, ext_id));
CREATE TABLE IF NOT EXISTS episodes (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, kind TEXT NOT NULL, layout TEXT NOT NULL, link TEXT NOT NULL DEFAULT '',
  file TEXT NOT NULL, size INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS clips (
  id INTEGER PRIMARY KEY, episode_id INTEGER NOT NULL, kind TEXT NOT NULL, home TEXT NOT NULL,
  title TEXT NOT NULL, description TEXT NOT NULL, start REAL NOT NULL, end REAL NOT NULL,
  file TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'review', created_at INTEGER NOT NULL);
-- One planned post of one clip to one account.
CREATE TABLE IF NOT EXISTS posts (
  id INTEGER PRIMARY KEY, clip_id INTEGER NOT NULL, account_id INTEGER NOT NULL, due_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled', tries INTEGER NOT NULL DEFAULT 0, result TEXT NOT NULL DEFAULT '',
  posted_at INTEGER, UNIQUE(clip_id, account_id));
"""


def now():
    return int(time.time())


def q(sql, *args):
    with _lock:
        return [dict(r) for r in db().execute(sql, args).fetchall()]


def one(sql, *args):
    rows = q(sql, *args)
    return rows[0] if rows else None


def run(sql, *args):
    with _lock:
        cur = db().execute(sql, args)
        return cur.lastrowid


def get(key, default=None):
    r = one("SELECT value FROM settings WHERE key = ?", key)
    return json.loads(r["value"]) if r else default


def put(key, value):
    run("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        key, json.dumps(value))


def account_secret(acc):
    return json.loads(acc["secret"] or "{}")


def save_account(platform, ext_id, name, secret):
    old = one("SELECT id FROM accounts WHERE platform = ? AND ext_id = ?", platform, ext_id)
    if old:
        run("UPDATE accounts SET name = ?, secret = ?, linked_at = ? WHERE id = ?", name, json.dumps(secret), now(), old["id"])
        return old["id"]
    return run("INSERT INTO accounts (platform, ext_id, name, secret, linked_at) VALUES (?, ?, ?, ?, ?)",
               platform, ext_id, name, json.dumps(secret), now())


def set_episode(eid, **kw):
    kw["updated_at"] = now()
    cols = ", ".join(f"{k} = ?" for k in kw)
    run(f"UPDATE episodes SET {cols} WHERE id = ?", *kw.values(), eid)
