// The season clock: the Dragon's approach, the disaster that strikes every seventh dawn, and the Great Flood
// at the end of each 84-day season. Everything here is worked out from the date, so nothing runs on a timer.
// "Day" below means the absolute day count since the first season began (day 1). Season n runs from
// day 84(n-1)+1 to day 84n; the Flood strikes at dawn on day 84n+1, which is also day 1 of season n+1.
import { rng } from './world.js';
import { HOUSES } from './world.js';

export const SEASON_DAYS = 84; // 12 weeks
export const DISASTER_EVERY = 7;
const SEED = 13000;

export const KINDS = {
  quake: { label: 'Earthquake', verb: 'shook', res: 'stone', defence: 'A stack stands as long as it is at least half as wide as it is tall. Taller ones fall, unless you brace them with orichalcum.' },
  fire: { label: 'Fire rain', verb: 'burned', res: 'timber', defence: 'Roof wooden buildings with stone, and keep gaps of stone between them.' },
  surge: { label: 'Storm surge', verb: 'flooded', res: 'food', defence: 'A sea wall on the sea side as tall as the wave. Waves of 4 or 5 need it 2 blocks thick, a wave of 6 needs 3.' },
};

// How strong the j-th disaster of a season is (j = 1..11): it grows as the Dragon nears.
export const SURGE_HEIGHTS = [1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4];
export const FLOOD_HEIGHT = 6;
export function strengthOf(kind, j) {
  if (kind === 'surge') return { height: SURGE_HEIGHTS[Math.min(10, j - 1)] };
  if (kind === 'quake') return { amp: Math.round((0.05 + 0.02 * j) * 1000) / 1000 };
  return { stones: 3 + j };
}
// The same in words, for the disaster bar and the report.
export function describe(kind, st) {
  if (kind === 'surge') return `a wave ${st.height} ${st.height === 1 ? 'block' : 'blocks'} high`;
  if (kind === 'quake') return st.amp < 0.1 ? 'a light tremor' : st.amp < 0.15 ? 'a strong quake' : st.amp < 0.21 ? 'a violent quake' : 'a great quake';
  return st.stones < 7 ? `a few burning stones (${st.stones})` : st.stones < 11 ? `a shower of burning stones (${st.stones})` : `a storm of burning stones (${st.stones})`;
}
// Which edge of the settlements the sea comes from this season.
export function seaSide(seasonNo, seed = 0) { return 'left'; } // eslint-disable-line no-unused-vars

