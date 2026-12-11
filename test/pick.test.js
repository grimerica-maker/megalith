import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickTile, TW, TH } from '../public/pick.js';

// The centre of a tile's top face, in world coordinates, for a tile of height h.
const centre = (x, y, h) => [(x - y) * TW / 2, (x + y) * TH / 2 - h + TH / 2];

test('flat ground: the centre and the corners of each tile pick that tile', () => {
  const flat = () => 0;
  for (const [x, y] of [[0, 0], [5, 9], [20, 20], [40, 3]]) {
    const [cx, cy] = centre(x, y, 0);
    assert.deepEqual(pickTile(cx, cy, 64, flat), { x, y });
    assert.deepEqual(pickTile(cx + TW / 2 - 3, cy, 64, flat), { x, y });
    assert.deepEqual(pickTile(cx, cy + TH / 2 - 2, 64, flat), { x, y });
  }
});

test('raised tiles: tapping the top face picks that tile, not the one behind it', () => {
  const H = { '10,10': 12, '11,10': 7, '10,11': 4 };
  const h = (x, y) => H[`${x},${y}`] || 0;
  for (const [x, y] of [[10, 10], [11, 10], [10, 11]]) {
    const [cx, cy] = centre(x, y, h(x, y));
    assert.deepEqual(pickTile(cx, cy, 64, h), { x, y }, `centre of ${x},${y}`);
    assert.deepEqual(pickTile(cx, cy - TH / 2 + 2, 64, h), { x, y }, `back corner of ${x},${y}`);
  }
});

test('the earth side of a raised tile picks that tile', () => {
  const h = (x, y) => (x === 20 && y === 20 ? 12 : 0);
  const [cx, cy] = centre(20, 20, 12);
  // Just below the front corner of the top face, on the cliff.
  assert.deepEqual(pickTile(cx, cy + TH / 2 + 4, 64, h), { x: 20, y: 20 });
});

test('a hut standing on a tile is picked by its roof', () => {
  const flat = () => 0;
  const [cx, cy] = centre(30, 30, 0);
  const roof = [cx, cy - TH / 2 - 12]; // well above the tile, over the tile behind
  assert.notDeepEqual(pickTile(roof[0], roof[1], 64, flat), { x: 30, y: 30 });
  assert.deepEqual(pickTile(roof[0], roof[1], 64, flat, [{ x: 30, y: 30, kind: 'plot' }]), { x: 30, y: 30 });
});

test('outside the island picks nothing', () => {
  assert.equal(pickTile(0, -200, 64, () => 0), null);
});
