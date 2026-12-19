import {fairQueue} from './queue.js';
const schedule=fairQueue();
// Megalith server: serves the game page, a small JSON API and a live update channel.
import * as civ from './civilization.js';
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
import * as boards from './boards.js';
import { backupNow } from './backup.js';

const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const PORT = Number(process.env.PORT || 3000);
const DEV = process.env.DEV === '1' && process.env.MEGALITH_PRODUCTION !== '1';
const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}`;
const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url));
const db = openDb();
priesthood.ensureStrongholds(db);
priesthood.restoreAll(db);

const TYPES = {
  '.webp': 'image/webp', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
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

// Which board an open page's player is on (0: the island everyone shared).
const boardOfPid = (pid) => (pid ? db.prepare('SELECT board_id FROM players WHERE id = ?').get(pid)?.board_id || 0 : 0);
// Tell every open game page on that board that the shared map changed.
let wss;
function broadcastWorld(boardId = 0) {
  if (!wss) return;
  const msg = JSON.stringify({ type: 'world' });
  for (const client of wss.clients) if (client.readyState === 1 && boardOfPid(client.pid) === boardId) client.send(msg);
}

// Who's on the island right now. Each open page reports the tile it is looking at; everyone gets the list.
const presence = createPresence();
let presenceDirty = false;
function sendBoard(boardId, obj) {
  if (!wss) return;
  const msg = JSON.stringify(obj);
  for (const client of wss.clients) if (client.readyState === 1 && boardOfPid(client.pid) === boardId) client.send(msg);
}
// Who is on, on one board only.
const presenceFor = (boardId) => presence.list().filter((x) => boardOfPid(x.pid) === boardId);
setInterval(() => {
  if (!presenceDirty || !wss) return;
  presenceDirty = false;
  const byBoard = new Map();
  for (const client of wss.clients) {
    if (client.readyState !== 1 || !client.pid) continue;
    const b = boardOfPid(client.pid);
    if (!byBoard.has(b)) byBoard.set(b, JSON.stringify({ type: 'presence', list: presenceFor(b) }));
    client.send(byBoard.get(b));
  }
}, 2000);
// Keep every board moving: games start when they have waited long enough, computer-run players take their days,
// and games end at the Flood. When a board's day turns, its pages are told to look again.
const lastDay = new Map();
let ticking=false;
setInterval(async () => {
  if(ticking)return;
  ticking=true;
  try {
    for(const {id} of db.prepare("SELECT id FROM boards WHERE status IN ('open','live')").all()) await schedule(()=>boards.tick(db,boards.get(db,id)));
    for (const b of db.prepare(`SELECT * FROM boards WHERE status IN ('live', 'done') AND (ended_at IS NULL OR ended_at > ?)`).all(Date.now() - 60000)) {
      const day = b.status === 'done' ? 'done' : game.gameDay(boards.virtualNow(b));
      if (lastDay.get(b.id) !== day) { lastDay.set(b.id, day); sendBoard(b.id, { type: 'dawn', board: b.id, day }); }
    }
  } catch (e) { console.error(e); }
  finally{ticking=false;}
}, 3000);
setInterval(() => { presenceDirty = true; }, 30_000); // stale players drop off even when nobody moves

// Send a chat message to every open page of that House.
function broadcastChat(msg) {
  if (!wss) return;
  const data = JSON.stringify({ type: 'chat', message: { id: msg.id, pid: msg.pid, name: msg.name, text: msg.text, at: msg.at } });
  for (const client of wss.clients) {
    if (client.readyState !== 1 || !client.pid) continue;
    const p = db.prepare('SELECT house, board_id FROM players WHERE id = ?').get(client.pid);
    if (p && p.house === msg.house && (p.board_id || 0) === (msg.board_id || 0)) client.send(data);
  }
}

// The player's view plus the prologue and first-week goals.
function fullView(pid, now = boards.nowFor(db, game.getPlayer(db, pid))) {
  // The report covers everything since the player last looked, so read that before marking this visit.
  const prev = db.prepare('SELECT last_seen FROM players WHERE id = ?').get(pid)?.last_seen || 0;
  db.prepare('UPDATE players SET last_seen = ? WHERE id = ?').run(now, pid);
  game.touchStreak(db, pid, now);
  const view = game.playerView(db, pid, now, { since: prev });
  // Away for an hour or more: roughly what the crews brought in meanwhile.
  const hours = prev && !game.getPlayer(db, pid).board_id ? (now - prev) / 3600000 : 0; // on a board, the day's toast says it
  view.away = hours >= 1 ? {
    hours: Math.round(hours),
    gathered: Object.fromEntries(Object.entries(game.incomeOf(db, pid)).map(([k, v]) => [k, Math.floor(v * Math.min(hours, 72))]).filter(([, n]) => n > 0)),
  } : null;
  const p = db.prepare('SELECT * FROM players WHERE id = ?').get(pid);
  const step = tut.progress(db, p, view);
  const at = tut.lessonsOf(step);
  view.tutorial = !at ? null : {
    step: at.list[at.i].id, guided: !!at.guided,
    index: at.i,
    total: at.list.length,
    target: at.list[at.i].id === 'gather' ? tut.tutorialQuarry(p) : null,
    tablet: at.list[at.i].id === 'decode'
      ? { glyphs: tut.FIRST_TABLET.glyphs, lexicon: tut.FIRST_TABLET.lexicon } : null,
  };
  view.goals = p.house ? tut.goalsView(db, p) : [];
  view.myth = p.house ? daily.todayView(db, pid, now) : null;
  view.lore = daily.loreOf(db, pid);
  view.expeditions = expeditions.statusFor(db, pid);
  view.flood = game.floodView(db, pid);
  if (p.board_id && boards.get(db,p.board_id)?.status === 'done') {
    const result = db.prepare('SELECT survival FROM season_results WHERE player_id=? ORDER BY season DESC LIMIT 1').get(pid);
    view.chronicle = result?.survival ? JSON.parse(result.survival) : null;
  }
  view.civ=p.house?civ.view(db,p,now,!view.tutorial):null;
  view.guest = p.email.startsWith('guest:');
  view.admin = admin.isAdmin(db, pid);
  view.reminders = !!db.prepare('SELECT reminders FROM players WHERE id = ?').get(pid).reminders;
  view.emailReady = !!process.env.RESEND_API_KEY;
  view.board = p.board_id ? boards.boardSummary(db, boards.get(db, p.board_id)) : null;
  view.dayClock = boards.dayClock(boards.get(db, p.board_id), view, now);
  view.raidCost = raid.raidCostFor(p);
  view.villageGuard = raid.villageGuard(db,p,now);
  view.rating = p.rating; view.games = p.games; view.wins = p.wins;
  const today = game.gameDay(now);
  view.raidedToday = db.prepare('SELECT defender_id, created_at FROM raids WHERE attacker_id = ? ORDER BY id DESC LIMIT 20').all(pid)
    .filter((r) => game.gameDay(r.created_at) === today).map((r) => r.defender_id);
  view.liveRaid = db.prepare(`SELECT id FROM raids WHERE attacker_id = ? AND status = 'live'`).get(pid)?.id || null;
  return view;
}

const rehearsedAt = new Map();

const actions = {
  'POST /api/join': (pid, b, now) => { game.joinHouse(db, pid, b.name, b.house, now); tut.begin(db,pid); return game.starterCrews(db, pid, now); },
  'POST /api/gather': (pid, b, now) => game.gather(db, pid, b.x, b.y, b.villagers, now),
  'POST /api/flood/seen': (pid) => game.floodSeen(db, pid),
  'POST /api/reminders': (pid, b) => reminders.setReminders(db, pid, !!b.on),
  'POST /api/gather/resource': (pid, b, now) => game.gatherResource(db, pid, b.res, b.villagers, now),
  'POST /api/wall-plan': (pid,b,now) => {
    if (!b.lesson) return game.buildWallPlan(db,pid,b.count,now);
    if (!tut.inDrill(game.getPlayer(db,pid))) throw new game.GameError('This lesson is no longer active.');
    return game.buildPracticeWall(db,pid,b.count,now);
  },
  'POST /api/fortify': (pid, b, now) => game.fortify(db, pid, now),
  'POST /api/recruit': (pid, b, now) => game.recruit(db, pid, now),
  'POST /api/haul': (pid, b, now) => game.haul(db, pid, now),
  'POST /api/trade': (pid, b, now) => game.trade(db, pid, b.give, b.get, b.amount, now),
  'POST /api/repair': (pid, b, now) => game.repair(db, pid, now),
  'POST /api/brace': (pid, b, now) => game.brace(db, pid, now),
  'POST /api/haul/party': (pid, b, now) => game.haul(db, pid, now, { party: true }),
  'POST /api/block': (pid, b, now) => game.placeBlock(db, pid, b.bx, b.by, b.kind, now),
  'POST /api/tutorial': (pid, b, now) => (b.skip ? tut.skip(db, pid) : tut.advance(db, pid, b.answer, now, b.step)),
  'POST /api/goal': (pid, b, now) => tut.claimGoal(db, pid, b.id, now),
  // Boards: join a game, start one, leave one.
  'POST /api/board/quick': (pid, b) => boards.quickPlay(db, pid, b.kind, b.house, b.name),
  'POST /api/board/create': (pid, b) => {
    const now = Date.now();
    const bd = boards.create(db, pid, b.kind, now, !!b.private);
    const code = db.prepare('SELECT code FROM rooms WHERE board=?').get(bd.id)?.code;
    const joined = boards.join(db, pid, bd.id, b.house, b.name, now, code);
    return b.solo === true && b.private === true && b.kind === 'quick'
      ? boards.start(db, bd.id, now) : joined;
  },
  'POST /api/board/join': (pid, b) => boards.join(db, pid, b.id, b.house, b.name, Date.now(), b.code),
  'POST /api/board/start': (pid) => { const me = game.getPlayer(db, pid); const bd = boards.get(db, me.board_id); if (!bd || bd.created_by !== pid) throw new game.GameError('Only whoever set up the game can start it early.'); return boards.start(db, bd.id); },
  'POST /api/board/leave': (pid) => boards.leave(db, pid),
};
const changesWorld = new Set(['POST /api/wall-plan','POST /api/fortify','POST /api/block','POST /api/join', 'POST /api/gather', 'POST /api/gather/resource', 'POST /api/haul', 'POST /api/haul/party']);

async function handleApi(req, res, url) {
  const key = `${req.method} ${url.pathname}`;
  const ip = req.headers['x-forwarded-for']?.split(',')[0].trim() || req.socket.remoteAddress;

  if (key === 'GET /api/dawn') return send(res,200,game.firstDawn(url.searchParams.get('wall') === '1'));
  if (key === 'POST /api/guest') {
    if (auth.playerFromSession(db, cookies(req).session)) return send(res,200,{ok:true});
    if (!allowLogin('guest:'+ip)) return send(res,429,{error:'Please wait a few minutes before starting another guest.'});
    const now = Date.now(), session = auth.newToken();
    const id = db.prepare('INSERT INTO players(email,settled_at,created_at) VALUES (?,?,?)').run('guest:'+auth.newToken(),now,now).lastInsertRowid;
    db.prepare('INSERT INTO sessions(token,player_id,expires_at) VALUES (?,?,?)').run(session,id,now+60*86400000);
    return send(res,200,{ok:true},{'Set-Cookie':`session=${session}; Path=/; Max-Age=5184000; HttpOnly; SameSite=Lax${BASE_URL.startsWith('https:')?'; Secure':''}`});
  }
  if (key === 'POST /api/login' || key === 'POST /api/claim') {
    const { email } = await body(req);
    if (!auth.validEmail(email)) return send(res, 400, { error: 'That email doesn\'t look right.' });
    if (!allowLogin(ip)) return send(res, 429, { error: 'Too many tries. Wait a few minutes.' });
    const claiming = key === 'POST /api/claim';
    const guestId = auth.playerFromSession(db,cookies(req).session);
    if (claiming) {
      if (!guestId || !game.getPlayer(db,guestId).email.startsWith('guest:')) throw new game.GameError('Open this from your guest game.');
      if (db.prepare('SELECT 1 FROM players WHERE email=?').get(email.toLowerCase())) throw new game.GameError('Choose a new email. Existing accounts cannot be merged.');
    }
    if (!DEV && !process.env.RESEND_API_KEY) throw new game.GameError('Email is unavailable. Guest play is still open.');
    const link = auth.createLoginLink(db, email, BASE_URL);
    if (claiming) db.prepare('INSERT INTO guest_claims VALUES (?,?)').run(new URL(link).searchParams.get('token'),guestId);
    await auth.sendLoginEmail(email, link);
    return send(res, 200, DEV ? { ok: true, devLink: link } : { ok: true });
  }

  if(key==="GET /api/me")await schedule(()=>{});
  const pid = auth.playerFromSession(db, cookies(req).session);
  // The map: the player's board, or the island everyone shared for someone not signed in.
  if (key === 'GET /api/world') {
    const p = pid ? game.getPlayer(db, pid) : null;
    const bid = (p && p.board_id) || 0;
    if (bid) boards.tick(db, boards.get(db, bid));
    const t = boards.nowFor(db, p);
    priesthood.restoreAll(db, t, bid);
    return send(res, 200, game.worldView(db, t, bid));
  }
  if (!pid) return send(res, 401, { error: 'Sign in first.' });
  // Keep this player's board moving, and use its clock for everything below.
  { const p0 = game.getPlayer(db, pid); if (p0 && p0.board_id) boards.tick(db, boards.get(db, p0.board_id)); }
  const me0 = game.getPlayer(db, pid);
  const now = boards.nowFor(db, me0);
  const myBoard = me0.board_id || 0;
  if (key === 'GET /api/lobby') return send(res, 200, { ...boards.lobby(db, pid), leaderboard: boards.leaderboard(db, 20), history: boards.history(db, pid) });
  if (key === 'GET /api/leaderboard') return send(res, 200, { leaderboard: boards.leaderboard(db, 100) });

  if (key === 'GET /api/me') {
    const day = Math.floor(Date.now()/86400000);
    db.prepare('INSERT OR IGNORE INTO starts VALUES (?,?,?)').run(pid,Math.floor(me0.created_at/86400000),Number(me0.email.startsWith('guest:')));
    db.prepare('INSERT OR IGNORE INTO visits VALUES (?,?)').run(pid,day);
    return send(res,200,fullView(pid,now));
  }
  if (me0.email.startsWith('guest:') && ['POST /api/chat','POST /api/chat/report','POST /api/reminders'].includes(key)) throw new game.GameError('Save your guest game with email first.');
  if (key === 'GET /api/raid/targets') {
    const targets=raid.targets(db,pid,now,admin.isAdmin(db,pid));
    const player=game.getPlayer(db,pid);
    return send(res,200,{targets,guard:raid.villageGuard(db,player,now),peaceful:!!player.peaceful,
      cost:raid.raidCostFor(player),stock:{stone:Math.floor(player.stone),food:Math.floor(player.food),timber:Math.floor(player.timber)},moves:game.movesLeft(player,now)});
  }
  if (key === 'GET /api/flood/preview') return send(res, 200, game.floodPreview(db, pid, now) || {});
  if (key === 'GET /api/house') {
    const house = me0.house;
    const online = new Set(presenceFor(myBoard).map((x) => x.pid));
    return send(res, 200, { members: game.houseRoster(db, house, now, myBoard).map((m) => ({ ...m, online: online.has(m.id) })) });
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
    db.prepare('UPDATE players SET last_seen = ? WHERE id = ?').run(now, pid);
    return send(res, 200, { ok: true });
  }
  if (key === 'POST /api/logout') {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(cookies(req).session);
    return send(res, 200, { ok: true }, { 'Set-Cookie': 'session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax' });
  }

  // Raids answer with the raid, not the player.
  if (key === 'POST /api/raid/check') {
    const b = await body(req);
    const me = game.settle(db, pid, now);
    const target = db.prepare('SELECT * FROM players WHERE id = ?').get(Number(b.target));
    const practice = admin.isAdmin(db, pid) && !!(target && target.npc);
    const cost = raid.raidCostFor(me);
    const reason = raid.raidCheck(db, me, target, now, { practice }) || (practice ? null : raid.costReason(me));
    return send(res, 200, { ok: !reason, reason, practice, cost: practice ? null : cost, rebuild: !!me.catapult_wrecked });
  }
  if (key === 'POST /api/raid/start') {
    const {target}=await body(req);
    // Reserve the target and spend the move and supplies together.
    let result;
    db.exec('BEGIN IMMEDIATE');
    try {
      result=raid.start(db,pid,target,now,{practice:admin.isAdmin(db,pid)});
      db.exec('COMMIT');
    }catch(err){db.exec('ROLLBACK');throw err;}
    return send(res,200,result);
  }
  if (key === 'POST /api/raid/shoot') {
    const b = await body(req);
    return send(res, 200, raid.shoot(db, b.id, pid, b.angle, b.power, now, { plain: !!b.plain }));
  }
  if (key === 'POST /api/raid/finish') {
    const b = await body(req);
    return send(res, 200, raid.finish(db, b.id, pid, now, { withView: true }));
  }
  // Disasters: rehearse the next one against your settlement (changes nothing), or watch one that struck you.
  if (key === 'POST /api/rehearse') {
    const b = await body(req);
    const last = rehearsedAt.get(pid) || 0;
    if (Date.now() - last < 1500) return send(res, 429, { error: 'One moment: the last rehearsal is still settling.' });
    rehearsedAt.set(pid, Date.now());
    if (b.lesson === true) {
      if (!tut.inDrill(me0)) throw new game.GameError('This lesson is no longer active.');
      return send(res,200,game.shoreTrial(db,pid,now));
    }
    return send(res, 200, game.rehearse(db, pid, now, { flood: !!b.flood }));
  }
  if (req.method === 'GET' && url.pathname.startsWith('/api/strike/')) {
    return send(res, 200, game.strikeReplay(db, pid, Number(url.pathname.split('/').pop())));
  }
  if (req.method === 'GET' && url.pathname.startsWith('/api/raid/')) {
    const id = Number(url.pathname.split('/').pop());
    return send(res, 200, raid.view(db, id, pid, url.searchParams.get('replay') === '1'));
  }
  if (key === 'GET /api/chat') {
    return send(res, 200, { messages: chat.list(db, me0.house, 60, myBoard), me: pid });
  }
  if (key === 'POST /api/chat') {
    const m = chat.post(db, pid, (await body(req)).text);
    broadcastChat(m);
    return send(res, 200, { message: m });
  }
  if (key === 'POST /api/chat/report') return send(res, 200, chat.report(db, pid, (await body(req)).id));
  // Expeditions answer with the room, not the player.
  if (key === 'POST /api/expedition/open') return send(res, 200, expeditions.open(db, pid, (await body(req)).id, now));
  if (key === 'POST /api/expedition/hint') return send(res, 200, expeditions.hint(db, pid, (await body(req)).id));
  if (key === 'POST /api/expedition/act') {
    const b = await body(req);
    return send(res, 200, expeditions.act(db, pid, b.id, b.prop, b.item || null, now));
  }
  if (key === 'POST /api/myth') {
    const attempt = await body(req);
    const r = daily.answer(db,pid,attempt.answer,now,attempt.choice,attempt.mythId);
    return send(res, 200, { ...fullView(pid, now), mythResult: { right: r.right, paid: r.paid, marksRight: r.marksRight } });
  }
  if (key === 'POST /api/peaceful') {
    raid.setPeaceful(db, pid, !!(await body(req)).on);
    return send(res, 200, fullView(pid, now));
  }

  if(key==='POST /api/civilization'){
    const b=await body(req);
    db.exec('BEGIN IMMEDIATE');
    let note;
    try { note=civ.act(db,pid,b,now); db.exec('COMMIT'); }
    catch(e){db.exec('ROLLBACK');throw e;}
    if(wss&&['pact','offer','counter','accept','cancel'].includes(b.op)){
      for(const client of wss.clients)if(client.readyState===1&&client.pid===Number(b.peer))
        client.send(JSON.stringify({type:'treaties',board:myBoard}));
    }
    broadcastWorld(myBoard);
    return send(res,200,{...fullView(pid,now),note});
  }
  const action = actions[key];
  if (!action) return send(res, 404, { error: 'Not found.' });
  const b = await body(req);
  if (key.startsWith('POST /api/board/') || key === 'POST /api/wall-plan' || key === 'POST /api/tutorial') {
    db.exec('BEGIN IMMEDIATE');
    try { action(pid,b,now); db.exec('COMMIT'); }
    catch (err) { db.exec('ROLLBACK'); throw err; }
  } else action(pid, b, now);
  if (changesWorld.has(key)) broadcastWorld(myBoard);
  try { // show the deed on everyone's map
    const p = game.getPlayer(db, pid);
    const ev = actEvent(key, p, b, p && p.house && key.includes('/haul') ? works.view(db, p.house, p.board_id || 0) : null);
    if (ev) sendBoard(p.board_id || 0, ev);
  } catch (e) { console.error(e); }
  // Joining or leaving a game moves the player to another board's clock.
  return send(res, 200, fullView(pid, key.startsWith('POST /api/board/') ? undefined : now));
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
      const result = auth.redeemLoginToken(db, url.searchParams.get('token'), Date.now(), auth.playerFromSession(db,cookies(req).session));
      if (result?.wrongBrowser) {
        res.writeHead(400,{'Content-Type':'text/plain; charset=utf-8'});
        return res.end('Open this link in the browser where you played as a guest. Your link is still valid until it expires.');
      }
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
    if (url.pathname === '/health') return send(res, 200, { ok: true, version });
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
  if (ws.pid) ws.send(JSON.stringify({ type: 'presence', list: presenceFor(boardOfPid(ws.pid)) }));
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

// A zero port lets local release checks use an isolated loopback listener.
server.listen(PORT, PORT === 0 ? '127.0.0.1' : undefined, () => {
  const address = PORT === 0 ? 'http://127.0.0.1:' + server.address().port : BASE_URL;
  console.log(`Megalith listening on ${address}${DEV ? ' (dev mode: sign-in links are shown on screen)' : ''}`);
});
