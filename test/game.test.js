import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import * as game from '../server/game.js';
import * as auth from '../server/auth.js';
import { generateIsland, SIZE, TERRAIN } from '../server/world.js';

const HOUR = 3600 * 1000;

function newPlayer(db, email = 'a@example.com', now = Date.now()) {
  const link = auth.createLoginLink(db, email, 'http://x', now);
  const token = new URL(link).searchParams.get('token');
  return auth.redeemLoginToken(db, token, now).playerId;
}

test('island is the same every time and fair to all four Houses', () => {
  const a = generateIsland(), b = generateIsland();
  assert.deepEqual(a, b);
  assert.equal(a.length, SIZE * SIZE);
  const counts = {};
  for (const t of a) {
    if (!TERRAIN[t.terrain].yields) continue;
    counts[t.region] ??= {};
    counts[t.region][t.terrain] = (counts[t.region][t.terrain] || 0) + 1;
  }
  const houses = Object.values(counts);
  assert.equal(houses.length, 4);
  for (const h of houses) assert.deepEqual(h, houses[0]);
});

test('game day turns over at 6 AM Mountain time', () => {
  // Find the minute the game day changes, then check the clock in Edmonton reads 6:00.
  // Done this way so the test holds whatever UTC offset Alberta is on.
  const start = Date.parse('2026-12-11T00:00:00Z');
  const changes = [];
  for (let t = start; t < start + 48 * HOUR; t += 60_000) {
    if (game.gameDay(t) !== game.gameDay(t - 60_000)) changes.push(t);
  }
  assert.equal(changes.length, 2);
  const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Edmonton', hour: '2-digit', minute: '2-digit' });
  for (const t of changes) assert.equal(clock.format(t), '06:00');
});

test('sign-in links work once', () => {
  const db = openDb(':memory:');
  const link = auth.createLoginLink(db, 'b@example.com', 'http://x');
  const token = new URL(link).searchParams.get('token');
  assert.ok(auth.redeemLoginToken(db, token));
  assert.equal(auth.redeemLoginToken(db, token), null);
});

test('three moves a day, then refused until the reset', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-11T18:00:00Z');
  const pid = newPlayer(db, 'c@example.com', now);
  const p = game.joinHouse(db, pid, 'Ilun', 'atlas', now);
  db.prepare('UPDATE players SET stone = 100 WHERE id = ?').run(pid);
  for (let i = 0; i < 3; i++) game.fortify(db, pid, now);
  assert.throws(() => game.fortify(db, pid, now), /No moves left/);
  const tomorrow = Date.parse('2026-12-12T14:00:00Z');
  assert.equal(game.movesLeft(game.settle(db, pid, tomorrow), tomorrow), 3);
  game.fortify(db, pid, tomorrow);
  assert.equal(game.playerView(db, pid, tomorrow).fortify, 4);
  assert.ok(p.plot_x != null);
});

test('villagers gather while you are away', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-11T18:00:00Z');
  const pid = newPlayer(db, 'd@example.com', now);
  game.joinHouse(db, pid, 'Tamsin', 'gadeirus', now);
  const quarry = game.island.find((t) => t.region === 'gadeirus' && t.terrain === 'quarry');
  game.gather(db, pid, quarry.x, quarry.y, 3, now);
  const later = game.playerView(db, pid, now + 10 * HOUR);
  assert.equal(later.resources.stone, 5 + 30);
});

test('cannot gather on another House\'s land, or with more villagers than you have', () => {
  const db = openDb(':memory:');
  const pid = newPlayer(db, 'e@example.com');
  game.joinHouse(db, pid, 'Oren', 'atlas');
  const theirs = game.island.find((t) => t.region === 'mneseus' && t.terrain === 'forest');
  assert.throws(() => game.gather(db, pid, theirs.x, theirs.y, 1), /own House lands/);
  const mine = game.island.find((t) => t.region === 'atlas' && t.terrain === 'forest');
  assert.throws(() => game.gather(db, pid, mine.x, mine.y, 9), /between 1 and 3/);
});

test('each recruit costs more food than the last', () => {
  const db = openDb(':memory:');
  const pid = newPlayer(db, 'f@example.com');
  game.joinHouse(db, pid, 'Sela', 'azaes');
  db.prepare('UPDATE players SET food = 100 WHERE id = ?').run(pid);
  assert.equal(game.recruitCost(3), 10);
  game.recruit(db, pid);
  assert.equal(game.recruitCost(4), 15);
  game.recruit(db, pid);
  const v = game.playerView(db, pid);
  assert.equal(v.villagers, 5);
  assert.equal(v.resources.food, 75);
});

test('plot building costs materials, not moves', () => {
  const db = openDb(':memory:');
  const pid = newPlayer(db, 'g@example.com');
  game.joinHouse(db, pid, 'Bram', 'mneseus');
  game.placeBlock(db, pid, 0, 0, 'stone');
  game.placeBlock(db, pid, 1, 0, 'timber');
  const v = game.playerView(db, pid);
  assert.equal(v.movesLeft, 3);
  assert.equal(v.resources.stone, 3);
  assert.equal(v.blocks.length, 2);
  assert.throws(() => game.placeBlock(db, pid, 0, 0, 'timber'), /Clear that spot/);
  assert.throws(() => game.placeBlock(db, pid, 9, 9, 'stone'), /outside your plot/);
});

test('every player gets their own plot', () => {
  const db = openDb(':memory:');
  const seen = new Set();
  for (let i = 0; i < 20; i++) {
    const pid = newPlayer(db, `p${i}@example.com`);
    const p = game.joinHouse(db, pid, `P${i}`, 'atlas');
    const key = `${p.plot_x},${p.plot_y}`;
    assert.ok(!seen.has(key));
    seen.add(key);
  }
});

import * as tut from '../server/tutorial.js';

test('the prologue only moves on when each step is done', () => {
  const db = openDb(':memory:');
  const pid = newPlayer(db, 'h@example.com');
  game.joinHouse(db, pid, 'Ana', 'atlas');
  tut.advance(db, pid); // sky
  assert.throws(() => tut.advance(db, pid), /Not yet/); // gather not done
  const p = db.prepare('SELECT * FROM players WHERE id = ?').get(pid);
  const q = tut.tutorialQuarry(p);
  game.gather(db, pid, q.x, q.y, 3);
  tut.advance(db, pid); // gather
  tut.advance(db, pid); // moves
  game.placeBlock(db, pid, 0, 0, 'stone');
  tut.advance(db, pid); // build
  game.recruit(db, pid);
  tut.advance(db, pid); // recruit
  assert.throws(() => tut.advance(db, pid, ['the sky', 'return', 'the waters', 'return']), /Look again/);
  tut.advance(db, pid, tut.FIRST_TABLET.answer); // decode
  assert.equal(tut.advance(db, pid), tut.DONE); // farewell
});

test('goals can be claimed once, and only when done', () => {
  const db = openDb(':memory:');
  const pid = newPlayer(db, 'i@example.com');
  game.joinHouse(db, pid, 'Ari', 'azaes');
  assert.throws(() => tut.claimGoal(db, pid, 'fortify1'), /Not done/);
  db.prepare('UPDATE players SET stone = 10 WHERE id = ?').run(pid);
  game.fortify(db, pid);
  tut.claimGoal(db, pid, 'fortify1');
  assert.throws(() => tut.claimGoal(db, pid, 'fortify1'), /Already/);
  const p = db.prepare('SELECT * FROM players WHERE id = ?').get(pid);
  assert.equal(p.timber, 5 + 8);
  assert.ok(tut.goalsView(db, p).find((g) => g.id === 'fortify1').claimed);
});