// ---------- calendars ----------
// A calendar is one run of seasons: when it starts, how long a season is, how often disasters strike, and a seed
// so that every board gets its own run of disasters. The island everyone shared runs on the default calendar
// (84-day seasons, a disaster every 7th dawn). A board carries its own.
// "Day" means the absolute day count since the calendar began (day 1). Season n runs from day L(n-1)+1 to day Ln
// (L the season length); its Flood strikes at dawn on day Ln+1, which is also day 1 of season n+1.
// A cataclysm strikes at each quarter of a season (days 7, 14 and 21 of a 28-day game; 21, 42 and 63 on the island)
// and falls on every House at once, stronger than the disasters around it. The ordinary disasters keep their own
// rhythm, except that none falls the day before or after a cataclysm.
export const CATACLYSM_AT = [1 / 4, 2 / 4, 3 / 4];
export function makeCalendar({ start, days = SEASON_DAYS, every = DISASTER_EVERY, seed = 0, id = null, cataclysms = true } = {}) {
  const startOf = typeof start === 'function' ? start : () => start;
  const big = cataclysms ? CATACLYSM_AT.map((q) => Math.round(days * q)) : [];
  const regular = [];
  for (let d = every + 1; d <= days; d += every) if (!big.some((c) => Math.abs(c - d) <= 1)) regular.push(d);
  const schedule = [...regular.map((d) => ({ d, big: false })), ...big.map((d) => ({ d, big: true }))].sort((a, b) => a.d - b.d);
  const perSeason = schedule.length;
  const cal = { id, days, every, seed, perSeason, cataclysmDays: big };
  // The absolute day for a game-day string (a new day starts at 6 AM Mountain).
  cal.seasonDay = (gameDayString) => {
    const a = Date.parse(`${startOf()}T00:00:00Z`), b = Date.parse(`${gameDayString}T00:00:00Z`);
    return Math.floor((b - a) / 86400000) + 1;
  };
  cal.seasonOf = (day) => Math.max(1, Math.floor((day - 1) / days) + 1);
  cal.dayInSeason = (day) => ((Math.max(1, day) - 1) % days) + 1;
  // Disasters are numbered across all seasons: k = 1, 2, 3 ... Disaster k is the j-th of season n.
  const partsOf = (k) => ({ n: Math.ceil(k / perSeason), j: ((k - 1) % perSeason) + 1 });
  cal.disasterDay = (k) => { const { n, j } = partsOf(k); return days * (n - 1) + schedule[j - 1].d; };
  cal.disastersBy = (day) => { let k = 0; while (cal.disasterDay(k + 1) <= day) k++; return k; };
  // What disaster k is: its kind, the two Houses it falls on, and how strong it is. A short season climbs the
  // same ladder of strengths in fewer steps.
  // Where a season's disasters land. Most fall on two Houses, about one in three on only one, and no House is
  // struck more than half the season's disasters (3 of 6 on a short board, 6 of 11 in a long season).
  const plans = new Map();
  const landings = (n) => {
    if (plans.has(n)) return plans.get(n);
    const r = rng(SEED + 555 + (seed ? seed * 104729 : 0) + n * 6151);
    const max = Math.ceil(regular.length / 2), hit = Object.fromEntries(HOUSES.map((h) => [h.id, 0])), plan = [];
    for (let j = 1; j <= perSeason; j++) {
      if (schedule[j - 1].big) { plan.push(HOUSES.map((h) => h.id)); continue; } // a cataclysm: everyone
      const open = HOUSES.map((h) => h.id).filter((h) => hit[h] < max).map((h) => [r(), h]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
      const houses = open.slice(0, r() < 1 / 3 ? 1 : 2);
      for (const h of houses) hit[h]++;
      plan.push(houses);
    }
    plans.set(n, plan);
    return plan;
  };
  cal.disaster = (k) => {
    const r = rng(SEED + (seed ? seed * 104729 : 0) + k * 7919);
    const kinds = Object.keys(KINDS);
    const kind = kinds[Math.floor(r() * kinds.length)];
    const { n, j } = partsOf(k);
    const cataclysm = schedule[j - 1].big;
    const rung = Math.min(11, Math.max(1, Math.round((j * 11) / perSeason)) + (cataclysm ? 2 : 0));
    const strength = strengthOf(kind, rung);
    return { k, n, j, kind, cataclysm, label: cataclysm ? `Cataclysm: ${KINDS[kind].label.toLowerCase()}` : KINDS[kind].label,
      houses: landings(n)[j - 1], strength, words: describe(kind, strength), day: cal.disasterDay(k) };
  };
  cal.floodDay = (n) => days * n + 1;
  cal.floodsBy = (day) => Math.max(0, Math.floor((day - 1) / days));
  cal.seaSide = (seasonNo) => seaSide(seasonNo, seed);
  // The physics event a disaster (or the Great Flood of season n) brings to one House's lands.
  // A House whose megalith has its stone ring breaks every wave on its lands one block lower.
  cal.eventOf = (dis, waveCut = 0) => {
    const side = cal.seaSide(dis.n);
    if (dis.kind === 'surge') return { kind: 'surge', side, height: Math.max(1, dis.strength.height - waveCut), flood: !!dis.flood };
    if (dis.kind === 'quake') return { kind: 'quake', side, amp: dis.strength.amp };
    return { kind: 'fire', side, stones: dis.strength.stones };
  };
  cal.floodEvent = (n) => ({ k: 0, n, j: perSeason + 1, kind: 'surge', flood: true, label: 'The Great Flood', strength: { height: FLOOD_HEIGHT }, words: describe('surge', { height: FLOOD_HEIGHT }) });
  // Every disaster still to come this season (not the Flood), soonest first.
  cal.ahead = (gameDayString) => {
    const day = cal.seasonDay(gameDayString), n = cal.seasonOf(day), out = [];
    for (let k = cal.disastersBy(day) + 1; ; k++) {
      const d = cal.disaster(k);
      if (d.day >= cal.floodDay(n)) break;
      out.push({ ...d, inDays: d.day - day });
    }
    return out;
  };
  // The Dragon as everyone sees it. Where the next disaster lands is only shown to those with an observatory.
  cal.dragonView = (gameDayString, hasObservatory = false) => {
    const day = cal.seasonDay(gameDayString);
    const n = cal.seasonOf(day);
    const done = cal.disastersBy(day);
    const next = cal.disaster(done + 1);
    const floodIn = cal.floodDay(n) - day;
    return {
      season: n, day: cal.dayInSeason(day), days, floodIn,
      side: cal.seaSide(n), floodHeight: FLOOD_HEIGHT,
      next: next.day < cal.floodDay(n) ? {
        k: next.k, kind: next.kind, label: next.label, inDays: next.day - day, strength: next.strength, words: next.words, cataclysm: !!next.cataclysm,
        defence: KINDS[next.kind].defence, houses: hasObservatory || next.cataclysm ? next.houses : null,
      } : null,
      last: done ? (({ kind, label, houses }) => ({ kind, label, houses }))(cal.disaster(done)) : null,
    };
  };
  return cal;
}

// The island everyone shared: 84-day seasons from SEASON_START (read each time, so tests can move it).
export const ISLAND = makeCalendar({ start: () => process.env.SEASON_START || '2026-12-07', id: 'island' });
export const seasonDay = (d) => ISLAND.seasonDay(d);
export const seasonOf = (d) => ISLAND.seasonOf(d);
export const dayInSeason = (d) => ISLAND.dayInSeason(d);
export const disasterDay = (k) => ISLAND.disasterDay(k);
export const disastersBy = (d) => ISLAND.disastersBy(d);
export const disaster = (k) => ISLAND.disaster(k);
export const floodDay = (n) => ISLAND.floodDay(n);
export const floodsBy = (d) => ISLAND.floodsBy(d);
export const eventOf = (dis, cut) => ISLAND.eventOf(dis, cut);
export const floodEvent = (n) => ISLAND.floodEvent(n);
export const dragonView = (d, obs) => ISLAND.dragonView(d, obs);

// ---------- The Great Flood ----------
// How you come through follows what the wave did to your settlement: whether the sea wall kept the water out,
// whether your people had a shelter, and how much of what you built still stands. Points only rank players.
export const FLOOD = {
  wall: 60, stage: 25, shelter: 40, vault: 25, hauled: 3, lore: 2, secrets: 8,
  tiers: [
    { id: 'unbroken', label: 'Unbroken', keep: 0.5, villagers: 1, text: 'The sea broke on your wall and fell back. Nothing was lost. Your people walked out of the shelter into a changed world, with their stores, their tools and their seed.' },
    { id: 'survived', label: 'Survived', keep: 0.3, villagers: 0.75, text: 'Your people came through, and most of what you built still stands.' },
    { id: 'scattered', label: 'Scattered', keep: 0.15, villagers: 0.5, text: 'The sea got in and took much of what you had. The survivors found each other on the high ground.' },
    { id: 'lost', label: 'Washed away', keep: 0.05, villagers: 0, text: 'The sea took everything. A handful of people were found clinging to the hills, and they start again.' },
  ],
};
// The result, from the facts of the wave. lost and total count buildings that can fall (not the shelter, vault or banner).
//   Unbroken: the wall kept the water out, nothing fell, and you have a shelter and a seed vault.
//   Survived: the wall kept the water out; or the water got in but your people had a shelter and at least half still stands.
//   Scattered: the water got in, and you had either a shelter or at least half still standing.
//   Washed away: the water got in, no shelter, and most of it fell.
export function floodOutcome({ wallHeld, lost, total, shelter, vault }) {
  const half = total > 0 && (total - lost) / total >= 0.5;
  const id = wallHeld && !lost && shelter && vault ? 'unbroken' : wallHeld || (shelter && half) ? 'survived' : shelter || half ? 'scattered' : 'lost';
  return FLOOD.tiers.find((t) => t.id === id);
}
export const tierRank = (id) => FLOOD.tiers.length - FLOOD.tiers.findIndex((t) => t.id === id); // higher is better
// The points that rank players who came through alike.
export function floodScore({ wallHeld, stage, shelter, vault, hauled, lore, secrets }) {
  const parts = {
    walls: wallHeld ? FLOOD.wall : 0, megalith: stage * FLOOD.stage, shelter: shelter ? FLOOD.shelter : 0,
    vault: vault ? FLOOD.vault : 0, hauling: hauled * FLOOD.hauled, fragments: lore * FLOOD.lore, secrets: secrets * FLOOD.secrets,
  };
  return { score: Object.values(parts).reduce((a, b) => a + b, 0), parts };
}


// ---------- boards ----------
// Every board's calendar starts on the same virtual date (its first dawn), and differs by its length,
// how often disasters strike, and its seed.
export const BOARD_START = '2026-12-07';
const boardCals = new Map();
export function boardCalendar(board) {
  if (!board) return ISLAND;
  let c = boardCals.get(board.id);
  if (!c) { c = makeCalendar({ start: BOARD_START, days: board.days, every: board.every, seed: board.seed, id: board.id, cataclysms: board.every !== 4 });
    boardCals.set(board.id, c); } // (games begun before cataclysms came in, a disaster every 4 days, keep the calendar they started with)
  return c;
}
