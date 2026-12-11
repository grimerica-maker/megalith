import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, migrate } from '../server/db.js';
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
  assert.throws(() => game.gather(db, pid, mine.x, mine.y, 9), /only have 3 free villagers/);
});

test('several crews at once: starting one costs a move, resizing and recalling are free', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-11T18:00:00Z');
  const pid = newPlayer(db, 'crews@example.com', now);
  game.joinHouse(db, pid, 'Vey', 'azaes', now);
  const field = game.island.find((t) => t.region === 'azaes' && t.terrain === 'farm');
  const quarry = game.island.find((t) => t.region === 'azaes' && t.terrain === 'quarry');
  const forest = game.island.find((t) => t.region === 'azaes' && t.terrain === 'forest');
  game.gather(db, pid, field.x, field.y, 2, now);
  game.gather(db, pid, quarry.x, quarry.y, 1, now);
  let v = game.playerView(db, pid, now);
  assert.equal(v.movesLeft, 1);
  assert.equal(v.idle, 0);
  assert.deepEqual(v.income, { food: 2, stone: 1 });
  assert.throws(() => game.gather(db, pid, forest.x, forest.y, 1, now), /already working/);
  game.gather(db, pid, field.x, field.y, 1, now); // shrink the field crew: free
  v = game.playerView(db, pid, now);
  assert.equal(v.movesLeft, 1);
  assert.equal(v.idle, 1);
  const later = game.playerView(db, pid, now + 10 * HOUR);
  assert.equal(later.resources.food, 20 + 10);
  assert.equal(later.resources.stone, 5 + 10);
  game.gather(db, pid, quarry.x, quarry.y, 0, now + 10 * HOUR); // call it home: free
  v = game.playerView(db, pid, now + 10 * HOUR);
  assert.equal(v.crews.length, 1);
  assert.equal(v.idle, 2);
  assert.equal(v.movesLeft, 1);
  assert.throws(() => game.gather(db, pid, quarry.x, quarry.y, 0, now), /Nobody is working/);
});

test('old single gather orders move into crews', () => {
  const db = openDb(':memory:');
  const pid = newPlayer(db, 'old@example.com');
  game.joinHouse(db, pid, 'Ash', 'atlas');
  const q = game.island.find((t) => t.region === 'atlas' && t.terrain === 'quarry');
  db.exec('CREATE TABLE orders (player_id INTEGER PRIMARY KEY, x INTEGER, y INTEGER, villagers INTEGER)');
  db.prepare('INSERT INTO orders VALUES (?, ?, ?, 3)').run(pid, q.x, q.y);
  migrate(db);
  assert.equal(game.playerView(db, pid).crews[0].villagers, 3);
});

test('each recruit costs more food than the last', () => {
  const db = openDb(':memory:');
  const pid = newPlayer(db, 'f@example.com');
  game.joinHouse(db, pid, 'Sela', 'azaes');
  db.prepare('UPDATE players SET food = 100, timber = 10 WHERE id = ?').run(pid);
  game.placeBlock(db, pid, 0, 0, 'home');
  assert.equal(game.recruitCost(3), 10);
  game.recruit(db, pid);
  assert.equal(game.recruitCost(4), 15);
  game.recruit(db, pid);
  const v = game.playerView(db, pid);
  assert.equal(v.villagers, 5);
  assert.equal(v.resources.food, 75);
});

test('settlement building costs materials, not moves, and obeys gravity', () => {
  const db = openDb(':memory:');
  const pid = newPlayer(db, 'g@example.com');
  game.joinHouse(db, pid, 'Bram', 'mneseus');
  game.placeBlock(db, pid, 0, 0, 'wall_stone');
  game.placeBlock(db, pid, 1, 0, 'wall_timber');
  const v = game.playerView(db, pid);
  assert.equal(v.movesLeft, 3);
  assert.equal(v.resources.stone, 2);
  assert.equal(v.blocks.length, 3); // two walls and the banner
  assert.throws(() => game.placeBlock(db, pid, 0, 0, 'wall_timber'), /already there/);
  assert.throws(() => game.placeBlock(db, pid, 3, 2, 'wall_timber'), /something under them/);
  assert.throws(() => game.placeBlock(db, pid, 20, 0, 'wall_stone'), /outside your plot/);
  game.placeBlock(db, pid, 0, 1, 'wall_timber');
  assert.throws(() => game.placeBlock(db, pid, 0, 0, 'clear'), /on top of it/);
  assert.throws(() => game.placeBlock(db, pid, 10, 0, 'clear'), /banner stays/);
});

