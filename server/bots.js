// Computer-run players, who take the empty seats on a board. Each plays one turn a day on its board's clock:
// a sensible player, not a perfect one. They read the myth (and sometimes get it wrong), keep their villagers busy,
// raise the sea wall for the next wave, haul to their House's megalith and build a settlement with stone roofs.
import * as game from './game.js';
import * as daily from './daily.js';
import * as myths from './myths.js';
import { rng } from './world.js';

const NAMES = ['Evaimon', 'Mestor', 'Autochthon', 'Elasippus', 'Ampheres', 'Diaprepes', 'Leucippe', 'Cleito', 'Euenor', 'Amphisa',
  'Thera', 'Kyrene', 'Orestas', 'Nerin', 'Talos', 'Ilios', 'Pylas', 'Doria'];

export function seat(db, board, house, n, vnow) {
  const name = NAMES[(board.seed + n * 7) % NAMES.length];
  const id = Number(db.prepare(`INSERT INTO players (email, name, bot, board_id, settled_at, created_at, tutorial_step, walls_moved, food, stone, timber)
    VALUES (?, ?, 1, ?, ?, ?, 99, 1, 30, 20, 15)`).run(`bot-b${board.id}-${n}@npc.megalith`, name, board.id, vnow, vnow).lastInsertRowid);
  game.joinHouse(db, id, name, house, vnow);
  game.starterCrews(db, id, vnow);
  return id;
}

const tryDo = (f) => { try { f(); return true; } catch { return false; } };

export function takeDay(db, p, now) {
  const today = game.gameDay(now);
  if (p.bot_day === today) return;
  db.prepare('UPDATE players SET bot_day = ? WHERE id = ?').run(today, p.id);
  const id = p.id;
  const r = rng(id * 7919 + Number(today.replace(/-/g, '')) % 100000);
  let v = game.playerView(db, id, now);
  // The day's myth: right more often than not.
  const m = daily.todayView(db, id, now);
  if (m && !m.done) {
    const full = myths.MYTHS.find((x) => x.id === m.myth.id);
    if (full) {
      const right = full.answer;
      const wrong = full.kind === 'glyphs' ? full.answer.slice().reverse() : (full.answer + 1) % full.options.length;
      if (r() < 0.6) tryDo(() => daily.answer(db, id, right, now));
      else for (let i = 0; i < 3; i++) tryDo(() => daily.answer(db, id, wrong, now));
    }
  }
  v = game.playerView(db, id, now);
  if (v.housing > v.villagers && v.resources.food >= v.nextRecruitCost) tryDo(() => game.recruit(db, id, now));
  v = game.playerView(db, id, now);
  if (v.idle > 0) {
    const want = !v.crews.some((c) => c.res === 'timber' && c.villagers) ? 'timber'
      : v.resources.food < v.nextRecruitCost && v.housing > v.villagers ? 'food' : 'stone';
    const have = v.crews.find((c) => c.res === want);
    tryDo(() => game.gatherResource(db, id, want, (have ? have.villagers : 0) + v.idle, now));
  }
  // The sea wall: as high as the next wave, and toward the Flood's height in the last week. Two thick for big waves.
  for (let k = 0; k < 10; k++) {
    v = game.playerView(db, id, now);
    const next = v.dragon.next;
    const want = next && next.kind === 'surge' ? next.strength.height - v.waveCut : (v.dragon.floodIn <= 7 ? v.dragon.floodHeight - v.waveCut : 0);
    if (v.seaWall.height >= want && (want < 4 || v.seaWall.thick >= 2)) break;
    if (!tryDo(() => game.fortify(db, id, now))) break;
  }
  // Moves: haul to the megalith (and now and then keep one back).
  v = game.playerView(db, id, now);
  for (let k = 0; k < v.movesLeft; k++) {
    if (r() < 0.15) break;
    if (!tryDo(() => game.haul(db, id, now))) break;
  }
  tryDo(() => game.haul(db, id, now, { party: true }));
  // Build away from the sea wall: shelter, vault, homes with stone roofs, a workshop and a granary.
  v = game.playerView(db, id, now);
  const has = (k) => v.blocks.some((b) => b.kind === k);
  const count = (k) => v.blocks.filter((b) => b.kind === k).length;
  const used = () => new Set(game.playerView(db, id, now).blocks.map((b) => `${b.bx},${b.by}`));
  const ground = () => { const u = used(); for (let x = 3; x < 10; x++) if (!u.has(`${x},0`)) return [x, 0]; return null; };
  const plan = [];
  if (!has('shelter')) plan.push('shelter');
  if (!has('vault')) plan.push('vault');
  if (count('home') < 3) plan.push('home');
  if (count('workshop') < 1) plan.push('workshop');
  if (count('granary') < 2) plan.push('granary');
  for (const kind of plan) {
    const g = ground(); if (!g) break;
    tryDo(() => game.placeBlock(db, id, g[0], g[1], kind, now));
  }
  // A stone roof on each wooden building, against fire rain.
  v = game.playerView(db, id, now);
  const u = used();
  for (const b of v.blocks) {
    if (b.by === 0 && ['home', 'granary', 'workshop'].includes(b.kind) && !u.has(`${b.bx},1`)) tryDo(() => game.placeBlock(db, id, b.bx, 1, 'wall_stone', now));
  }
}
