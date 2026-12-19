// The prologue (a guided first session) and the first-week goals.
import { TERRAIN, SIZE } from './world.js';
import { island, GameError } from './game.js';
import { seaWallOf, seaColumn } from './settlement.js';

// Each step either needs the player to acknowledge it ('ack') or to have done something.
export const STEPS = [
  { id: 'sky', kind: 'ack' },
  { id: 'gather', kind: 'check' },
  { id: 'moves', kind: 'ack' },
  { id: 'build', kind: 'check' },
  { id: 'recruit', kind: 'check' },
  { id: 'decode', kind: 'answer' },
  { id: 'farewell', kind: 'ack' },
];
export const DONE = STEPS.length;
// Preserve the shorter prologue for saves already in progress.
export const LIVE_STEPS = [
  { id: 'live', kind: 'ack' },
  { id: 'build', kind: 'check' },
  { id: 'live_end', kind: 'ack' },
];
export const LIVE_BASE = 100;
// Separate range so an existing player resumes the exact legacy lesson.
export const SHORE = 200;
const SHORE_STEPS = [
  { id: 'home', kind: 'check' },
  { id: 'hire', kind: 'check' },
  { id: 'staff', kind: 'check' },
  { id: 'decode', kind: 'answer' },
  { id: 'drill', kind: 'ack' },
  { id: 'launch', kind: 'ack' },
];
export const inDrill = p => SHORE_STEPS[p.tutorial_step - SHORE]?.id === 'drill';
export const SHORE_DONE = SHORE + SHORE_STEPS.length;
export function begin(db, pid) {
  db.prepare('UPDATE players SET tutorial_step=? WHERE id=? AND tutorial_step=0 AND npc=0 AND bot=0').run(SHORE,pid);
}

// Reconcile with actual game state. Also recovers from a reload between an action and its response.
export function progress(db, p, view) {
  const initial = p.tutorial_step;
  let step = initial;
  if (step === SHORE && view.blocks.some(b => b.kind === 'home')) step++;
  if (step === SHORE + 1 && view.villagers >= 4) step++;
  if (step === SHORE + 2 && view.idle === 0 && view.villagers > 0) step++;
  if (step !== initial) db.prepare('UPDATE players SET tutorial_step=? WHERE id=?').run(step,p.id);
  return step;
}

export function lessonsOf(step) {
  if (step >= SHORE) {
    const i = step - SHORE;
    return i < SHORE_STEPS.length ? { list: SHORE_STEPS, i, guided: true } : null;
  }
  if (step >= LIVE_BASE) { const i = step - LIVE_BASE; return i >= LIVE_STEPS.length ? null : { list: LIVE_STEPS, i }; }
  return step >= DONE ? null : { list: STEPS, i: step };
}

// The first glyph tablet. Glyphs on the left, the words they mean on the right.
export const FIRST_TABLET = {
  glyphs: ['✶', '↺', '≈', '↺'],
  lexicon: [
    { glyph: '≈', word: 'the waters' },
    { glyph: '▲', word: 'the mountain' },
    { glyph: '↺', word: 'return' },
    { glyph: '✶', word: 'the star' },
    { glyph: '◠', word: 'the sky' },
  ],
  answer: ['the star', 'return', 'the waters', 'return'],
};

export const FIRST_FRAGMENT =
  'The first fragment: "When the star returns, the waters return. Build high, keep the seed, and watch the sky." ' +
  'Find the rest of the tablet, and the texts of other peoples, to learn when the Dragon comes.';

// The quarry nearest a player's hut, which the prologue sends them to.
export function tutorialQuarry(p) {
  if (p.plot_x == null) return null;
  let best = null, bestD = Infinity;
  for (const t of island) {
    if (t.region !== p.house || TERRAIN[t.terrain].yields !== 'stone') continue;
    const d = Math.hypot(t.x - p.plot_x, t.y - p.plot_y);
    if (d < bestD) { best = t; bestD = d; }
  }
  return best && { x: best.x, y: best.y };
}

function done(db, p, step) {
  switch (step.id) {
    case 'gather': {
      const crews = db.prepare('SELECT x, y FROM crews WHERE player_id = ? AND villagers > 0').all(p.id);
      return crews.some((o) => TERRAIN[island[o.y * SIZE + o.x].terrain].yields === 'stone');
    }
    case 'build':
      return db.prepare(`SELECT COUNT(*) AS n FROM plot_blocks WHERE player_id = ? AND kind != 'banner'`).get(p.id).n > 0;
    case 'recruit':
      return p.villagers >= 4;
    default:
      return false;
  }
}

