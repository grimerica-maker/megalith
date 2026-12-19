// Daily reminder emails: opt-in, at most one a day, sent a little after the 6 AM reset to players who
// haven't been in yet that day. Each email says what's waiting and has a one-tap unsubscribe link.
// Sends through Resend when RESEND_API_KEY is set; otherwise it only logs, so nothing goes out by accident.
import { randomBytes } from 'node:crypto';
import { gameDay, playerView, island } from './game.js';
import * as daily from './daily.js';

export function setReminders(db, playerId, on) {
  const p = db.prepare('SELECT remind_token FROM players WHERE id = ?').get(playerId);
  const token = p.remind_token || randomBytes(18).toString('base64url');
  db.prepare('UPDATE players SET reminders = ?, remind_token = ? WHERE id = ?').run(on ? 1 : 0, token, playerId);
  return { reminders: !!on };
}

export function unsubscribe(db, token) {
  if (!token || String(token).length < 10) return false;
  const r = db.prepare('UPDATE players SET reminders = 0 WHERE remind_token = ?').run(String(token));
  return r.changes > 0;
}

// What today's note says for one player. Built from their own state only.
export function compose(db, playerId, baseUrl, now = Date.now()) {
  const p = db.prepare('SELECT * FROM players WHERE id = ?').get(playerId);
  const v = playerView(db, playerId, now);
  const lines = [];
  const myth = daily.todayView(db, playerId, now);
  if (myth && !myth.done) lines.push(`Today's myth is waiting: "${myth.myth.title}".`);
  const d = v.dragon;
  if (d && d.next) {
    const when = d.next.inDays === 1 ? 'tomorrow at dawn' : `in ${d.next.inDays} days`;
    if (d.next.kind === 'surge') {
      const need = Math.max(1, d.next.strength.height - (v.waveCut || 0));
      lines.push(v.seaWall.height >= need
        ? `${d.next.label} ${when}: a wave ${need} high. Your sea wall stands ${v.seaWall.height} high.`
        : `${d.next.label} ${when}: a wave ${need} high, and your sea wall stands ${v.seaWall.height}.`);
    } else lines.push(`${d.next.label} ${when}: ${d.next.words}. Test your defences before it comes.`);
  } else if (d) {
    lines.push(`The Great Flood comes ${d.floodIn === 1 ? 'at dawn tomorrow' : `in ${d.floodIn} days`}.`);
  }
  if (v.idle > 0) lines.push(`${v.idle} of your villagers ${v.idle === 1 ? 'is' : 'are'} standing idle.`);
  const raids = db.prepare('SELECT COUNT(*) AS n FROM raids WHERE defender_id = ? AND created_at > ?').get(playerId, now - 86400000).n;
  if (raids) lines.push(`You were raided ${raids === 1 ? 'once' : `${raids} times`} since yesterday.`);
  lines.push(`You have ${v.movesLeft} moves available. Each dawn brings up to 3 fresh moves, with room for ${v.movesMax} in total.`);
  const subject = myth && !myth.done ? `Megalith: today's myth, "${myth.myth.title}"` : 'Megalith: your moves are back';
  const text = `${p.name || 'Apprentice'},\n\n${lines.map((l) => `- ${l}`).join('\n')}\n\nPlay: ${baseUrl}\n\n` +
    `Stop these emails: ${baseUrl}/unsubscribe?t=${p.remind_token}`;
  return { to: p.email, subject, text };
}

async function send(mail) {
  const key = process.env.RESEND_API_KEY;
  if (!key) { console.log(`[reminder for ${mail.to}] ${mail.subject}`); return false; }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.MAIL_FROM || 'Megalith <play@megalith.game>', to: [mail.to], subject: mail.subject, text: mail.text }),
  });
  return res.ok;
}

// Who is due: opted in, not reminded today, and not in the game since today's reset.
export function due(db, now = Date.now()) {
  const today = gameDay(now);
  return db.prepare(`SELECT id, last_seen, reminded_day FROM players WHERE reminders = 1 AND npc = 0 AND bot = 0 AND board_id IS NULL AND house IS NOT NULL`).all()
    .filter((p) => p.reminded_day !== today && gameDay(p.last_seen || 0) !== today);
}

// Run every few minutes. Waits until 15 minutes after the reset, then works through who is due.
export async function run(db, baseUrl, now = Date.now()) {
  if (gameDay(now - 15 * 60000) !== gameDay(now)) return 0; // too soon after the reset
  let sent = 0;
  for (const p of due(db, now).slice(0, 200)) {
    db.prepare('UPDATE players SET reminded_day = ? WHERE id = ?').run(gameDay(now), p.id);
    try { if (await send(compose(db, p.id, baseUrl, now))) sent++; } catch (e) { console.error('reminder failed', e.message); }
  }
  return sent;
}
