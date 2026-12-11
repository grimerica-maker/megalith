// The season clock: the Dragon's approach, and the disaster that strikes every seventh dawn.
// Everything here is worked out from the date, so nothing needs to run on a timer.
import { rng } from './world.js';
import { HOUSES } from './world.js';
import * as town from './settlement.js';

export const SEASON_DAYS = 84; // 12 weeks; the Great Flood comes at the end
export const DISASTER_EVERY = 7;
const SEED = 13000;

export const KINDS = {
  quake: { label: 'Earthquake', verb: 'shook', hits: 'any', res: 'stone' },
  fire: { label: 'Fire rain', verb: 'burned', hits: 'flammable', res: 'timber' },
  surge: { label: 'Storm surge', verb: 'flooded', hits: 'any', res: 'food' },
};

function seasonStart() { return process.env.SEASON_START || '2026-12-07'; }

// Day 1 is the season's first game day. Uses the game-day string (a new day starts at 6 AM Mountain).
export function seasonDay(gameDayString) {
  const a = Date.parse(`${seasonStart()}T00:00:00Z`), b = Date.parse(`${gameDayString}T00:00:00Z`);
  return Math.floor((b - a) / 86400000) + 1;
}

// How many disasters have struck by a given season day. Disaster k lands at dawn on day 7k + 1.
export function disastersBy(day) {
  return Math.max(0, Math.min(Math.floor((day - 1) / DISASTER_EVERY), Math.floor((SEASON_DAYS - 1) / DISASTER_EVERY)));
}

// What disaster k is: its kind, the two Houses it falls on, and how many walls keep you fully safe.
export function disaster(k) {
  const r = rng(SEED + k * 7919);
  const kinds = Object.keys(KINDS);
  const kind = kinds[Math.floor(r() * kinds.length)];
  const order = HOUSES.map((h) => h.id).sort(() => r() - 0.5);
  return { k, kind, label: KINDS[kind].label, houses: order.slice(0, 2), wallsNeeded: 3 * k, day: DISASTER_EVERY * k + 1 };
}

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

// The Dragon as everyone sees it. Where the next disaster lands is only shown to those with an observatory.
export function dragonView(gameDayString, hasObservatory = false) {
  const day = seasonDay(gameDayString);
  const done = disastersBy(day);
  const next = disaster(done + 1);
  const view = {
    day: Math.max(1, Math.min(day, SEASON_DAYS)), days: SEASON_DAYS,
    floodIn: Math.max(0, SEASON_DAYS + 1 - day),
    next: next.day <= SEASON_DAYS ? {
      kind: next.kind, label: next.label, inDays: next.day - day, wallsNeeded: next.wallsNeeded,
      houses: hasObservatory ? next.houses : null,
    } : null,
    last: done ? (({ kind, label, houses }) => ({ kind, label, houses }))(disaster(done)) : null,
  };
  return view;
}
