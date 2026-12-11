// House chat: only members of the same House can read and write. Short messages, a rate limit,
// and reports: three people reporting a message hides it, and the admin can stop someone chatting.
import { GameError } from './game.js';

const fail = (m) => { throw new GameError(m); };
export const MAX_LEN = 280;
const HIDE_AFTER_REPORTS = 3;

export function list(db, house, limit = 60, boardId = 0) {
  if (!house) return [];
  return db.prepare(`SELECT m.id, m.player_id AS pid, p.name, m.text, m.at FROM chat m JOIN players p ON p.id = m.player_id
                     WHERE m.house = ? AND COALESCE(m.board_id, 0) = ? AND m.hidden = 0 ORDER BY m.id DESC LIMIT ?`).all(house, boardId, limit).reverse();
}

export function post(db, playerId, text, now = Date.now()) {
  const p = db.prepare('SELECT id, name, house, chat_banned, board_id FROM players WHERE id = ?').get(playerId);
  if (!p.house) fail('Join a House first.');
  if (p.chat_banned) fail('Your House chat has been switched off.');
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) fail('Write something first.');
  if (clean.length > MAX_LEN) fail(`Keep it under ${MAX_LEN} characters.`);
  const last = db.prepare('SELECT at FROM chat WHERE player_id = ? ORDER BY id DESC LIMIT 1').get(playerId);
  if (last && now - last.at < 3000) fail('Slow down a little.');
  const hour = db.prepare('SELECT COUNT(*) AS n FROM chat WHERE player_id = ? AND at > ?').get(playerId, now - 3600000).n;
  if (hour >= 40) fail('That\'s a lot of talking for one hour. Try again later.');
  const r = db.prepare('INSERT INTO chat (house, player_id, text, at, board_id) VALUES (?, ?, ?, ?, ?)').run(p.house, playerId, clean, now, p.board_id || null);
  return { id: Number(r.lastInsertRowid), pid: playerId, name: p.name, text: clean, at: now, house: p.house, board_id: p.board_id || 0 };
}

export function report(db, playerId, messageId, now = Date.now()) {
  const m = db.prepare('SELECT id, house, player_id FROM chat WHERE id = ?').get(Number(messageId));
  const p = db.prepare('SELECT house FROM players WHERE id = ?').get(playerId);
  if (!m || m.house !== p.house) fail('No such message.');
  if (m.player_id === playerId) fail('That\'s your own message.');
  db.prepare('INSERT OR IGNORE INTO chat_reports (message_id, player_id, at) VALUES (?, ?, ?)').run(m.id, playerId, now);
  const n = db.prepare('SELECT COUNT(*) AS n FROM chat_reports WHERE message_id = ?').get(m.id).n;
  if (n >= HIDE_AFTER_REPORTS) db.prepare('UPDATE chat SET hidden = 1 WHERE id = ?').run(m.id);
  return { reported: true, hidden: n >= HIDE_AFTER_REPORTS };
}
