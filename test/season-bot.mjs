// A sensible player plays all 84 days and the Flood. Prints a short diary.
import { openDb } from '../server/db.js';
import * as game from '../server/game.js';
import * as auth from '../server/auth.js';
import * as daily from '../server/daily.js';
import * as myths from '../server/myths.js';
import * as season from '../server/season.js';
const db = openDb(':memory:');
const DAY = 86400000;
const start = Date.parse('2026-12-07T14:00:00Z'); // day 1, 7 AM Mountain
const l = auth.createLoginLink(db, 'bot@example.com', 'http://x'); const s = auth.redeemLoginToken(db, new URL(l).searchParams.get('token'));
const id = s.playerId;
game.joinHouse(db, id, 'Bot', 'atlas', start); game.starterCrews(db, id, start);
const tryDo = (f) => { try { f(); return true; } catch (e) { return e.message; } };
let parties = 0, built = 0, hauls = 0, fortifies = 0, recruits = 0, mythsRead = 0, stuck = [];
const EVERY = +(process.env.EVERY || 1);
const SEASONS = +(process.env.SEASONS || 1);
const LAST = 84 * SEASONS;
const floods = [];
for (let d = 0; d <= LAST; d++) {
  const now = start + d * DAY;
  if (d % 84 === 0 && d > 0) { game.playerView(db, id, now); const fv = game.floodView(db, id); if (fv) { floods.push(`season ${d / 84}: ${fv.score} ${fv.tier.id}`); game.floodSeen(db, id); } }
  if (d % EVERY !== 0 && d !== LAST) continue;
  let v = game.playerView(db, id, now);
  // Myth: answer right first try.
  const m = daily.todayView(db, id, now);
  if (m && !m.done) { const full = myths.MYTHS.find((x) => x.id === m.myth.id); daily.answer(db, id, full.kind === 'glyphs' ? full.answer : full.answer, now); mythsRead++; }
  // Day 1: start a timber crew with a new villager when possible.
  v = game.playerView(db, id, now);
  if (v.housing > v.villagers && v.resources.food >= v.nextRecruitCost) { if (tryDo(() => game.recruit(db, id, now)) === true) recruits++; }
  v = game.playerView(db, id, now);
  if (v.idle > 0) { const res = v.crews.some((c) => c.res === 'timber') ? (v.crews.some((c) => c.res === 'food' && c.villagers < 2) ? 'food' : 'stone') : 'timber'; tryDo(() => game.gatherResource(db, id, res, (v.crews.find((c) => c.res === res)?.villagers || 0) + v.idle, now)); }
  // The sea wall (no move): as high as the next wave, then the Flood's height near the end, 2 thick for big waves.
  for (let k = 0; k < 12; k++) {
    v = game.playerView(db, id, now);
    const next = v.dragon.next;
    const want = next && next.kind === 'surge' ? next.strength.height - v.waveCut : (v.dragon.floodIn < 21 ? v.dragon.floodHeight - v.waveCut : 0);
    const big = want >= 4;
    if (v.seaWall.height >= want && (!big || v.seaWall.thick >= 2)) break;
    if (tryDo(() => game.fortify(db, id, now)) === true) fortifies++; else break;
  }
  // Moves: haul.
  const why = [];
  for (let k = 0; k < 3; k++) {
    const r = tryDo(() => game.haul(db, id, now)); if (r === true) { hauls++; continue; }
    why.push(r);
  }
  if (why.length && process.env.WHY) console.log(`  day ${d + 1}: ${why.length} moves unused: ${[...new Set(why)].join(' | ').slice(0, 160)}`);
  if (tryDo(() => game.haul(db, id, now, { party: true })) === true) parties++;
  // Build: shelter, vault, homes, workshop when affordable (free of moves).
  v = game.playerView(db, id, now);
  const has = (k) => v.blocks.some((b) => b.kind === k);
  const free = () => { const used = new Set(game.playerView(db, id, now).blocks.map((b) => `${b.bx},${b.by}`)); for (let y = 0; y < 3; y++) for (let x = 3; x < 12; x++) if (!used.has(`${x},${y}`)) return [x, y]; return null; };
  const kinds = ['shelter', 'vault', 'home', 'workshop', 'granary', 'home'];
  if (Object.values(v.resources).some((r) => r >= v.storeCap - 10)) kinds.push('granary');
  for (const kind of kinds) {
    if (['shelter', 'vault'].includes(kind) && has(kind)) continue;
    if (kind === 'workshop' && v.blocks.filter((b) => b.kind === 'workshop').length >= 3) continue;
    if (kind === 'home' && v.blocks.filter((b) => b.kind === 'home').length >= 3) continue;
    const f = free(); if (!f) break;
    if (tryDo(() => game.placeBlock(db, id, f[0], f[1], kind, now)) === true) built++;
  }
  v = game.playerView(db, id, now);
  if ([1, 7, 8, 21, 42, 63, 78, 84].includes((d % 84) + 1) && (SEASONS === 1 || process.env.VERBOSE || [1, 84].includes((d % 84) + 1))) {
    console.log(`day ${d + 1}: food ${v.resources.food} stone ${v.resources.stone} timber ${v.resources.timber} ore ${v.resources.ore} | villagers ${v.villagers} sea wall ${v.seaWall.height}x${v.seaWall.thick} (cut ${v.waveCut}) hauled ${v.hauled} stage ${v.work.stage} blocks ${v.blocks.length} cap ${v.storeCap} | income ${JSON.stringify(v.income)}`);
  }
}
console.log('floods:', floods.join(' | '));
console.log({ parties, built, hauls, fortifies, recruits, mythsRead });
const ev = db.prepare("SELECT text FROM events WHERE player_id = ? AND (text LIKE '%struck%' OR text LIKE '%Great Flood%')").all(id).map((r) => r.text.replace(/ \[strike:\d+\]/, '').slice(0, 200));
console.log(ev.slice(0, 14).join('\n'));
