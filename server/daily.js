// Today's myth for a player, answering it, and the fragments (lore) a player has collected.
import { gameDay, settle, GameError, calOf } from './game.js';
import * as myths from './myths.js';
import { FIRST_FRAGMENT } from './tutorial.js';
import { SECRETS } from './priesthood.js';
import { EXPEDITIONS } from './expeditions.js';

function row(db, playerId, day) {
  return db.prepare('SELECT * FROM myth_days WHERE player_id = ? AND day = ?').get(playerId, day);
}

// The marks a player can read: the ones every apprentice knows, and every one learned from a tablet since.
export function knownGlyphs(db, playerId) {
  return new Set([...myths.STARTING_GLYPHS, ...db.prepare('SELECT glyph FROM glyphs_known WHERE player_id = ?').all(playerId).map((r) => r.glyph)]);
}

// Swapping the common goods preserves the total number of supplies. Ore stays rare.
export function offerings(tries) {
  const base=myths.rewardFor(tries,true);
  const shift=Math.floor(base.food/2);
  return {balanced:base, masonry:{...base,food:base.food-shift,stone:base.stone+shift},
    harvest:{...base,stone:base.stone-Math.floor(base.stone/2),food:base.food+Math.floor(base.stone/2)}};
}

export function todayView(db, playerId, now = Date.now()) {
  const day = gameDay(now);
  const p = db.prepare('SELECT * FROM players WHERE id = ?').get(playerId);
  const m = myths.mythFor(calOf(db, p).seasonDay(day) + (p && p.board_id ? p.board_id * 7 : 0));
  const r = row(db, playerId, day) || { tries: 0, done: 0, solved: 0 };
  return {
    myth: myths.publicMyth(m, knownGlyphs(db, playerId)), glyphsKnown: knownGlyphs(db, playerId).size, glyphsAll: Object.keys(myths.GLYPHS).length,
    tries: r.tries, triesLeft: myths.MAX_TRIES - r.tries, done: !!r.done, solved: !!r.solved,
    answer: r.done ? myths.answerText(m) : null,
    fragment: r.solved ? m.fragment : null,
    offerings: r.done ? null : offerings(r.tries),
    reward: r.done ? null : myths.rewardFor(r.tries, true),
  };
}

export function answer(db, playerId, given, now = Date.now(), choice = 'balanced', expected = null) {
  const p = settle(db, playerId, now);
  if (!p.house) throw new GameError('Join a House first.');
  const day = gameDay(now);
  const m = myths.mythFor(calOf(db, p).seasonDay(day) + (p.board_id ? p.board_id * 7 : 0));
  const r = row(db, playerId, day) || { tries: 0, done: 0 };
  if (expected && expected !== m.id) throw new GameError('A new day has begun. Reopen the myth for the new reading.');
  if (!['balanced','masonry','harvest'].includes(choice)) throw new GameError('Choose one of the three offerings.');
  if (r.done) throw new GameError('You have finished today\'s myth. A new one comes at 6 AM Mountain time.');
  const right = myths.check(m, given);
  const tries = r.tries + (right ? 0 : 1);
  const done = right || tries >= myths.MAX_TRIES;
  db.prepare(`INSERT INTO myth_days (player_id, day, myth_id, tries, done, solved) VALUES (?, ?, ?, ?, ?, ?)
              ON CONFLICT(player_id, day) DO UPDATE SET tries = excluded.tries, done = excluded.done, solved = excluded.solved`)
    .run(playerId, day, m.id, tries, done ? 1 : 0, right ? 1 : 0);
  let paid = null;
  // Finishing a tablet, read or not, teaches its marks: the Keeper shows what they meant.
  if (done && m.kind === 'glyphs') for (const g of m.glyphs) db.prepare('INSERT OR IGNORE INTO glyphs_known (player_id, glyph) VALUES (?, ?)').run(playerId, g);
  if (done) {
    paid = right ? offerings(r.tries)[choice] : myths.rewardFor(r.tries, false);
    for (const [res, n] of Object.entries(paid)) {
      db.prepare(`UPDATE players SET ${res} = ${res} + ? WHERE id = ?`).run(n, playerId);
    }
    const what = Object.entries(paid).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${k === 'ore' ? 'orichalcum' : k}`).join(', ');
    if (right) addLore(db, playerId, `myth:${m.id}`, now);
    db.prepare('INSERT INTO events (player_id, at, text) VALUES (?, ?, ?)').run(playerId, now,
      right ? `You read today's myth, "${m.title}". The Keeper paid you ${what}.` : `Today's myth, "${m.title}", beat you. The Keeper told you the answer and gave you ${what} anyway.`);
  }
  return { right, paid, marksRight: right ? null : myths.marksRight(m, given), ...todayView(db, playerId, now) };
}

export function addLore(db, playerId, key, now = Date.now()) {
  db.prepare('INSERT OR IGNORE INTO lore (player_id, key, at) VALUES (?, ?, ?)').run(playerId, key, now);
}

function loreText(key) {
  if (key === 'first') return { title: 'The cracked tablet', text: FIRST_FRAGMENT.replace(/^The first fragment: /, '') };
  if (key.startsWith('myth:')) {
    const m = myths.MYTHS.find((x) => x.id === key.slice(5));
    return m && { title: m.title, text: m.fragment };
  }
  if (key.startsWith('exp:')) {
    const e = EXPEDITIONS[key.slice(4)];
    return e && { title: e.fragment.title, text: e.fragment.text };
  }
  if (key.startsWith('secret:')) {
    const s = SECRETS[Number(key.slice(7))];
    return s && { title: s.title, text: s.text, sealed: true };
  }
  return null;
}

// Everything a player has learned, oldest first.
export function loreOf(db, playerId) {
  return db.prepare('SELECT key FROM lore WHERE player_id = ? ORDER BY at, rowid').all(playerId)
    .map((r) => loreText(r.key)).filter(Boolean);
}