// Move the prologue on one step, if the player has done what the step asks.
export function advance(db, playerId, answer, now = Date.now(), expected) {
  const p = db.prepare('SELECT * FROM players WHERE id = ?').get(playerId);
  if (!p.house) throw new GameError('Join a House first.');
  const at = lessonsOf(p.tutorial_step);
  if (!at) return p.tutorial_step;
  const step = at.list[at.i];
  if (at.guided && (step.id !== expected || step.kind === 'check')) {
    throw new GameError('Complete the current task on your island first.');
  }
  if (step.id === 'launch') {
    const goal = goalsView(db,p).find(g => g.id === 'home');
    if (goal?.done && !goal.claimed) claimGoal(db,playerId,'home',now);
  }
  if (step.kind === 'check' && !done(db, p, step)) throw new GameError('Not yet. Follow the Keeper\'s words.');
  if (step.kind === 'answer') {
    const given = Array.isArray(answer) ? answer.map(String) : [];
    if (given.join('|') !== FIRST_TABLET.answer.join('|')) {
      throw new GameError('The Keeper frowns. "Look again at the marks, and at the list."');
    }
    // Retain the original island / long-game tablet award. Fast matches use the normal home goal.
    const fast = p.board_id && db.prepare('SELECT day_secs FROM boards WHERE id=?').get(p.board_id)?.day_secs < 3600;
    if (!at.guided || !fast) db.prepare('UPDATE players SET stone = stone + 5, food = food + 10 WHERE id = ?').run(playerId);
    db.prepare('INSERT INTO events (player_id, at, text) VALUES (?, ?, ?)').run(playerId, now, FIRST_FRAGMENT);
    db.prepare(`INSERT OR IGNORE INTO lore (player_id, key, at) VALUES (?, 'first', ?)`).run(playerId, now);
  }
  db.prepare('UPDATE players SET tutorial_step = tutorial_step + 1 WHERE id = ?').run(playerId);
  return p.tutorial_step + 1;
}

// Let a returning player skip the prologue.
export function skip(db, playerId) {
  const p = db.prepare('SELECT tutorial_step FROM players WHERE id=?').get(playerId);
  const end = p.tutorial_step >= SHORE ? SHORE_DONE : DONE;
  db.prepare('UPDATE players SET tutorial_step = ? WHERE id = ?').run(end, playerId);
  return end;
}

// First-week goals: something to aim for, each with a small reward.
export const GOALS = [
  { id: 'stone25', label: 'Stockpile 25 stone', reward: { food: 10 }, test: (p) => p.stone >= 25, have: (p) => [Math.floor(p.stone), 25] },
  { id: 'villagers5', label: 'Grow your crew to 5 villagers', reward: { stone: 10 }, test: (p) => p.villagers >= 5, have: (p) => [p.villagers, 5] },
  { id: 'fortify1', label: 'Raise your sea wall one block', reward: { timber: 8 }, test: (p, s) => s.seawall >= 1, have: (p, s) => [s.seawall, 1] },
  { id: 'blocks6', label: 'Raise 6 buildings in your settlement', reward: { food: 10 }, test: (p, s) => s.blocks >= 6, have: (p, s) => [s.blocks, 6] },
  { id: 'home', label: 'Build a home', reward: { stone: 8, timber: 4 }, test: (p, s) => s.homes >= 1, have: (p, s) => [s.homes, 1] },
  { id: 'tower', label: 'Build a tower to guard your settlement', reward: { timber: 6 }, test: (p, s) => s.towers >= 1, have: (p, s) => [s.towers, 1] },
  { id: 'haul1', label: 'Haul a great stone to your House\'s megalith', reward: { stone: 10, food: 10 }, test: (p) => p.hauled >= 1, have: (p) => [p.hauled, 1] },
  // Later goals, for the weeks after the first: bigger aims that prepare for the Flood.
  { id: 'villagers10', label: 'Grow your people to 10', reward: { food: 30, timber: 10 }, later: true, test: (p) => p.villagers >= 10, have: (p) => [p.villagers, 10] },
  { id: 'fortify6', label: 'Raise your sea wall 4 high and 2 thick', reward: { stone: 20 }, later: true, test: (p, s) => s.seawallBig, have: (p, s) => [s.seawallProgress, 8] },
  { id: 'shelter', label: 'Build a shelter for the Flood', reward: { food: 20, timber: 10 }, later: true, test: (p, s) => s.shelters >= 1, have: (p, s) => [s.shelters, 1] },
  { id: 'vault', label: 'Build a seed vault', reward: { stone: 15, ore: 1 }, later: true, test: (p, s) => s.vaults >= 1, have: (p, s) => [s.vaults, 1] },
  { id: 'haul5', label: 'Haul 5 great stones', reward: { stone: 25, food: 20 }, later: true, test: (p) => p.hauled >= 5, have: (p) => [p.hauled, 5] },
  { id: 'lore5', label: 'Collect 5 fragments (myths, expeditions, secrets)', reward: { ore: 2, food: 10 }, later: true, test: (p, s) => s.lore >= 5, have: (p, s) => [s.lore, 5] },
  { id: 'secret1', label: 'Topple a Priesthood banner and find their secret', reward: { stone: 15, timber: 15 }, later: true, test: (p) => (p.secrets || 0) >= 1, have: (p) => [p.secrets || 0, 1] },
  { id: 'blocks15', label: 'Raise 15 buildings in your settlement', reward: { stone: 20, timber: 10 }, later: true, test: (p, s) => s.blocks >= 15, have: (p, s) => [s.blocks, 15] },
];

