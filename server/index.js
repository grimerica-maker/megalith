// Megalith server: serves the game page, a small JSON API and a live update channel.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { createPresence, actEvent } from './presence.js';
import { openDb } from './db.js';
import * as game from './game.js';
import * as auth from './auth.js';
import * as tut from './tutorial.js';
import * as raid from './raid.js';
import * as daily from './daily.js';
import * as priesthood from './priesthood.js';
import * as expeditions from './expeditions.js';
import * as chat from './chat.js';
import * as admin from './admin.js';
import * as reminders from './reminders.js';
import * as works from './works.js';
import { backupNow } from './backup.js';

const PORT = Number(process.env.PORT || 3000);
const DEV = process.env.DEV === '1';
const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}`;
const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url));
const db = openDb();
priesthood.ensureStrongholds(db);
priesthood.restoreAll(db);

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json',
};

function send(res, status, body, headers = {}) {
  const json = typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers });
  res.end(json);
}

function cookies(req) {
  return Object.fromEntries((req.headers.cookie || '').split(';').map((c) => {
    const i = c.indexOf('=');
    return i < 0 ? [c.trim(), ''] : [c.slice(0, i).trim(), decodeURIComponent(c.slice(i + 1).trim())];
  }));
}

async function body(req) {
  let data = '';
  for await (const chunk of req) {
    data += chunk;
    if (data.length > 10_000) throw new game.GameError('Request too large.');
  }
  try { return data ? JSON.parse(data) : {}; } catch { throw new game.GameError('Bad request.'); }
}

// Errors from players' browsers, written to the server log so problems on real phones show up.
// A few per address per hour at most; only the message and where it happened, nothing about the player.
const errorReports = new Map();
async function clientError(req, res) {
  const ip = req.headers['x-forwarded-for']?.split(',')[0].trim() || req.socket.remoteAddress;
  const now = Date.now(), recent = (errorReports.get(ip) || []).filter((t) => now - t < 3600000);
  if (recent.length < 20) {
    recent.push(now); errorReports.set(ip, recent);
    try {
      const b = await body(req);
      const clip = (v, n) => String(v ?? '').replace(/[\r\n]+/g, ' ').slice(0, n);
      console.error(`[client] ${clip(b.msg, 300)} at ${clip(b.src, 120)}:${Number(b.line) || 0} (${clip(b.ua, 120)})`);
    } catch {}
  }
  res.writeHead(204); res.end();
}

// A little protection against someone spamming the sign-in form.
const loginAttempts = new Map();
function allowLogin(ip) {
  const now = Date.now();
  const recent = (loginAttempts.get(ip) || []).filter((t) => now - t < 15 * 60 * 1000);
  recent.push(now);
  loginAttempts.set(ip, recent);
  return recent.length <= 5;
}

// Tell every open game page that the shared map changed.
let wss;
function broadcastWorld() {
  if (!wss) return;
  const msg = JSON.stringify({ type: 'world' });
  for (const client of wss.clients) if (client.readyState === 1) client.send(msg);
}

// Who's on the island right now. Each open page reports the tile it is looking at; everyone gets the list.
const presence = createPresence();
let presenceDirty = false;
function sendAll(obj) {
  if (!wss) return;
  const msg = JSON.stringify(obj);
  for (const client of wss.clients) if (client.readyState === 1) client.send(msg);
}
setInterval(() => {
  if (!presenceDirty || !wss) return;
  presenceDirty = false;
  sendAll({ type: 'presence', list: presence.list() });
}, 2000);
setInterval(() => { presenceDirty = true; }, 30_000); // stale players drop off even when nobody moves

// Send a chat message to every open page of that House.
function broadcastChat(msg) {
  if (!wss) return;
  const data = JSON.stringify({ type: 'chat', message: { id: msg.id, pid: msg.pid, name: msg.name, text: msg.text, at: msg.at } });
  for (const client of wss.clients) {
    if (client.readyState !== 1 || !client.pid) continue;
    const h = db.prepare('SELECT house FROM players WHERE id = ?').get(client.pid)?.house;
    if (h === msg.house) client.send(data);
  }
}

// The player's view plus the prologue and first-week goals.
function fullView(pid) {
  // The report covers everything since the player last looked, so read that before marking this visit.
  const prev = db.prepare('SELECT last_seen FROM players WHERE id = ?').get(pid)?.last_seen || 0;
  const now = Date.now();
  db.prepare('UPDATE players SET last_seen = ? WHERE id = ?').run(now, pid);
  game.touchStreak(db, pid, now);
  const view = game.playerView(db, pid, now, { since: prev });
  // Away for an hour or more: roughly what the crews brought in meanwhile.
  const hours = prev ? (now - prev) / 3600000 : 0;
  view.away = hours >= 1 ? {
    hours: Math.round(hours),
    gathered: Object.fromEntries(Object.entries(game.incomeOf(db, pid)).map(([k, v]) => [k, Math.floor(v * Math.min(hours, 72))]).filter(([, n]) => n > 0)),
  } : null;
  const p = db.prepare('SELECT * FROM players WHERE id = ?').get(pid);
  const step = p.tutorial_step;
  view.tutorial = step >= tut.DONE ? null : {
    step: tut.STEPS[step].id,
    index: step,
    total: tut.DONE,
    target: tut.STEPS[step].id === 'gather' ? tut.tutorialQuarry(p) : null,
    tablet: tut.STEPS[step].id === 'decode'
      ? { glyphs: tut.FIRST_TABLET.glyphs, lexicon: tut.FIRST_TABLET.lexicon } : null,
  };
  view.goals = p.house ? tut.goalsView(db, p) : [];
  view.myth = p.house ? daily.todayView(db, pid) : null;
  view.lore = daily.loreOf(db, pid);
  view.expeditions = expeditions.statusFor(db, pid);
  view.flood = game.floodView(db, pid);
  view.admin = admin.isAdmin(db, pid);
  view.reminders = !!db.prepare('SELECT reminders FROM players WHERE id = ?').get(pid).reminders;
  view.emailReady = !!process.env.RESEND_API_KEY;
  const today = game.gameDay(Date.now());
  view.raidedToday = db.prepare('SELECT defender_id, created_at FROM raids WHERE attacker_id = ? ORDER BY id DESC LIMIT 20').all(pid)
    .filter((r) => game.gameDay(r.created_at) === today).map((r) => r.defender_id);
  view.liveRaid = db.prepare(`SELECT id FROM raids WHERE attacker_id = ? AND status = 'live'`).get(pid)?.id || null;
  return view;
}

const rehearsedAt = new Map();

const actions = {
  'POST /api/join': (pid, b) => { game.joinHouse(db, pid, b.name, b.house); return game.starterCrews(db, pid); },
  'POST /api/gather': (pid, b) => game.gather(db, pid, b.x, b.y, b.villagers),
  'POST /api/flood/seen': (pid) => game.floodSeen(db, pid),
  'POST /api/reminders': (pid, b) => reminders.setReminders(db, pid, !!b.on),
  'POST /api/gather/resource': (pid, b) => game.gatherResource(db, pid, b.res, b.villagers),
  'POST /api/fortify': (pid) => game.fortify(db, pid),
  'POST /api/recruit': (pid) => game.recruit(db, pid),
  'POST /api/haul': (pid) => game.haul(db, pid),
  'POST /api/haul/party': (pid) => game.haul(db, pid, Date.now(), { party: true }),
  'POST /api/block': (pid, b) => game.placeBlock(db, pid, b.bx, b.by, b.kind),
  'POST /api/tutorial': (pid, b) => (b.skip ? tut.skip(db, pid) : tut.advance(db, pid, b.answer)),
  'POST /api/goal': (pid, b) => tut.claimGoal(db, pid, b.id),
};
const changesWorld = new Set(['POST /api/join', 'POST /api/gather', 'POST /api/gather/resource', 'POST /api/haul', 'POST /api/haul/party']);

async function handleApi(req, res, url) {
  const key = `${req.method} ${url.pathname}`;
  const ip = req.headers['x-forwarded-for']?.split(',')[0].trim() || req.socket.remoteAddress;

  if (key === 'POST /api/login') {
    const { email } = await body(req);
    if (!auth.validEmail(email)) return send(res, 400, { error: 'That email doesn\'t look right.' });
    if (!allowLogin(ip)) return send(res, 429, { error: 'Too many tries. Wait a few minutes.' });
    const link = auth.createLoginLink(db, email, BASE_URL);
    await auth.sendLoginEmail(email, link);
    return send(res, 200, DEV ? { ok: true, devLink: link } : { ok: true });
  }

  if (key === 'GET /api/world') { priesthood.restoreAll(db); return send(res, 200, game.worldView(db)); }

  const pid = auth.playerFromSession(db, cookies(req).session);
  if (!pid) return send(res, 401, { error: 'Sign in first.' });

  if (key === 'GET /api/me') return send(res, 200, fullView(pid));
  if (key === 'GET /api/flood/preview') return send(res, 200, game.floodPreview(db, pid) || {});
  if (key === 'GET /api/house') {
    const house = db.prepare('SELECT house FROM players WHERE id = ?').get(pid)?.house;
    const online = new Set(presence.list().map((x) => x.pid));
    return send(res, 200, { members: game.houseRoster(db, house).map((m) => ({ ...m, online: online.has(m.id) })) });
  }
  if (url.pathname.startsWith('/api/admin/')) {
    if (!admin.isAdmin(db, pid)) return send(res, 403, { error: 'Admins only.' });
    if (key === 'GET /api/admin/stats') return send(res, 200, admin.stats(db));
    const b = await body(req);
    if (key === 'POST /api/admin/chat-hide') return send(res, 200, admin.hideMessage(db, b.id, b.hidden !== false));
    if (key === 'POST /api/admin/chat-ban') return send(res, 200, admin.banChat(db, b.pid, b.banned !== false));
    return send(res, 404, { error: 'Not found.' });
  }
  if (key === 'POST /api/seen') {
    db.prepare('UPDATE players SET last_seen = ? WHERE id = ?').run(Date.now(), pid);
    return send(res, 200, { ok: true });
  }
  if (key === 'POST /api/logout') {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(cookies(req).session);
    return send(res, 200, { ok: true }, { 'Set-Cookie': 'session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax' });
  }

  // Raids answer with the raid, not the player.
  if (key === 'POST /api/raid/check') {
    const b = await body(req);
    const me = game.settle(db, pid);
    const target = db.prepare('SELECT * FROM players WHERE id = ?').get(Number(b.target));
    const practice = admin.isAdmin(db, pid) && !!(target && target.npc);
    const reason = raid.raidCheck(db, me, target, Date.now(), { practice });
    return send(res, 200, { ok: !reason, reason, practice });
  }
  if (key === 'POST /api/raid/start') return send(res, 200, raid.start(db, pid, (await body(req)).target, Date.now(), { practice: admin.isAdmin(db, pid) }));
  if (key === 'POST /api/raid/shoot') {
    const b = await body(req);
    return send(res, 200, raid.shoot(db, b.id, pid, b.angle, b.power));
  }
  if (key === 'POST /api/raid/finish') {
    const b = await body(req);
    raid.finish(db, b.id, pid);
    return send(res, 200, raid.view(db, b.id, pid));
  }
  // Disasters: rehearse the next one against your settlement (changes nothing), or watch one that struck you.
  if (key === 'POST /api/rehearse') {
    const b = await body(req);
    const last = rehearsedAt.get(pid) || 0;
    if (Date.now() - last < 1500) return send(res, 429, { error: 'One moment: the last rehearsal is still settling.' });
    rehearsedAt.set(pid, Date.now());
    return send(res, 200, game.rehearse(db, pid, Date.now(), { flood: !!b.flood }));
  }
  if (req.method === 'GET' && url.pathname.startsWith('/api/strike/')) {
    return send(res, 200, game.strikeReplay(db, pid, Number(url.pathname.split('/').pop())));
  }
  if (req.method === 'GET' && url.pathname.startsWith('/api/raid/')) {
    const id = Number(url.pathname.split('/').pop());
    return send(res, 200, raid.view(db, id, pid, url.searchParams.get('replay') === '1'));
  }
  if (key === 'GET /api/chat') {
    const p = db.prepare('SELECT house FROM players WHERE id = ?').get(pid);
    return send(res, 200, { messages: chat.list(db, p.house), me: pid });
  }
  if (key === 'POST /api/chat') {
    const m = chat.post(db, pid, (await body(req)).text);
    broadcastChat(m);
    return send(res, 200, { message: m });
  }
  if (key === 'POST /api/chat/report') return send(res, 200, chat.report(db, pid, (await body(req)).id));
  // Expeditions answer with the room, not the player.
  if (key === 'POST /api/expedition/open') return send(res, 200, expeditions.open(db, pid, (await body(req)).id));
  if (key === 'POST /api/expedition/hint') return send(res, 200, expeditions.hint(db, pid, (await body(req)).id));
  if (key === 'POST /api/expedition/act') {
    const b = await body(req);
    return send(res, 200, expeditions.act(db, pid, b.id, b.prop, b.item || null));
  }
  if (key === 'POST /api/myth') {
    const r = daily.answer(db, pid, (await body(req)).answer);
    return send(res, 200, { ...fullView(pid), mythResult: { right: r.right, paid: r.paid } });
  }
  if (key === 'POST /api/peaceful') {
    raid.setPeaceful(db, pid, !!(await body(req)).on);
    return send(res, 200, fullView(pid));
  }

  const action = actions[key];
  if (!action) return send(res, 404, { error: 'Not found.' });
  const b = await body(req);
  action(pid, b);
  if (changesWorld.has(key)) broadcastWorld();
  try { // show the deed on everyone's map
    const p = game.getPlayer(db, pid);
    const ev = actEvent(key, p, b, p && p.house && key.includes('/haul') ? works.view(db, p.house) : null);
    if (ev) sendAll(ev);
  } catch (e) { console.error(e); }
  return send(res, 200, fullView(pid));
}

async function serveStatic(res, pathname, range) {
  const file = normalize(join(PUBLIC, pathname === '/' ? 'index.html' : pathname === '/admin' ? 'admin.html' : pathname));
  if (!file.startsWith(PUBLIC)) return send(res, 403, { error: 'Forbidden' });
  try {
    const data = await readFile(file);
    const type = TYPES[extname(file)] || 'application/octet-stream';
    // Music streams in pieces: Safari won't play audio from a server that can't send part of a file.
    const m = range && /^bytes=(\d*)-(\d*)$/.exec(range);
    if (m && (m[1] || m[2])) {
      let start = m[1] ? Number(m[1]) : Math.max(0, data.length - Number(m[2]));
      let end = m[1] && m[2] ? Math.min(Number(m[2]), data.length - 1) : data.length - 1;
      if (start >= data.length || start > end) { res.writeHead(416, { 'Content-Range': `bytes */${data.length}` }); return res.end(); }
      res.writeHead(206, { 'Content-Type': type, 'Content-Range': `bytes ${start}-${end}/${data.length}`, 'Accept-Ranges': 'bytes',
        'Content-Length': end - start + 1, 'Cache-Control': 'public, max-age=86400' });
      return res.end(data.subarray(start, end + 1));
    }
    const media = type.startsWith('audio/');
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': media ? 'public, max-age=86400' : 'no-cache', ...(media ? { 'Accept-Ranges': 'bytes' } : {}) });
    res.end(data);
  } catch {
    send(res, 404, { error: 'Not found.' });
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, BASE_URL);
  // Basic hardening for every response: no type sniffing, no framing by other sites, no leaking URLs elsewhere.
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'same-origin');
  try {
    if (url.pathname === '/auth') {
      const result = auth.redeemLoginToken(db, url.searchParams.get('token'));
      if (!result) {
        res.writeHead(302, { Location: '/?link=expired' });
        return res.end();
      }
      const secure = BASE_URL.startsWith('https') ? '; Secure' : '';
      res.writeHead(302, {
        Location: '/',
        'Set-Cookie': `session=${result.session}; Path=/; Max-Age=${result.maxAge}; HttpOnly; SameSite=Lax${secure}`,
      });
      return res.end();
    }
    if (url.pathname === '/api/client-error' && req.method === 'POST') return await clientError(req, res);
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    if (url.pathname === '/health') return send(res, 200, { ok: true });
    if (url.pathname === '/unsubscribe') {
      const ok = reminders.unsubscribe(db, url.searchParams.get('t'));
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(`<!DOCTYPE html><meta name="viewport" content="width=device-width"><body style="background:#17110c;color:#f3e6cf;font:18px Georgia;padding:30px">` +
        (ok ? 'Done. No more daily emails from Megalith. You can switch them back on in the game, in the Codex.' : 'That link didn\'t match anyone. You may already be unsubscribed.') + '</body>');
    }
    return await serveStatic(res, url.pathname, req.headers.range);
  } catch (err) {
    if (err instanceof game.GameError) return send(res, 400, { error: err.message });
    console.error(err);
    return send(res, 500, { error: 'Something went wrong on our side.' });
  }
});

wss = new WebSocketServer({ server, path: '/ws' });
wss.on('connection', (ws, req) => {
  ws.pid = auth.playerFromSession(db, cookies(req).session) || null;
  if (ws.pid) ws.send(JSON.stringify({ type: 'presence', list: presence.list() }));
  ws.on('message', (raw) => {
    if (!ws.pid || raw.length > 200) return;
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m && m.type === 'look') {
      const now = Date.now();
      if (now - (ws.lastLook || 0) < 800) return; // at most a little over once a second
      ws.lastLook = now;
      const p = db.prepare('SELECT name, house FROM players WHERE id = ?').get(ws.pid);
      if (presence.look(ws.pid, p, m.x, m.y, now)) presenceDirty = true;
    }
  });
  ws.on('close', () => {
    // Only drop them if this was their last open page.
    if (ws.pid && ![...wss.clients].some((c) => c !== ws && c.pid === ws.pid && c.readyState === 1)) { presence.drop(ws.pid); presenceDirty = true; }
  });
});

// A backup of the database a minute after starting and then every day; the last seven are kept.
const DB_PATH = process.env.DB_FILE || 'megalith.db';
const runBackup = () => { try { const f = backupNow(db, DB_PATH); if (f) console.log(`Backup: ${f}`); } catch (e) { console.error('Backup failed:', e.message); } };
setTimeout(runBackup, 60_000);
setInterval(runBackup, 6 * 3600_000); // checked every 6 hours; one file per day

// Daily reminders: check every 5 minutes; they go out a little after the 6 AM reset.
setInterval(() => { reminders.run(db, BASE_URL).catch((e) => console.error(e)); }, 5 * 60000);

server.listen(PORT, () => {
  console.log(`Megalith listening on ${BASE_URL}${DEV ? ' (dev mode: sign-in links are shown on screen)' : ''}`);
});
