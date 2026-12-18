// Email sign-in links, no passwords.
import { randomBytes } from 'node:crypto';

const LINK_MINUTES = 20;
const SESSION_DAYS = 60;

export function newToken() {
  return randomBytes(24).toString('base64url');
}

export function validEmail(email) {
  return typeof email === 'string' && email.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function createLoginLink(db, email, baseUrl, now = Date.now()) {
  const token = newToken();
  db.prepare('DELETE FROM login_tokens WHERE expires_at < ?').run(now);
  db.prepare('INSERT INTO login_tokens (token, email, expires_at) VALUES (?, ?, ?)')
    .run(token, email.toLowerCase(), now + LINK_MINUTES * 60 * 1000);
  return `${baseUrl}/auth?token=${token}`;
}

// Turns a clicked link into a session. Each link works once.
export function redeemLoginToken(db, token, now = Date.now(), current = null) {
  const row = db.prepare('SELECT * FROM login_tokens WHERE token = ?').get(String(token || ''));
  if (!row || row.expires_at < now) return null;
  const claim = db.prepare('SELECT pid FROM guest_claims WHERE token = ?').get(row.token);
  if (claim) {
    if (current !== claim.pid) return { wrongBrowser: true };
    const updated = db.prepare("UPDATE players SET email=? WHERE id=? AND email GLOB 'guest:*' AND NOT EXISTS (SELECT 1 FROM players WHERE email=?)").run(row.email, current, row.email);
    if (!updated.changes) return null;
    db.prepare('DELETE FROM sessions WHERE player_id=?').run(current);
  }
  db.prepare('DELETE FROM login_tokens WHERE token = ?').run(row.token);
  let player = db.prepare('SELECT id, npc, bot FROM players WHERE email = ?').get(row.email);
  if (player && (player.npc || player.bot)) return null; // the Priesthood's strongholds and computer-run players can't be signed into
  if (!player) {
    const r = db.prepare('INSERT INTO players (email, settled_at, created_at) VALUES (?, ?, ?)').run(row.email, now, now);
    player = { id: Number(r.lastInsertRowid) };
  }
  const session = newToken();
  db.prepare('INSERT INTO sessions (token, player_id, expires_at) VALUES (?, ?, ?)')
    .run(session, player.id, now + SESSION_DAYS * 86400 * 1000);
  return { session, playerId: player.id, maxAge: SESSION_DAYS * 86400 };
}

export function playerFromSession(db, token, now = Date.now()) {
  if (!token) return null;
  const row = db.prepare('SELECT player_id, expires_at FROM sessions WHERE token = ?').get(token);
  if (!row || row.expires_at < now) return null;
  return row.player_id;
}

// Sends the sign-in email through Resend if a key is set; otherwise prints the link
// to the server log, which is fine for local testing.
export async function sendLoginEmail(email, link) {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.log(`[login link for ${email}] ${link}`);
    return { sent: false };
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: process.env.MAIL_FROM || 'Megalith <play@megalith.game>',
      to: [email],
      subject: 'Your Megalith sign-in link',
      text: `Tap to enter Megalith: Before the Flood.\n\n${link}\n\nThis link works once and expires in ${LINK_MINUTES} minutes.`,
    }),
  });
  if (!res.ok) throw new Error(`Email failed: ${res.status}`);
  return { sent: true };
}
