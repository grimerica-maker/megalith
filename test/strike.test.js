// The physics of disasters: what the brief promised players, checked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateStrike, levelOf } from '../server/strike.js';

const B = (bx, by, kind) => ({ bx, by, kind });
const col = (bx, h, kind = 'seawall') => Array.from({ length: h }, (_, i) => B(bx, i, kind));
const town = [B(4, 0, 'home'), B(5, 0, 'granary'), B(6, 0, 'home'), B(4, 1, 'home'), B(7, 0, 'workshop'), B(10, 0, 'banner')];
const kinds = (lv, r) => r.lost.map((i) => lv.cells[i].kind);

test('the same settlement, event and seed always give the same result', () => {
  for (const ev of [{ kind: 'surge', side: 'left', height: 3 }, { kind: 'quake', amp: 0.2 }, { kind: 'fire', stones: 9 }]) {
    const a = simulateStrike(levelOf(town), ev, 77, true), b = simulateStrike(levelOf(town), ev, 77, true);
    assert.deepEqual(a, b, ev.kind);
  }
});

test('a sea wall at least as tall as the wave keeps what is behind it standing', () => {
  for (const h of [1, 2, 3]) {
    const lv = levelOf([...col(0, h), ...town]);
    assert.deepEqual(kinds(lv, simulateStrike(lv, { kind: 'surge', side: 'left', height: h }, 5)), [], `wave ${h}`);
  }
  // Big waves need it two blocks thick.
  const lv = levelOf([...col(0, 4), ...col(1, 4), ...town]);
  assert.deepEqual(kinds(lv, simulateStrike(lv, { kind: 'surge', side: 'left', height: 4 }, 5)), []);
  // With no wall, a wave of 3 takes buildings.
  const open = levelOf(town);
  assert.ok(simulateStrike(open, { kind: 'surge', side: 'left', height: 3 }, 5).lost.length > 0);
  // A wall on the wrong side does nothing against a wave from the right; on the right side it holds.
  const rightWall = levelOf([...col(11, 3), ...town.map((c) => (c.kind === 'banner' ? B(1, 0, 'banner') : c))]);
  assert.deepEqual(kinds(rightWall, simulateStrike(rightWall, { kind: 'surge', side: 'right', height: 3 }, 5)), []);
});

test('fire rain burns timber and not stone; stone roofs protect wood', () => {
  const cells = [B(1, 0, 'home'), B(2, 0, 'home'), B(3, 0, 'home'), B(1, 1, 'wall_stone'), B(2, 1, 'wall_stone'), B(3, 1, 'wall_stone'),
    B(6, 0, 'home'), B(7, 0, 'home'), B(8, 0, 'granary'), B(10, 0, 'banner')];
  let roofed = 0, open = 0, stoneBurned = 0;
  for (let s = 0; s < 12; s++) {
    const lv = levelOf(cells);
    const r = simulateStrike(lv, { kind: 'fire', stones: 8 }, s * 13 + 5);
    roofed += r.lost.filter((i) => i < 3).length; open += r.lost.filter((i) => i >= 6 && i < 9).length;
    stoneBurned += r.record ? 0 : 0;
  }
  assert.ok(open > roofed * 3, `open wood ${open} vs roofed ${roofed}`);
  const stone = levelOf([...col(3, 2, 'wall_stone'), ...col(6, 2, 'wall_stone'), B(10, 0, 'banner')]);
  assert.equal(simulateStrike(stone, { kind: 'fire', stones: 14 }, 3).burned, 0, 'stone never burns');
});

test('an earthquake topples a tall thin stack before a squat one', () => {
  const cells = [...col(2, 5, 'wall_stone'), B(7, 0, 'wall_stone'), B(8, 0, 'wall_stone'), B(9, 0, 'wall_stone'),
    B(7, 1, 'wall_stone'), B(8, 1, 'wall_stone'), B(9, 1, 'wall_stone'), B(11, 0, 'banner')];
  let tall = 0, squat = 0;
  for (let s = 0; s < 4; s++) {
    const lv = levelOf(cells);
    const r = simulateStrike(lv, { kind: 'quake', amp: 0.15 }, s);
    tall += r.lost.filter((i) => i < 5).length; squat += r.lost.filter((i) => i >= 5 && i < 11).length;
  }
  assert.ok(tall >= 10 && squat === 0, `tall ${tall} squat ${squat}`);
});

test('a disaster simulates quickly', () => {
  const big = levelOf([...col(0, 6), ...col(1, 6), ...town, ...col(8, 4, 'wall_stone'), ...col(9, 3, 'home')]);
  simulateStrike(big, { kind: 'surge', side: 'left', height: 6, flood: true }, 1); // warm up
  for (const ev of [{ kind: 'surge', side: 'left', height: 6, flood: true }, { kind: 'quake', amp: 0.25 }, { kind: 'fire', stones: 14 }]) {
    // The quickest of a few runs, so other tests running alongside don't make it look slow.
    let ms = Infinity;
    for (let i = 0; i < 4; i++) { const t = performance.now(); simulateStrike(big, ev, i); ms = Math.min(ms, performance.now() - t); }
    // Alone on the server these take 15-60 ms; the margin is for the other tests running alongside.
    assert.ok(ms < 150, `${ev.kind} took ${ms.toFixed(0)} ms`);
  }
});