test('homes house villagers and workshops speed up gathering', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-11T18:00:00Z');
  const pid = newPlayer(db, 'j@example.com', now);
  game.joinHouse(db, pid, 'Kel', 'atlas', now);
  db.prepare('UPDATE players SET food = 500, stone = 100, timber = 100 WHERE id = ?').run(pid);
  game.recruit(db, pid, now); // 4th villager fits the hut
  assert.throws(() => game.recruit(db, pid, now), /Build a home/);
  game.placeBlock(db, pid, 0, 0, 'home', now);
  game.recruit(db, pid, now);
  game.placeBlock(db, pid, 2, 0, 'granary', now);
  game.placeBlock(db, pid, 3, 0, 'workshop', now); // beside the granary: +15%
  const forest = game.island.find((t) => t.region === 'atlas' && t.terrain === 'forest');
  game.gather(db, pid, forest.x, forest.y, 5, now);
  const later = game.playerView(db, pid, now + 10 * HOUR);
  assert.equal(later.resources.timber, Math.floor(100 - 4 - 4 - 3 + 5 * 10 * 1.15));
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
  assert.throws(() => tut.advance(db, pid), /Not yet/); // the banner alone doesn't count
  game.placeBlock(db, pid, 0, 0, 'wall_stone');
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

import * as raid from '../server/raid.js';

function twoRivals(db, now) {
  const a = newPlayer(db, 'att@example.com', now);
  const d = newPlayer(db, 'def@example.com', now);
  game.joinHouse(db, a, 'Attacker', 'atlas', now);
  game.joinHouse(db, d, 'Defender', 'mneseus', now);
  db.prepare('UPDATE players SET stone = 200, timber = 200, food = 100, ore = 10 WHERE id = ?').run(d);
  for (let x = 1; x < 8; x++) game.placeBlock(db, d, x, 0, x % 2 ? 'wall_timber' : 'home', now);
  game.placeBlock(db, d, 0, 0, 'shelter', now);
  return { a, d };
}

test('raids respect shields, Houses and peaceful mode', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-11T18:00:00Z');
  const { a, d } = twoRivals(db, now);
  const P = (id) => db.prepare('SELECT * FROM players WHERE id = ?').get(id);
  assert.match(raid.raidCheck(db, P(a), P(d), now), /shield/);
  const later = now + 15 * 86400000;
  assert.equal(raid.raidCheck(db, P(a), P(d), later), null);
  raid.setPeaceful(db, d, true);
  assert.match(raid.raidCheck(db, P(a), P(d), later), /peaceful/);
  raid.setPeaceful(db, d, false);
  const ally = newPlayer(db, 'ally@example.com', now);
  game.joinHouse(db, ally, 'Ally', 'atlas', now);
  assert.match(raid.raidCheck(db, P(a), P(ally), later), /own House/);
});

test('a raid costs a move, fires five shots, and its damage and loot stick', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-11T18:00:00Z');
  const { a, d } = twoRivals(db, now);
  const t = now + 15 * 86400000;
  const r = raid.start(db, a, d, t);
  assert.equal(game.movesLeft(db.prepare('SELECT * FROM players WHERE id = ?').get(a), t), 2);
  assert.throws(() => raid.start(db, a, d, t), /current raid|already raided/);
  let v;
  for (let i = 0; i < 5; i++) {
    v = raid.shoot(db, r.id, a, 0.3, 0.55);
    if (v.status === 'done') break;
  }
  assert.equal(v.status, 'done');
  assert.ok(v.result.buildingsLost > 0);
  const cells = game.cellsOf(db, d);
  assert.ok(cells.some((c) => c.kind === 'shelter'), 'the shelter can never be destroyed');
  assert.ok(cells.some((c) => c.kind === 'banner'), 'the banner is raised again');
  const att = db.prepare('SELECT * FROM players WHERE id = ?').get(a);
  assert.ok(att.timber > 5 || att.stone > 5, 'the attacker took loot');
  // The same shots replay to the same result.
  const again = raid.view(db, r.id, d, true);
  assert.deepEqual(again.destroyed.length, v.destroyed.length);
  assert.equal(again.records.length, v.shotsFired);
});
