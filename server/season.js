// The season clock: the Dragon's approach, the disaster that strikes every seventh dawn, and the Great Flood
// at the end of each 84-day season. Everything here is worked out from the date, so nothing runs on a timer.
// "Day" below means the absolute day count since the first season began (day 1). Season n runs from
// day 84(n-1)+1 to day 84n; the Flood strikes at dawn on day 84n+1, which is also day 1 of season n+1.
import { rng } from './world.js';
import { HOUSES } from './world.js';
import * as town from './settlement.js';

export const SEASON_DAYS = 84; // 12 weeks
export const DISASTER_EVERY = 7;
export const DISASTERS_PER_SEASON = Math.floor((SEASON_DAYS - 1) / DISASTER_EVERY); // 11
const SEED = 13000;

export const KINDS = {
  quake: { label: 'Earthquake', verb: 'shook', hits: 'any', res: 'stone' },
  fire: { label: 'Fire rain', verb: 'burned', hits: 'flammable', res: 'timber' },
  surge: { label: 'Storm surge', verb: 'flooded', hits: 'any', res: 'food' },
};

function seasonStart() { return process.env.SEASON_START || '2026-12-07'; }

// The absolute day for a game-day string (a new day starts at 6 AM Mountain). Day 1 is the first season's first day.
export function seasonDay(gameDayString) {
  const a = Date.parse(`${seasonStart()}T00:00:00Z`), b = Date.parse(`${gameDayString}T00:00:00Z`);
  return Math.floor((b - a) / 86400000) + 1;
}

export const seasonOf = (day) => Math.max(1, Math.floor((day - 1) / SEASON_DAYS) + 1);
export const dayInSeason = (day) => ((Math.max(1, day) - 1) % SEASON_DAYS) + 1;

// Disasters are numbered across all seasons: k = 1, 2, 3 ... Disaster k is the j-th of season n.
const partsOf = (k) => ({ n: Math.ceil(k / DISASTERS_PER_SEASON), j: ((k - 1) % DISASTERS_PER_SEASON) + 1 });
export function disasterDay(k) { const { n, j } = partsOf(k); return SEASON_DAYS * (n - 1) + DISASTER_EVERY * j + 1; }
export function disastersBy(day) {
  let k = 0;
  while (disasterDay(k + 1) <= day) k++;
  return k;
}

// What disaster k is: its kind, the two Houses it falls on, and how many walls keep you fully safe.
// Walls are counted per season, so the j-th disaster of any season needs 3j.
export function disaster(k) {
  const r = rng(SEED + k * 7919);
  const kinds = Object.keys(KINDS);
  const kind = kinds[Math.floor(r() * kinds.length)];
  const order = HOUSES.map((h) => h.id).sort(() => r() - 0.5);
  const { j } = partsOf(k);
  return { k, kind, label: KINDS[kind].label, houses: order.slice(0, 2), wallsNeeded: 3 * j, day: disasterDay(k) };
}

// Floods: flood n strikes at dawn on day 84n + 1.
export const floodDay = (n) => SEASON_DAYS * n + 1;
export const floodsBy = (day) => Math.max(0, Math.floor((day - 1) / SEASON_DAYS));

// What happens to one settlement when a disaster strikes it.
// Fully walled: nothing. Otherwise the shortfall decides how much is lost.
export function damage(dis, fortify, cells, stock, r) {
  const shortfall = Math.max(0, dis.wallsNeeded - fortify);
  if (!shortfall) return { spared: true, buildings: [], lost: {} };
  const frac = shortfall / dis.wallsNeeded;
  const res = KINDS[dis.kind].res;
  const lost = { [res]: Math.floor(stock[res] * 0.3 * frac) };
  // Buildings fall from the top down: only ones with nothing standing on them.
  let count = Math.max(1, Math.round(4 * frac));
  let left = cells.slice();
  const fallen = [];
  while (count > 0) {
    const tops = left.filter((c) => {
      const b = town.BUILDINGS[c.kind];
      if (!b || b.protected || b.fixed) return false;
      if (dis.kind === 'fire' && !b.flammable) return false;
      return !left.some((u) => u.bx === c.bx && u.by === c.by + 1);
    });
    if (!tops.length) break;
    const pick = tops[Math.floor(r() * tops.length)];
    fallen.push(pick);
    left = left.filter((c) => c !== pick);
    count--;
  }
  return { spared: false, buildings: fallen, lost, shortfall };
}

// ---------- The Great Flood ----------
// How a settlement fares is a score. Walls and the House megalith keep the sea out; a shelter keeps your
// people alive; a seed vault keeps next year's crops. Knowledge counts too: the warnings you read.
export const FLOOD = {
  walls: 2, stage: 25, shelter: 40, vault: 25, hauled: 3, lore: 4, secrets: 8,
  tiers: [
    { at: 800, id: 'unbroken', label: 'Unbroken', keep: 0.5, villagers: 1, text: 'The sea broke on your walls and fell back. Your people walked out of the shelter into a changed world, with their stores and their tools.' },
    { at: 400, id: 'survived', label: 'Survived', keep: 0.3, villagers: 0.75, text: 'The water came over the walls, but your people lived. Some stores were saved.' },
    { at: 120, id: 'scattered', label: 'Scattered', keep: 0.15, villagers: 0.5, text: 'The flood took most of what you had. The survivors found each other on the high ground.' },
    { at: 0, id: 'lost', label: 'Washed away', keep: 0.05, villagers: 0, text: 'The sea took everything. A handful of people were found clinging to the hills, and they start again.' },
  ],
};

export function floodScore({ walls, stage, shelter, vault, hauled, lore, secrets }) {
  const parts = {
    walls: walls * FLOOD.walls, megalith: stage * FLOOD.stage, shelter: shelter ? FLOOD.shelter : 0,
    vault: vault ? FLOOD.vault : 0, hauling: hauled * FLOOD.hauled, fragments: lore * FLOOD.lore, secrets: secrets * FLOOD.secrets,
  };
  const score = Object.values(parts).reduce((a, b) => a + b, 0);
  const tier = FLOOD.tiers.find((t) => score >= t.at);
  return { score, parts, tier };
}

// The Dragon as everyone sees it. Where the next disaster lands is only shown to those with an observatory.
export function dragonView(gameDayString, hasObservatory = false) {
  const day = seasonDay(gameDayString);
  const n = seasonOf(day);
  const done = disastersBy(day);
  const next = disaster(done + 1);
  const floodIn = floodDay(n) - day;
  return {
    season: n, day: dayInSeason(day), days: SEASON_DAYS, floodIn,
    next: next.day < floodDay(n) ? {
      kind: next.kind, label: next.label, inDays: next.day - day, wallsNeeded: next.wallsNeeded,
      houses: hasObservatory ? next.houses : null,
    } : null,
    last: done ? (({ kind, label, houses }) => ({ kind, label, houses }))(disaster(done)) : null,
  };
}