function stats(db, playerId) {
  const r = db.prepare(`SELECT SUM(kind != 'banner') AS blocks, SUM(kind = 'home') AS homes, SUM(kind = 'tower') AS towers,
    SUM(kind = 'shelter') AS shelters, SUM(kind = 'vault') AS vaults FROM plot_blocks WHERE player_id = ?`).get(playerId);
  const lore = db.prepare('SELECT COUNT(*) AS n FROM lore WHERE player_id = ?').get(playerId).n;
  const cells = db.prepare('SELECT bx, by, kind FROM plot_blocks WHERE player_id = ?').all(playerId);
  const sw = seaWallOf(cells, 'left'), swR = seaWallOf(cells, 'right');
  const best = sw.height * 10 + sw.thick >= swR.height * 10 + swR.thick ? sw : swR;
  // Progress toward a wall 4 high and 2 thick: wall blocks in the bottom four rows of the two columns nearest the sea.
  const walls = new Set(cells.filter((c) => (c.kind === 'seawall' || c.kind === 'wall_stone') && c.by < 4).map((c) => `${c.bx},${c.by}`));
  const prog = (cols) => cols.reduce((n, bx) => n + [0, 1, 2, 3].filter((by) => walls.has(`${bx},${by}`)).length, 0);
  const seawallProgress = Math.max(prog([seaColumn(best.side, 0), seaColumn(best.side, 1)]), 0);
  return { seawall: best.height, seawallBig: best.height >= 4 && best.thick >= 2, seawallProgress, blocks: r.blocks || 0, homes: r.homes || 0, towers: r.towers || 0, shelters: r.shelters || 0, vaults: r.vaults || 0, lore };
}

export function goalsView(db, p) {
  const claimed = new Set(db.prepare('SELECT goal FROM goal_claims WHERE player_id = ?').all(p.id).map((r) => r.goal));
  const s = stats(db, p.id);
  // The later goals appear once the first week's are all claimed.
  const firstDone = GOALS.filter((g) => !g.later).every((g) => claimed.has(g.id));
  return GOALS.filter((g) => !g.later || firstDone).map((g) => {
    const [have, need] = g.have ? g.have(p, s) : [0, 1];
    return { id: g.id, label: g.label, reward: g.reward, done: claimed.has(g.id) || g.test(p, s), claimed: claimed.has(g.id),
      have: Math.min(have, need), need, later: !!g.later };
  });
}

export function claimGoal(db, playerId, goalId, now = Date.now()) {
  const g = GOALS.find((x) => x.id === goalId);
  if (!g) throw new GameError('Unknown goal.');
  const p = db.prepare('SELECT * FROM players WHERE id = ?').get(playerId);
  if (db.prepare('SELECT 1 FROM goal_claims WHERE player_id = ? AND goal = ?').get(playerId, goalId)) {
    throw new GameError('Already claimed.');
  }
  if (!g.test(p, stats(db, playerId))) throw new GameError('Not done yet.');
  for (const [res, amt] of Object.entries(g.reward)) {
    db.prepare(`UPDATE players SET ${res} = ${res} + ? WHERE id = ?`).run(amt, playerId);
  }
  db.prepare('INSERT INTO goal_claims (player_id, goal, at) VALUES (?, ?, ?)').run(playerId, goalId, now);
}
