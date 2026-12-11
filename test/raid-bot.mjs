// How hard are the Priesthood strongholds? A careless player (random aim), a fair one (best of a few tries per shot),
// and a sharp one (best of a fine grid) storm each layout. Reports banner toppled % and buildings down.
import { simulate, SHOTS } from '../server/raid.js';
import { LAYOUTS_FOR_TEST } from '../server/priesthood.js';
import { hpOf } from '../server/settlement.js';
import { rng } from '../server/world.js';
const levelOf = (layout) => {
  const cells = layout.map(([bx, by, kind]) => ({ bx, by, kind }));
  cells.push({ bx: 10, by: 0, kind: 'banner' });
  const out = cells.map((c, i) => ({ id: i, bx: c.bx, by: c.by, kind: c.kind, hp: hpOf(cells, c) }));
  return { cells: out, byId: Object.fromEntries(out.map((c) => [c.id, c])) };
};
function play(level, seed, tries, r) {
  const shots = [];
  for (let k = 0; k < SHOTS.length; k++) {
    let best = null, bestScore = -1;
    for (let t = 0; t < tries; t++) {
      const s = { ammo: SHOTS[k], angle: 0.15 + r() * 1.1, power: 0.3 + r() * 0.7 };
      const sim = simulate(level, [...shots, s], seed);
      const banner = level.cells.find((c) => c.kind === 'banner');
      const score = sim.destroyed.length + (sim.destroyed.includes(banner.id) ? 100 : 0);
      if (score > bestScore) { best = s; bestScore = score; }
    }
    shots.push(best);
    const sim = simulate(level, shots, seed);
    if (sim.catapultHp <= 0) break;
  }
  const sim = simulate(level, shots, seed);
  const banner = level.cells.find((c) => c.kind === 'banner');
  return { banner: sim.destroyed.includes(banner.id), down: sim.destroyed.filter((id) => id !== banner.id).length, cat: sim.catapultHp };
}
LAYOUTS_FOR_TEST.forEach((layout, li) => {
  if (process.env.ONLY && +process.env.ONLY !== li + 1) return;
  const level = levelOf(layout);
  for (const [who, tries] of (process.env.WHO === 'all' ? [['careless', 1], ['fair', 4], ['sharp', 40]] : [['careless', 1], ['fair', 4]])) {
    let wins = 0, down = 0, dead = 0; const N = +(process.env.N || 20);
    for (let i = 0; i < N; i++) { const res = play(level, 1000 + i * 7919, tries, rng(i + 1)); if (res.banner) wins++; down += res.down; if (res.cat <= 0) dead++; }
    console.log(`layout ${li + 1} (${layout.length} buildings) ${who.padEnd(8)}: banner ${Math.round(100 * wins / N)}% · avg ${(down / N).toFixed(1)} down · catapult wrecked ${Math.round(100 * dead / N)}%`);
  }
});
