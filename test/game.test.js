import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, migrate } from '../server/db.js';
import * as game from '../server/game.js';
import * as auth from '../server/auth.js';
import { generateIsland, SIZE, TERRAIN } from '../server/world.js';

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;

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
  db.prepare('UPDATE players SET stone = 100, timber = 100, food = 100 WHERE id = ?').run(pid);
  for (let i = 0; i < 3; i++) game.haul(db, pid, now);
  assert.throws(() => game.haul(db, pid, now), /No moves left/);
  game.fortify(db, pid, now); // the sea wall is building, so it costs no move
  const tomorrow = Date.parse('2026-12-12T14:00:00Z');
  assert.equal(game.movesLeft(game.settle(db, pid, tomorrow), tomorrow), 3);
  game.fortify(db, pid, tomorrow);
  assert.equal(game.playerView(db, pid, tomorrow).fortify, 2);
  assert.ok(p.plot_x != null);
});

test('unused moves are saved, up to 6, so missing a day costs nothing', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-11T18:00:00Z');
  const pid = newPlayer(db, 'bank@example.com', now);
  game.joinHouse(db, pid, 'Banker', 'atlas', now);
  db.prepare('UPDATE players SET stone = 500, timber = 500, food = 500 WHERE id = ?').run(pid);
  game.haul(db, pid, now); // 2 left today
  const day2 = Date.parse('2026-12-12T18:00:00Z');
  assert.equal(game.movesLeft(game.settle(db, pid, day2), day2), 5, '2 saved + 3 new');
  for (let i = 0; i < 5; i++) game.haul(db, pid, day2);
  assert.throws(() => game.haul(db, pid, day2), /No moves left/);
  const day5 = Date.parse('2026-12-15T18:00:00Z'); // away for days: capped at 6
  assert.equal(game.movesLeft(game.settle(db, pid, day5), day5), 6);
  game.haul(db, pid, day5);
  assert.equal(game.playerView(db, pid, day5).movesLeft, 5);
  assert.equal(game.playerView(db, pid, day5).movesMax, 6);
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
  assert.equal(later.resources.food, 20 + 10 - 2, 'ten hours in the field, less what three villagers ate (1 a day each)');
  assert.equal(later.resources.stone, 5 + 10);
  game.gather(db, pid, quarry.x, quarry.y, 0, now + 10 * HOUR); // call it home: free
  v = game.playerView(db, pid, now + 10 * HOUR);
  assert.equal(v.crews.filter((c) => c.villagers > 0).length, 1);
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
  assert.equal(game.recruitCost(4), 13);
  game.recruit(db, pid);
  const v = game.playerView(db, pid);
  assert.equal(v.villagers, 5);
  // A villager that costs more than the stores can hold: the refusal says to build a granary.
  db.prepare('UPDATE players SET villagers = 14, food = 140, timber = 100, stone = 100 WHERE id = ?').run(pid);
  for (let x = 1; x < 6; x++) game.placeBlock(db, pid, x, 0, 'home');
  assert.ok(game.recruitCost(14) > 150);
  assert.throws(() => game.recruit(db, pid), /stores only hold 150\. Build a granary/);
  assert.ok(v.resources.food === 77 || v.resources.food === 76, String(v.resources.food)); // 100 - 10 - 13, less a crumb eaten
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

test('a building cleared within five minutes gives everything back; later, nothing', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-11T18:00:00Z');
  const pid = newPlayer(db, 'u@example.com', now);
  game.joinHouse(db, pid, 'Una', 'atlas', now);
  db.prepare('UPDATE players SET stone = 50, timber = 50 WHERE id = ?').run(pid);
  game.placeBlock(db, pid, 0, 0, 'tower', now);
  game.placeBlock(db, pid, 0, 0, 'clear', now + 60000);
  let v = game.playerView(db, pid, now + 60000);
  assert.equal(v.resources.stone, 50);
  assert.equal(v.resources.timber, 50);
  game.placeBlock(db, pid, 0, 0, 'tower', now + 70000);
  game.placeBlock(db, pid, 0, 0, 'clear', now + 70000 + game.UNDO_MS + 1);
  v = game.playerView(db, pid, now + 70000 + game.UNDO_MS + 1);
  assert.equal(v.resources.stone, 44);
  assert.equal(v.resources.timber, 48);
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
  db.prepare('UPDATE players SET timber = 300, food = 300 WHERE id = ?').run(a); // enough to mount raids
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
  const balance = () => game.movesLeft(game.getPlayer(db, a), t);
  assert.equal(balance(), 6, 'the untouched first day banked while waiting out the shield');
  const r = raid.start(db, a, d, t);
  assert.equal(balance(), 5, 'the raid spent exactly one move');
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

import * as season from '../server/season.js';
import * as myths from '../server/myths.js';
import * as daily from '../server/daily.js';
import * as priesthood from '../server/priesthood.js';

test('the season clock: a disaster every seventh dawn, on one or two Houses, never too many on one', () => {
  assert.equal(season.seasonDay('2026-12-07'), 1);
  assert.equal(season.disastersBy(7), 0);
  assert.equal(season.disastersBy(8), 1);
  const d1 = season.disaster(1);
  assert.ok(d1.houses.length === 1 || d1.houses.length === 2);
  assert.equal(d1.kind, 'surge');
  // No House takes more than half of a season's disasters, in the long season or on a short board.
  for (const cal of [season.ISLAND, season.makeCalendar({ start: '2026-12-07', days: 28, every: 4, seed: 99 }), season.makeCalendar({ start: '2026-12-07', days: 28, every: 4, seed: 12345 })]) {
    const hits = {};
    let regular = 0;
    for (let k = 1; k <= cal.perSeason; k++) {
      const d = cal.disaster(k);
      if (d.cataclysm) { assert.equal(d.houses.length, 4, 'a cataclysm falls on every House'); continue; }
      regular++;
      for (const h of d.houses) hits[h] = (hits[h] || 0) + 1;
    }
    assert.ok(Math.max(...Object.values(hits)) <= Math.ceil(regular / 2), JSON.stringify(hits));
    assert.deepEqual(cal.cataclysmDays, [0.25, 0.5, 0.75].map((q) => Math.round(cal.days * q)));
    const days = Array.from({ length: cal.perSeason }, (_, i) => cal.disaster(i + 1));
    for (const c of days.filter((d) => d.cataclysm)) assert.ok(!days.some((d) => !d.cataclysm && Math.abs(d.day - c.day) <= 1), 'no disaster the day either side');
  }
  const board = season.makeCalendar({ start: '2026-12-07', days: 28, every: 3, seed: 5 });
  assert.deepEqual(Array.from({ length: board.perSeason }, (_, i) => board.disaster(i + 1)).filter((d) => d.cataclysm).map((d) => d.day), [7, 14, 21]);
  assert.deepEqual(d1.strength, { height: 1 }, 'the first wave of a season is small');
  assert.ok(season.disaster(10).strength.height > d1.strength.height, 'and they grow as the Dragon nears');
  assert.deepEqual(season.disaster(1), d1, 'the same for everyone');
  const v = season.dragonView('2026-12-10', false);
  assert.equal(v.day, 4);
  assert.equal(v.next.inDays, 4);
  assert.equal(v.next.houses, null, 'only an observatory shows where it lands');
  assert.deepEqual(season.dragonView('2026-12-10', true).next.houses, d1.houses);
});

test('a storm surge strikes the real settlement: the unwalled lose buildings, a wall as tall as the wave holds', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2027-01-31T18:00:00Z'); // season day 56, the day before the third-week surge... of week 8
  const dis = season.disaster(8);
  assert.equal(dis.kind, 'surge'); assert.equal(dis.strength.height, 3);
  const house = dis.houses[0];
  const weak = newPlayer(db, 'weak@example.com', now);
  const strong = newPlayer(db, 'strong@example.com', now);
  game.joinHouse(db, weak, 'Weak', house, now);
  game.joinHouse(db, strong, 'Strong', house, now);
  for (const id of [weak, strong]) {
    db.prepare('UPDATE players SET stone = 200, timber = 100, food = 100, walls_moved = 1 WHERE id = ?').run(id);
    for (const [x, y] of [[3, 0], [4, 0], [3, 1], [5, 0]]) game.placeBlock(db, id, x, y, 'home', now);
  }
  for (let i = 0; i < 3; i++) game.fortify(db, strong, now);
  assert.equal(game.playerView(db, strong, now).seaWall.height, 3);
  const after = Date.parse('2027-02-01T15:00:00Z'); // day 57, after the surge
  const w = game.playerView(db, weak, after), s = game.playerView(db, strong, after);
  assert.ok(w.blocks.filter((b) => b.kind === 'home').length < 4, 'the unwalled settlement lost homes');
  assert.equal(s.blocks.filter((b) => b.kind === 'home').length, 4, 'behind a wall as tall as the wave, nothing was lost');
  assert.ok(w.blocks.some((b) => b.kind === 'banner'), 'the banner never falls to a disaster');
  const line = w.report.find((e) => /\[strike:\d+\]/.test(e.text));
  assert.ok(line && /wave 3 blocks high/.test(line.text), 'the report says what came and links a replay');
  assert.ok(w.resources.food >= game.START_STOCK.food, 'never below the starting stores');
  // The replay re-runs the same physics: the same buildings fall.
  const id = Number(line.text.match(/\[strike:(\d+)\]/)[1]);
  const rp = game.strikeReplay(db, weak, id);
  assert.equal(rp.lostKinds.filter((k) => k === 'home').length, 4 - w.blocks.filter((b) => b.kind === 'home').length);
  assert.ok(rp.record.frames.length > 20 && rp.record.frames.some((f) => f[3] && f[3].w));
  assert.throws(() => game.strikeReplay(db, strong, id), /isn't yours/);
  const again = game.playerView(db, weak, after + 3600000);
  assert.equal(again.blocks.length, w.blocks.length, 'a disaster only strikes once');
});

test('test my defences: a rehearsal of the next disaster shows the same result as the real thing and changes nothing', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2027-01-31T18:00:00Z');
  const house = season.disaster(8).houses[0];
  const pid = newPlayer(db, 'reh@example.com', now);
  game.joinHouse(db, pid, 'Reh', house, now);
  db.prepare('UPDATE players SET stone = 200, timber = 100, food = 100, walls_moved = 1 WHERE id = ?').run(pid);
  for (const [x, y] of [[3, 0], [4, 0], [3, 1]]) game.placeBlock(db, pid, x, y, 'home', now);
  const r = game.rehearse(db, pid, now);
  assert.equal(r.event.kind, 'surge'); assert.equal(r.event.height, 3);
  assert.ok(r.rehearsal && r.record.frames.length > 0);
  assert.equal(game.playerView(db, pid, now).blocks.length, 4, 'a rehearsal changes nothing');
  const after = game.playerView(db, pid, Date.parse('2027-02-01T15:00:00Z'));
  assert.equal(4 - after.blocks.length, r.lost.length, 'what the rehearsal showed is what happened');
});

test('old counted sea walls become real stone on the sea side, with anything that does not fit given back', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-11T18:00:00Z');
  const pid = newPlayer(db, 'old@example.com', now);
  game.joinHouse(db, pid, 'Old', 'atlas', now);
  db.prepare('UPDATE players SET fortify = 28, stone = 0, walls_moved = 0 WHERE id = ?').run(pid);
  const v = game.playerView(db, pid, now);
  assert.equal(v.blocks.filter((b) => b.kind === 'seawall').length, 24, 'three full columns');
  assert.equal(v.seaWall.height, 8); assert.equal(v.seaWall.thick, 3);
  assert.equal(v.resources.stone, 12, 'the 4 that did not fit came back as stone');
  assert.ok(v.report.some((e) => /real stone on the sea side/.test(e.text)));
  assert.equal(game.playerView(db, pid, now + 1000).blocks.filter((b) => b.kind === 'seawall').length, 24, 'only once');
});

test('daily myth: one a day, rewards shrink with wrong tries, answer shown after three', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-11T18:00:00Z');
  const pid = newPlayer(db, 'myth@example.com', now);
  game.joinHouse(db, pid, 'Reader', 'atlas', now);
  const today = daily.todayView(db, pid, now);
  assert.equal(today.done, false);
  assert.equal(today.myth.answer, undefined, 'the answer is never sent early');
  const m = myths.MYTHS.find((x) => x.id === today.myth.id);
  const wrong = m.kind === 'glyphs' ? m.answer.slice().reverse() : (m.answer + 1) % m.options.length;
  const right = m.kind === 'glyphs' ? m.answer : m.answer;
  const before = game.playerView(db, pid, now).resources.stone;
  assert.equal(daily.answer(db, pid, wrong, now).right, false);
  const r = daily.answer(db, pid, right, now);
  assert.equal(r.right, true);
  assert.equal(r.done, true);
  assert.equal(game.playerView(db, pid, now).resources.stone, before + 3); // 60% of 6 after one miss
  assert.throws(() => daily.answer(db, pid, right, now), /finished today/);
  assert.ok(daily.loreOf(db, pid).some((l) => l.title === m.title));
  // Tomorrow is a different myth.
  assert.notEqual(daily.todayView(db, pid, now + 86400000).myth.id, today.myth.id);
});

test('every myth can be answered from what is on screen', () => {
  for (const m of myths.MYTHS) {
    if (m.kind === 'glyphs') {
      const words = m.lexicon.map((l) => l.word);
      for (const a of m.answer) assert.ok(words.includes(a), `${m.id}: ${a} is in the list`);
    } else {
      assert.ok(m.answer >= 0 && m.answer < m.options.length, m.id);
    }
  }
});

test('Priesthood strongholds: four of them, raidable by anyone, rebuilt daily, secrets when the banner falls', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-11T18:00:00Z');
  priesthood.ensureStrongholds(db, now);
  priesthood.ensureStrongholds(db, now);
  const npcs = db.prepare('SELECT * FROM players WHERE npc = 1').all();
  assert.equal(npcs.length, 4);
  const pid = newPlayer(db, 'solo@example.com', now);
  game.joinHouse(db, pid, 'Solo', 'atlas', now);
  raid.setPeaceful(db, pid, true);
  db.prepare('UPDATE players SET timber = 100, food = 100 WHERE id = ?').run(pid);
  const P = (id) => db.prepare('SELECT * FROM players WHERE id = ?').get(id);
  assert.equal(raid.raidCheck(db, P(pid), npcs[0], now), null, 'peaceful players and new players can still storm the Priesthood');
  const r = raid.start(db, pid, npcs[0].id, now);
  assert.ok(r.level.cells.length > 10);
  // Aim at the banner side with bolts and boulders until the raid ends.
  let v;
  for (let i = 0; i < 5; i++) { v = raid.shoot(db, r.id, pid, 0.25, 0.7); if (v.status === 'done') break; }
  assert.equal(v.status, 'done');
  assert.match(raid.raidCheck(db, P(pid), P(npcs[0].id), now), /already stormed/);
  // Next dawn it stands again.
  priesthood.restore(db, npcs[0].id, now + 86400000);
  assert.equal(game.cellsOf(db, npcs[0].id).length, priesthood.layoutFor(now + 86400000).length + 1);
  // If the banner fell, a secret went into the Codex; if not, nothing did.
  const lore = daily.loreOf(db, pid).filter((l) => l.sealed);
  assert.equal(lore.length, v.result.bannerDown ? 1 : 0);
  if (v.result.bannerDown) assert.equal(v.result.secret.title, priesthood.SECRETS[0].title);
});

test('the Priesthood cannot be signed into', () => {
  const db = openDb(':memory:');
  priesthood.ensureStrongholds(db);
  const link = auth.createLoginLink(db, 'priesthood-atlas@npc.megalith', 'http://x');
  assert.equal(auth.redeemLoginToken(db, new URL(link).searchParams.get('token')), null);
});

import * as works from '../server/works.js';

test('megaliths: hauling costs a move and materials, stages give the whole House bonuses', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-11T18:00:00Z');
  const a = newPlayer(db, 'haul-a@example.com', now);
  const b = newPlayer(db, 'haul-b@example.com', now);
  game.joinHouse(db, a, 'Hauler', 'gadeirus', now);
  game.joinHouse(db, b, 'Friend', 'gadeirus', now);
  assert.throws(() => game.haul(db, a, now), /takes 10 stone, 10 timber and 10 food/);
  db.prepare('UPDATE players SET stone = 1000, timber = 1000, food = 1000 WHERE id = ?').run(a);
  game.haul(db, a, now);
  let v = game.playerView(db, a, now);
  assert.equal(v.movesLeft, 2);
  assert.equal(v.resources.stone, 990); assert.equal(v.resources.timber, 990);
  assert.equal(v.work.stones, 1);
  // Reach the foundation (8) and the ring (20): a few days of hauling.
  db.prepare('UPDATE players SET hauled = 19 WHERE id = ?').run(a);
  const tomorrow = now + 86400000;
  game.haul(db, a, tomorrow);
  v = game.playerView(db, b, tomorrow);
  assert.equal(v.work.stage, 2);
  assert.equal(v.waveCut, 1, 'the ring breaks every wave on the House\'s lands one block lower');
  assert.ok(v.report.some((e) => /stone ring/.test(e.text)), 'the whole House hears about it');
  const site = works.SITES.gadeirus;
  assert.ok(!db.prepare('SELECT 1 FROM players WHERE plot_x = ? AND plot_y = ?').get(site.x, site.y), 'nobody is housed on the site');
});

test('the four megalith sites sit symmetrically, one in each House\'s lands', () => {
  for (const [house, s] of Object.entries(works.SITES)) {
    const t = game.island[s.y * 64 + s.x];
    assert.equal(t.region, house);
    assert.notEqual(t.terrain, 'water');
  }
});

import * as expeditions from '../server/expeditions.js';

test('the Drowned Temple can be solved, costs one move to start, and pays once', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-11T18:00:00Z');
  const pid = newPlayer(db, 'explorer@example.com', now);
  game.joinHouse(db, pid, 'Explorer', 'mneseus', now);
  const id = 'drowned-temple';
  const A = (prop, item) => expeditions.act(db, pid, id, prop, item, now);
  assert.throws(() => A('torch'), /Set out/);
  let v = expeditions.open(db, pid, id, now);
  assert.equal(v.scene, 'gate');
  assert.equal(v.dark, true);
  assert.equal(game.playerView(db, pid, now).movesLeft, 2);
  expeditions.open(db, pid, id, now);
  assert.equal(game.playerView(db, pid, now).movesLeft, 2, 'coming back in is free');
  assert.match(A('alcove').message, /Too dark/);
  assert.match(A('door').message, /star/);
  A('torch'); A('statue');
  assert.match(A('alcove', 'torch').message, /not lit/);
  A('brazier', 'torch');
  v = A('alcove');
  assert.ok(v.items.some((i) => i.id === 'key'));
  A('door', 'key');
  v = A('door');
  assert.equal(v.scene, 'hall');
  assert.match(A('chest').message, /deep water/);
  assert.match(A('stairs').message, /under the water/);
  A('wheel', 'oil');
  A('chest');
  v = A('stairs');
  assert.equal(v.scene, 'chamber');
  assert.match(A('lever').message, /Nothing happens/);
  A('dial', 'disc');
  assert.match(A('lever').message, /Bull/);
  A('dial'); A('dial'); // Bull -> Scorpion -> Lion
  assert.match(A('lever').message, /niche opens/);
  const stoneBefore = game.playerView(db, pid, now).resources.stone;
  v = A('tablet');
  assert.equal(v.done, true);
  assert.equal(game.playerView(db, pid, now).resources.stone, stoneBefore + 15);
  assert.ok(daily.loreOf(db, pid).some((l) => l.title === 'The Star Chamber'));
  assert.equal(expeditions.statusFor(db, pid)[0].status, 'done');
  assert.match(A('tablet').message, /already been/);
  assert.equal(game.playerView(db, pid, now).resources.stone, stoneBefore + 15, 'paid once');
});

test('expedition entrances do not collide with plots, strongholds or megaliths', () => {
  const sites = expeditions.allSites();
  assert.equal(sites.length, 4 * Object.keys(expeditions.EXPEDITIONS).length);
  assert.equal(new Set(sites.map((s) => `${s.x},${s.y}`)).size, sites.length, 'no two entrances share a tile');
  for (const s of sites) {
    assert.equal(game.island[s.y * 64 + s.x].region, s.house);
    assert.ok(!works.isSite(s.x, s.y));
  }
});

test('the Scribe\'s Cave: combine items, read the ceiling, press the stars in order', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-11T18:00:00Z');
  const pid = newPlayer(db, 'climber@example.com', now);
  game.joinHouse(db, pid, 'Climber', 'azaes', now);
  const id = 'scribes-cave';
  const A = (prop, item) => expeditions.act(db, pid, id, prop, item, now);
  let v = expeditions.open(db, pid, id, now);
  assert.equal(v.bg, 'cliff');
  A('rope'); A('jar');
  assert.match(A('ladder', 'rope').message, /Nothing for it to catch/);
  assert.match(A('bag:hook', 'rope').message, /knot/);
  v = A('ladder', 'grapnel');
  assert.match(v.message, /rattling down/);
  v = A('ladder');
  assert.equal(v.scene, 'mouth');
  assert.equal(v.dark, true);
  assert.match(A('ceiling').message, /too dim/);
  A('mirror'); A('stand', 'mirror');
  v = A('ceiling');
  assert.match(v.message, /five stars/);
  assert.deepEqual(v.stars.order, expeditions.STAR_LAYOUT.order);
  // A wrong press resets; the right order opens the door.
  const order = expeditions.STAR_LAYOUT.order;
  A(`star${order[0]}`);
  assert.match(A(`star${order[2]}`).message, /Wrong order/);
  for (const i of order) v = A(`star${i}`);
  assert.match(v.message, /rolls aside/);
  // Take the mirror back off its stand: it's needed in the last room.
  A('stand');
  v = A('door');
  assert.equal(v.scene, 'library');
  assert.match(A('jar').message, /hard as stone/);
  A('jar', 'mirror');
  v = A('jar');
  assert.equal(v.done, true);
  assert.ok(daily.loreOf(db, pid).some((l) => l.title === 'The Scribe\'s Book'));
  assert.equal(game.playerView(db, pid, now).movesLeft, 2, 'only setting out cost a move');
});

test('the Gather sheet: pick a resource and a number, no map hunting', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-11T18:00:00Z');
  const pid = newPlayer(db, 'sheet@example.com', now);
  game.joinHouse(db, pid, 'Sheet', 'gadeirus', now);
  game.gatherResource(db, pid, 'stone', 2, now);
  let v = game.playerView(db, pid, now);
  assert.equal(v.crews.length, 1);
  assert.equal(v.crews[0].res, 'stone');
  assert.equal(game.island[v.crews[0].y * 64 + v.crews[0].x].region, 'gadeirus');
  assert.equal(v.movesLeft, 2);
  game.gatherResource(db, pid, 'stone', 3, now); // more on the same crew: free
  game.gatherResource(db, pid, 'stone', 1, now);
  game.gatherResource(db, pid, 'food', 2, now); // a second resource: 1 move
  v = game.playerView(db, pid, now);
  assert.equal(v.movesLeft, 1);
  assert.deepEqual(v.income, { stone: 1, food: 3 }); // a new food crew goes to riverside fields: 2 villagers × 1.5
  assert.ok(v.crews.find((c) => c.res === 'food').river);
  game.gatherResource(db, pid, 'food', 0, now);
  assert.equal(game.playerView(db, pid, now).crews.filter((c) => c.villagers > 0).length, 1);
  // The emptied site stays: sending people back is free, even with no moves left.
  game.gatherResource(db, pid, 'timber', 1, now); // last move
  assert.equal(game.playerView(db, pid, now).movesLeft, 0);
  game.gatherResource(db, pid, 'timber', 0, now);
  game.gatherResource(db, pid, 'food', 2, now);
  assert.deepEqual(game.playerView(db, pid, now).income, { stone: 1, food: 3 });
});

test('new players start with stone, timber and food crews, free', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-11T18:00:00Z');
  const pid = newPlayer(db, 'starter@example.com', now);
  game.joinHouse(db, pid, 'Starter', 'atlas', now);
  game.starterCrews(db, pid, now);
  const v = game.playerView(db, pid, now);
  assert.equal(v.idle, 0);
  assert.deepEqual(v.income, { stone: 1, timber: 1, food: 1.5 }); // the starter field is beside a river
  assert.equal(v.resources.timber, 15, 'with timber enough for a first haul or raid');
  assert.equal(v.movesLeft, 3);
  game.starterCrews(db, pid, now); // never twice
  assert.equal(game.playerView(db, pid, now).crews.length, 3);
  assert.equal(game.playerView(db, pid, now).resources.timber, 15);
});

test('season clock across seasons: 11 disasters a season, the Flood on day 85', () => {
  assert.equal(season.disasterDay(1), 8);
  assert.equal(season.disasterDay(11), 78);
  assert.equal(season.disasterDay(12), 84 + 8, 'season 2 starts its own count');
  assert.deepEqual(season.disaster(12).strength, { height: 1 }, 'the disasters start small again each season');
  assert.equal(season.floodsBy(84), 0);
  assert.equal(season.floodsBy(85), 1);
  const v = season.dragonView('2027-02-28', false); // day 84
  assert.equal(v.floodIn, 1);
  assert.equal(v.next, null);
  const v2 = season.dragonView('2027-03-01', false); // day 85 = season 2, day 1
  assert.equal(v2.season, 2);
  assert.equal(v2.day, 1);
});

test('the Great Flood: a prepared settlement comes through, an unprepared one is washed away, ruins carry over', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-11T18:00:00Z');
  const ready = newPlayer(db, 'ready@example.com', now);
  const careless = newPlayer(db, 'careless@example.com', now);
  game.joinHouse(db, ready, 'Ready', 'atlas', now);
  game.joinHouse(db, careless, 'Careless', 'gadeirus', now);
  for (const id of [ready, careless]) {
    db.prepare('UPDATE players SET stone = 500, timber = 500, food = 300, ore = 20 WHERE id = ?').run(id);
    game.placeBlock(db, id, 4, 0, 'home', now);
    game.placeBlock(db, id, 5, 0, 'home', now);
  }
  game.placeBlock(db, ready, 6, 0, 'shelter', now);
  game.placeBlock(db, ready, 7, 0, 'vault', now);
  db.prepare('UPDATE players SET hauled = 200 WHERE id = ?').run(ready);
  for (let i = 0; i < 10; i++) game.fortify(db, ready, now); // the stone ring makes the Flood 5 high: a wall 5 high and 2 thick
  // Skip the weekly disasters for this test: mark them all seen.
  db.prepare('UPDATE players SET disasters_seen = 11').run();
  const after = Date.parse('2027-03-01T15:00:00Z'); // dawn of day 85
  const r = game.playerView(db, ready, after), c = game.playerView(db, careless, after);
  const fr = game.floodView(db, ready), fc = game.floodView(db, careless);
  assert.equal(fr.season, 1);
  assert.ok(fr.score > fc.score);
  assert.equal(fr.tier.id, 'unbroken', 'the wall held, nothing fell, shelter and vault');
  assert.equal(fr.survival.wallHeld, true); assert.equal(fr.survival.lost, 0);
  assert.equal(fc.tier.id, 'lost');
  assert.ok(r.blocks.filter((b) => b.kind === 'home').length === 2 && r.blocks.filter((b) => b.kind === 'seawall').length === 10, 'what stood still stands');
  assert.equal(r.fortify, 5, 'the wall that held still stands');
  assert.equal(r.hauled, 0);
  assert.ok(r.blocks.some((b) => b.kind === 'shelter') && r.blocks.some((b) => b.kind === 'vault'));
  assert.ok(c.blocks.every((b) => ['ruin', 'banner'].includes(b.kind)), 'the careless settlement is all ruins');
  assert.ok(c.resources.stone < 50);
  assert.ok(c.villagers >= 3);
  assert.equal(fr.houses.length, 2);
  // Clearing a ruin gives stone back.
  const ruin = c.blocks.find((b) => b.kind === 'ruin' && !c.blocks.some((u) => u.bx === b.bx && u.by === b.by + 1));
  const before = c.resources.stone;
  game.placeBlock(db, careless, ruin.bx, ruin.by, 'clear', after);
  assert.equal(game.playerView(db, careless, after).resources.stone, before + 3);
  assert.throws(() => game.placeBlock(db, careless, 5, 0, 'ruin', after), /can't build/);
  // The flood only happens once, and the screen goes away when seen.
  game.playerView(db, careless, after + 3600000);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM season_results').get().n, 2);
  game.floodSeen(db, careless);
  assert.equal(game.floodView(db, careless), null);
});

import * as chat from '../server/chat.js';

test('House chat: only your House reads it, with limits and reports', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-11T18:00:00Z');
  const ids = ['a', 'b', 'c', 'd', 'e'].map((x) => newPlayer(db, `chat-${x}@example.com`, now));
  ids.forEach((id, i) => game.joinHouse(db, id, `Chatter${i}`, i < 4 ? 'atlas' : 'azaes', now));
  const m = chat.post(db, ids[0], '  Hello   House  ', now);
  assert.equal(m.text, 'Hello House');
  assert.throws(() => chat.post(db, ids[0], 'again', now + 1000), /Slow down/);
  assert.throws(() => chat.post(db, ids[1], 'x'.repeat(300), now), /under 280/);
  assert.throws(() => chat.post(db, ids[1], '   ', now), /Write something/);
  assert.equal(chat.list(db, 'atlas').length, 1);
  assert.equal(chat.list(db, 'azaes').length, 0, 'other Houses cannot read it');
  assert.throws(() => chat.report(db, ids[4], m.id, now), /No such message/);
  assert.throws(() => chat.report(db, ids[0], m.id, now), /own message/);
  chat.report(db, ids[1], m.id, now); chat.report(db, ids[2], m.id, now);
  assert.equal(chat.list(db, 'atlas').length, 1);
  assert.equal(chat.report(db, ids[3], m.id, now).hidden, true);
  assert.equal(chat.list(db, 'atlas').length, 0, 'three reports hide it');
  db.prepare('UPDATE players SET chat_banned = 1 WHERE id = ?').run(ids[1]);
  assert.throws(() => chat.post(db, ids[1], 'hi', now + 10000), /switched off/);
});

import * as admin from '../server/admin.js';

test('admin: only listed emails, stats add up', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-11T18:00:00Z');
  const boss = newPlayer(db, 'Boss@Example.com', now);
  const other = newPlayer(db, 'other@example.com', now);
  game.joinHouse(db, boss, 'Boss', 'atlas', now);
  process.env.ADMIN_EMAILS = 'boss@example.com, someone@else.com';
  assert.equal(admin.isAdmin(db, boss), true);
  assert.equal(admin.isAdmin(db, other), false);
  delete process.env.ADMIN_EMAILS;
  assert.equal(admin.isAdmin(db, boss), false, 'nobody is admin unless listed');
  const s = admin.stats(db, now);
  assert.equal(s.totals.players, 2);
  assert.equal(s.totals.joined, 1);
  assert.equal(s.days.length, 14);
  assert.equal(s.funnel[0].reached, 2);
  assert.equal(s.houses.length, 4);
});

test('the Watchers\' Hill: night sighting, digging, and four measures of water', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-11T18:00:00Z');
  const pid = newPlayer(db, 'watcher@example.com', now);
  game.joinHouse(db, pid, 'Watcher', 'gadeirus', now);
  const id = 'watchers-hill';
  const A = (prop, item) => expeditions.act(db, pid, id, prop, item, now);
  let v = expeditions.open(db, pid, id, now);
  assert.equal(v.bg, 'hill');
  assert.equal(v.env.night, false);
  assert.match(A('sight').message, /empty daytime sky/);
  v = A('fire');
  assert.equal(v.env.night, true);
  assert.match(A('sight').message, /third stone/);
  A('cairn');
  assert.match(A('stone2', 'stick').message, /Only earth/);
  A('stone3', 'stick');
  v = A('steps');
  assert.equal(v.scene, 'well');
  A('jars');
  // Too much: 5 into the basin overflows and drains.
  A('spring', 'jar5');
  assert.match(A('basin', 'jar5').message, /Too much/);
  // Fill 3, pour into 5; fill 3, top up 5 (leaves 1 in the small jar); 1 into the basin; then 3 more.
  A('spring', 'jar3'); A('bag:jar5', 'jar3');
  A('spring', 'jar3'); v = A('bag:jar5', 'jar3');
  assert.equal(v.items.find((i) => i.id === 'jar3').label, 'Small jar: 1 of 3');
  A('basin', 'jar3');
  A('spring', 'jar3');
  v = A('basin', 'jar3');
  assert.match(v.message, /exactly on the line/);
  v = A('door');
  assert.equal(v.scene, 'vault');
  v = A('star');
  assert.equal(v.done, true);
  assert.ok(daily.loreOf(db, pid).some((l) => l.title === 'The Star Stone'));
});

import * as reminders from '../server/reminders.js';

test('daily reminders: opt-in, once a day after the reset, never if already played, unsubscribe works', async () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-11T18:00:00Z');
  const a = newPlayer(db, 'remind@example.com', now);
  const b = newPlayer(db, 'quiet@example.com', now);
  game.joinHouse(db, a, 'Reminded', 'atlas', now);
  game.joinHouse(db, b, 'Quiet', 'azaes', now);
  assert.equal(reminders.due(db, now).length, 0, 'nobody is emailed unless they ask');
  reminders.setReminders(db, a, true);
  const nextMorning = Date.parse('2026-12-12T13:30:00Z'); // 6:30 AM Mountain
  assert.deepEqual(reminders.due(db, nextMorning).map((p) => p.id), [a]);
  const mail = reminders.compose(db, a, 'https://example.test', nextMorning);
  assert.match(mail.text, /3 fresh moves/);
  assert.match(mail.text, /unsubscribe\?t=/);
  assert.equal(mail.to, 'remind@example.com');
  const log = console.log; console.log = () => {};
  await reminders.run(db, 'https://example.test', nextMorning);
  console.log = log;
  assert.equal(reminders.due(db, nextMorning + 3600000).length, 0, 'only once a day');
  // Someone who already played today isn't emailed.
  db.prepare('UPDATE players SET last_seen = ? WHERE id = ?').run(Date.parse('2026-12-13T13:10:00Z'), a);
  assert.equal(reminders.due(db, Date.parse('2026-12-13T13:30:00Z')).length, 0);
  const token = db.prepare('SELECT remind_token FROM players WHERE id = ?').get(a).remind_token;
  assert.equal(reminders.unsubscribe(db, token), true);
  assert.equal(reminders.due(db, Date.parse('2026-12-14T13:30:00Z')).length, 0);
  assert.equal(reminders.unsubscribe(db, 'nope'), false);
});

test('stores fill up to their limit, granaries hold more, and a work party hauls once a day without a move', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-08T15:00:00Z');
  const id = newPlayer(db, 'store@example.com', now);
  game.joinHouse(db, id, 'Store', 'atlas', now);
  game.starterCrews(db, id, now);
  game.settle(db, id, now + 400 * 3600_000);
  let v = game.playerView(db, id, now + 400 * 3600_000);
  assert.equal(v.storeCap, 150);
  assert.equal(v.resources.stone, 150, 'stone stops at the limit');
  game.placeBlock(db, id, 1, 0, 'granary', now + 400 * 3600_000);
  assert.equal(game.playerView(db, id, now + 400 * 3600_000).storeCap, 250);
  // Loot or salvage above the limit is never taken away.
  db.prepare('UPDATE players SET stone = 400, timber = 100, food = 100 WHERE id = ?').run(id);
  game.settle(db, id, now + 410 * 3600_000);
  assert.ok(game.playerView(db, id, now + 410 * 3600_000).resources.stone >= 400);
  const t = now + 410 * 3600_000;
  const moves = game.playerView(db, id, t).movesLeft;
  game.haul(db, id, t, { party: true });
  v = game.playerView(db, id, t);
  assert.equal(v.hauled, 1);
  assert.equal(v.movesLeft, moves, 'no move spent');
  assert.equal(v.partyReady, false);
  assert.throws(() => game.haul(db, id, t, { party: true }), /already went out today/);
});

test('coming back day after day builds a streak, with gifts at 3 and 7 days; missing a day starts again', () => {
  const db = openDb(':memory:');
  const day0 = Date.parse('2026-12-08T15:00:00Z');
  const id = newPlayer(db, 'streak@example.com', day0);
  game.joinHouse(db, id, 'Steady', 'atlas', day0);
  const stone = () => game.getPlayer(db, id).stone;
  for (let d = 0; d < 7; d++) {
    game.touchStreak(db, id, day0 + d * DAY);
    game.touchStreak(db, id, day0 + d * DAY + 3600_000); // a second visit the same day changes nothing
  }
  assert.equal(game.playerView(db, id, day0 + 6 * DAY).streak, 7);
  assert.ok(stone() >= 5 + 40, 'the day-7 gift arrived');
  game.touchStreak(db, id, day0 + 9 * DAY); // missed two days
  assert.equal(game.playerView(db, id, day0 + 9 * DAY).streak, 1);
});

test('Ena gives a hint for the next step of every expedition', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-08T15:00:00Z');
  const id = newPlayer(db, 'hint@example.com', now);
  game.joinHouse(db, id, 'Stuck', 'atlas', now);
  for (const ex of ['drowned-temple', 'scribes-cave', 'watchers-hill']) {
    assert.throws(() => expeditions.hint(db, id, ex), /Set out/);
    expeditions.open(db, id, ex, now);
    const h = expeditions.hint(db, id, ex).hint;
    assert.ok(h.length > 20 && !/finished/.test(h), `${ex}: ${h}`);
  }
  assert.match(expeditions.hint(db, id, 'drowned-temple').hint, /dark/);
});

test('admins can practise storming the Priesthood without spending moves; everyone else pays a move, once a day', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-11T18:00:00Z');
  priesthood.ensureStrongholds(db, now);
  const npc = db.prepare('SELECT id FROM players WHERE npc = 1').get().id;
  const id = newPlayer(db, 'tester@example.com', now);
  game.joinHouse(db, id, 'Tester', 'atlas', now);
  for (let i = 0; i < 4; i++) {
    const r = raid.start(db, id, npc, now + i * 1000, { practice: true }); // free: no move, no supplies
    raid.finish(db, r.id, id, now + i * 1000);
  }
  assert.equal(game.playerView(db, id, now).movesLeft, 3, 'practice storms cost nothing');
  const other = db.prepare('SELECT id FROM players WHERE npc = 1 AND id != ?').get(npc).id;
  assert.throws(() => raid.start(db, id, other, now + 9000), /Mounting a raid takes 15 timber and 10 food/);
  db.prepare('UPDATE players SET timber = 40, food = 40 WHERE id = ?').run(id);
  const r = raid.start(db, id, other, now + 9000);
  assert.equal(game.playerView(db, id, now + 9000).resources.timber, 25, 'a raid takes 15 timber');
  raid.finish(db, r.id, id, now + 9000);
  assert.equal(game.playerView(db, id, now).movesLeft, 2);
  assert.throws(() => raid.start(db, id, other, now + 10000), /already stormed/);
});

test('rivers run downhill to the sea, the same in every House, and water the fields beside them', () => {
  const { SIZE, regionOf } = world;
  assert.ok(game.rivers.length >= 4 && game.rivers.length % 4 === 0);
  for (const p of game.rivers) {
    const [ex, ey] = p[p.length - 1];
    assert.equal(game.island[ey * SIZE + ex].terrain, 'water');
    assert.equal(new Set(p.map(([x, y]) => regionOf(x, y))).size, 1);
  }
  const lens = (h) => game.rivers.filter((p) => regionOf(...p[0]) === h).map((p) => p.length).sort().join();
  assert.equal(lens('atlas'), lens('mneseus'));
  assert.equal(lens('atlas'), lens('azaes'));
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-11T18:00:00Z');
  const pid = newPlayer(db, 'r@example.com', now);
  game.joinHouse(db, pid, 'Rhea', 'atlas', now);
  db.prepare('DELETE FROM crews WHERE player_id = ?').run(pid);
  const wet = game.island.find((t) => t.region === 'atlas' && t.terrain === 'farm' && game.isRiverside(t.x, t.y));
  const dry = game.island.find((t) => t.region === 'atlas' && t.terrain === 'farm' && !game.isRiverside(t.x, t.y));
  db.prepare('INSERT INTO crews (player_id, x, y, villagers) VALUES (?, ?, ?, 2), (?, ?, ?, 2)').run(pid, wet.x, wet.y, pid, dry.x, dry.y);
  assert.equal(game.incomeOf(db, pid).food, 2 * 1.5 + 2);
});
import * as world from '../server/world.js';

import { createPresence, actEvent } from '../server/presence.js';
test('presence keeps who is looking where, drops the stale, and describes deeds for the map', () => {
  const pr = createPresence();
  const info = { name: 'Ilun', house: 'atlas' };
  assert.equal(pr.look(1, info, 10, 12, 1000), true);
  assert.equal(pr.look(1, info, 10, 12, 1500), false);   // same tile: nothing to send
  assert.equal(pr.look(2, info, 999, 1, 1500), false);   // off the map
  assert.equal(pr.look(3, { name: 'x' }, 5, 5, 1500), false); // no House yet
  assert.deepEqual(pr.list(2000), [{ pid: 1, x: 10, y: 12, name: 'Ilun', house: 'atlas' }]);
  assert.deepEqual(pr.list(1000 + 61_000), []);
  const p = { id: 7, name: 'Bo', house: 'azaes', plot_x: 3, plot_y: 40 };
  assert.deepEqual(actEvent('POST /api/fortify', p, {}), { type: 'act', pid: 7, name: 'Bo', house: 'azaes', x: 3, y: 40, kind: 'wall' });
  assert.equal(actEvent('POST /api/gather', p, { x: 4, y: 41, villagers: 0 }), null);
  assert.equal(actEvent('POST /api/gather', p, { x: 4, y: 41, villagers: 2 }).kind, 'gather');
  assert.equal(actEvent('POST /api/haul', p, {}, { x: 9, y: 9 }).x, 9);
  assert.equal(actEvent('POST /api/myth', p, {}), null);
});

test('the House roster lists people by stones hauled, with rough last-seen times only', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-11T18:00:00Z');
  const a = newPlayer(db, 'ra@example.com', now), b = newPlayer(db, 'rb@example.com', now);
  game.joinHouse(db, a, 'Ama', 'azaes', now); game.joinHouse(db, b, 'Bel', 'azaes', now);
  db.prepare('UPDATE players SET hauled = 3, last_seen = ? WHERE id = ?').run(now - 30 * 3600000, b);
  db.prepare('UPDATE players SET last_seen = ? WHERE id = ?').run(now - 600000, a);
  const r = game.houseRoster(db, 'azaes', now);
  assert.deepEqual(r.map((m) => [m.name, m.hauled, m.seen]), [['Bel', 3, 'yesterday'], ['Ama', 0, 'within the hour']]);
  assert.ok(!('last_seen' in r[0]));
});

import { backupNow } from '../server/backup.js';
import { mkdtempSync as mkdtemp2, readdirSync as readdir2, rmSync as rm2 } from 'node:fs';
import { tmpdir as tmp2 } from 'node:os';
import { join as join2 } from 'node:path';
test('daily backups: one copy a day that opens as a real database, only the last week kept', () => {
  const dir = mkdtemp2(join2(tmp2(), 'mbk-'));
  const file = join2(dir, 'm.db');
  const db = openDb(file);
  newPlayer(db, 'bk@example.com');
  for (let d = 1; d <= 9; d++) backupNow(db, file, new Date(Date.UTC(2026, 11, d, 12)));
  const kept = readdir2(join2(dir, 'backups')).sort();
  assert.equal(kept.length, 7);
  assert.equal(kept[0], 'megalith-2026-12-03.db');
  const copy = openDb(join2(dir, 'backups', kept[6]));
  assert.equal(copy.prepare('SELECT COUNT(*) AS n FROM players').get().n, 1);
  copy.close(); db.close(); rm2(dir, { recursive: true, force: true });
});

test("goals show progress, and the later goals appear once the first week's are claimed", () => {
  const db = openDb(':memory:');
  const pid = newPlayer(db, 'gl@example.com');
  game.joinHouse(db, pid, 'Gil', 'atlas');
  const p = () => db.prepare('SELECT * FROM players WHERE id = ?').get(pid);
  let g = tut.goalsView(db, p());
  assert.ok(g.every((x) => !x.later));
  assert.deepEqual(g.find((x) => x.id === 'villagers5') && [g.find((x) => x.id === 'villagers5').have, g.find((x) => x.id === 'villagers5').need], [3, 5]);
  for (const x of tut.GOALS.filter((x) => !x.later)) db.prepare('INSERT INTO goal_claims (player_id, goal, at) VALUES (?, ?, 0)').run(pid, x.id);
  g = tut.goalsView(db, p());
  assert.ok(g.some((x) => x.id === 'haul5' && x.later && x.need === 5));
});

test('the Flood preview judges the settlement as it stands: wall, shelter, vault', () => {
  const db = openDb(':memory:');
  const pid = newPlayer(db, 'fp@example.com');
  game.joinHouse(db, pid, 'Flo', 'mneseus');
  db.prepare('UPDATE players SET hauled = 2, stone = 500, timber = 100, ore = 5 WHERE id = ?').run(pid);
  let f = game.floodPreview(db, pid);
  assert.equal(f.wave, 6); assert.equal(f.thick, 3);
  assert.equal(f.tier.id, 'lost'); assert.equal(f.parts.walls, 0); assert.equal(f.parts.hauling, 6);
  game.placeBlock(db, pid, 5, 0, 'shelter');
  assert.equal(game.floodPreview(db, pid).tier.id, 'scattered', 'a shelter alone: your people live');
  for (let i = 0; i < 18; i++) game.fortify(db, pid);
  f = game.floodPreview(db, pid);
  assert.equal(f.wallHeld, true); assert.equal(f.tier.id, 'survived'); assert.equal(f.parts.walls, 60);
  game.placeBlock(db, pid, 6, 0, 'vault');
  f = game.floodPreview(db, pid);
  assert.equal(f.tier.id, 'unbroken');
  assert.equal(f.score, Object.values(f.parts).reduce((a, b) => a + b, 0));
});

test('glyph tablets: only learned marks are listed; new marks are worked out, and learned once the tablet is done', () => {
  const m = myths.MYTHS.find((x) => x.id === 'dragon-returns'); // ✶ ✕ ↺ ∴: fire and many years are new to a beginner
  const pub = myths.publicMyth(m);
  assert.deepEqual(pub.unknown, ['✕', '∴']);
  assert.ok(!pub.lexicon.some((l) => l.glyph === '✕' || l.glyph === '∴'), 'new marks are not paired with their words');
  assert.ok(pub.unread.includes('fire') && pub.unread.includes('many years'));
  assert.ok(pub.unread.length <= 4);
  assert.equal(pub.answer, undefined);
  // Someone who knows them sees a plain list.
  assert.deepEqual(myths.publicMyth(m, new Set([...myths.STARTING_GLYPHS, '✕', '∴'])).unknown, []);
  assert.equal(myths.marksRight(m, ['the star', 'the moon', 'return', 'many years']), 3);
  // Finishing a tablet teaches its marks.
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-08T18:00:00Z'); // day 2: the comet tablet
  const pid = newPlayer(db, 'glyph@example.com', now);
  game.joinHouse(db, pid, 'Scribe', 'atlas', now);
  assert.equal(daily.todayView(db, pid, now).myth.id, 'dragon-returns');
  assert.ok(!daily.knownGlyphs(db, pid).has('✕'));
  const r = daily.answer(db, pid, ['the star', 'the moon', 'return', 'many years'], now);
  assert.equal(r.right, false); assert.equal(r.marksRight, 3);
  daily.answer(db, pid, m.answer, now);
  assert.ok(daily.knownGlyphs(db, pid).has('✕') && daily.knownGlyphs(db, pid).has('∴'));
});

test('expeditions fill in the season forecast', () => {
  const db = openDb(':memory:'); migrate(db);
  const now = Date.parse('2026-12-08T18:00:00Z');
  const pid = newPlayer(db, 'f@example.com', now);
  game.joinHouse(db, pid, 'Fen', 'atlas', now);
  const fc = () => game.playerView(db, pid, now).forecast;
  const first = fc();
  assert.ok(first.length >= 3);
  assert.ok(first[0].kind, 'the next disaster is public');
  assert.ok(first.slice(1).every((d) => d.kind === null && (d.houses === null || d.cataclysm)), 'the rest are hidden (but a cataclysm is known to fall on everyone)');
  db.prepare('INSERT INTO lore (player_id, key, at) VALUES (?, ?, ?)').run(pid, 'exp:drowned-temple', now);
  const surges = fc().slice(1).filter((d) => d.kind);
  assert.ok(surges.every((d) => d.kind === 'surge' && /wave/.test(d.words)));
  db.prepare('INSERT INTO lore (player_id, key, at) VALUES (?, ?, ?)').run(pid, 'exp:scribes-cave', now);
  assert.ok(fc().every((d) => d.kind));
  db.prepare('INSERT INTO lore (player_id, key, at) VALUES (?, ?, ?)').run(pid, 'exp:watchers-hill', now);
  assert.ok(fc().every((d) => d.houses && d.houses.length >= 1 && (d.houses.length <= 2 || d.cataclysm)));
});

test('the Flood credits the House megalith alike to every member, whoever is reckoned first', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-11T18:00:00Z');
  const a = newPlayer(db, 'first@example.com', now), b = newPlayer(db, 'second@example.com', now);
  game.joinHouse(db, a, 'First', 'atlas', now);
  game.joinHouse(db, b, 'Second', 'atlas', now);
  db.prepare('UPDATE players SET hauled = 30, disasters_seen = 11 WHERE id = ?').run(a); // the stone ring and more, all hauled by one of them
  db.prepare('UPDATE players SET disasters_seen = 11 WHERE id = ?').run(b);
  const after = Date.parse('2027-03-01T15:00:00Z');
  game.playerView(db, a, after); // the hauler is reckoned first, and their count is cleared
  game.playerView(db, b, after);
  const ra = game.floodView(db, a), rb = game.floodView(db, b);
  assert.ok(ra.parts.megalith > 0);
  assert.equal(rb.parts.megalith, ra.parts.megalith, 'the second member gets the same megalith credit');
  const waves = db.prepare(`SELECT text FROM events WHERE text LIKE 'The Great Flood came%'`).all().map((e) => /wave (\d)/.exec(e.text)[1]);
  assert.deepEqual(waves, ['5', '5'], 'and the stone ring lowers the wave for both');
});

import { seaWallSpot, thickFor } from '../server/settlement.js';
import { simulateStrike, levelOf } from '../server/strike.js';
test('the sea wall the game asks for is the one that holds, for every wave', () => {
  for (let wave = 1; wave <= 6; wave++) {
    // Press the Sea wall button until it has built what that wave needs.
    const cells = [{ bx: 10, by: 0, kind: 'banner' }, { bx: 5, by: 0, kind: 'home' }];
    for (let k = 0; k < wave * thickFor(wave); k++) { const s = seaWallSpot(cells, 'left', wave); cells.push({ ...s, kind: 'seawall' }); }
    const heights = [0, 1, 2].map((x) => cells.filter((c) => c.kind === 'seawall' && c.bx === x).length);
    assert.deepEqual(heights, [0, 1, 2].map((i) => (i < thickFor(wave) ? wave : 0)), `wave ${wave}`);
    for (const flood of [false, true]) {
      const r = simulateStrike(levelOf(cells), { kind: 'surge', side: 'left', height: wave, flood }, 4242 + wave);
      assert.equal(r.lost.length, 0, `wave ${wave}${flood ? ' (Flood)' : ''} takes nothing`);
      assert.equal(r.flooded, 0);
    }
  }
});

test('villagers eat: with no food they stop work until the fields feed them', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-11T18:00:00Z');
  const pid = newPlayer(db, 'eat@example.com', now);
  game.joinHouse(db, pid, 'Eater', 'atlas', now);
  game.gatherResource(db, pid, 'stone', 3, now); // everyone in the quarry, nobody in the fields
  const v0 = game.playerView(db, pid, now);
  assert.equal(v0.eats, 3 / 24); assert.equal(v0.hungry, false);
  // 20 food feeds three villagers for 160 hours; after that the quarry stands idle.
  const later = now + 230 * HOUR; // before the first cataclysm (season day 21), which would take from the stores
  const v = game.playerView(db, pid, later);
  assert.equal(v.resources.food, 0);
  assert.equal(v.hungry, true);
  assert.equal(v.resources.stone, 150, 'the store filled before the food ran out');
  db.prepare('UPDATE players SET stone = 0 WHERE id = ?').run(pid);
  assert.equal(game.playerView(db, pid, later + 10 * HOUR).resources.stone, 0, 'hungry villagers gather nothing');
  assert.ok(v.report.some((e) => /food ran out/.test(e.text)));
  // Send one to the fields: the field brings in more than three eat, and work starts again.
  game.gatherResource(db, pid, 'stone', 2, later + 10 * HOUR);
  game.gatherResource(db, pid, 'food', 1, later + 10 * HOUR);
  const fed = game.playerView(db, pid, later + 20 * HOUR);
  assert.equal(fed.hungry, false);
  assert.ok(fed.resources.stone >= 19, String(fed.resources.stone));
});

test('the market swaps 3 for 1, once a day', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-11T18:00:00Z');
  const pid = newPlayer(db, 'trade@example.com', now);
  game.joinHouse(db, pid, 'Trader', 'atlas', now);
  db.prepare('UPDATE players SET timber = 100, stone = 0 WHERE id = ?').run(pid);
  assert.throws(() => game.trade(db, pid, 'timber', 'timber', 5, now), /one of the other two/);
  assert.throws(() => game.trade(db, pid, 'timber', 'ore', 5, now), /one of the other two/);
  assert.throws(() => game.trade(db, pid, 'timber', 'stone', 40, now), /between 1 and 30/);
  game.trade(db, pid, 'timber', 'stone', 20, now);
  const v = game.playerView(db, pid, now);
  assert.equal(v.resources.stone, 20); assert.equal(v.resources.timber, 40); assert.equal(v.tradeReady, false);
  assert.throws(() => game.trade(db, pid, 'timber', 'stone', 5, now), /already traded/);
  game.trade(db, pid, 'timber', 'stone', 5, now + 86400000);
});

test('earthquakes spare what is squat, topple what is tall and thin, and orichalcum braces a wall', () => {
  const lone = [0, 1, 2, 3].map((by) => ({ bx: 0, by, kind: 'seawall' }));
  assert.deepEqual([...town.firmCells(lone)].sort(), [0, 1], 'one wide: firm two high, loose above');
  const pair = [0, 1].flatMap((bx) => [0, 1, 2, 3, 4].map((by) => ({ bx, by, kind: 'seawall' })));
  assert.equal(town.firmCells(pair).size, 8, 'two wide: firm four high');
  assert.equal(town.looseWalls(pair).length, 2);
  const three = [0, 1, 2].flatMap((bx) => [0, 1, 2, 3, 4, 5].map((by) => ({ bx, by, kind: 'seawall' })));
  assert.equal(town.firmCells(three).size, 18, 'three wide: firm six high');
  // In the game: a quake takes the top of a thin wall; braced, it stands.
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-11T18:00:00Z');
  const pid = newPlayer(db, 'brace@example.com', now);
  game.joinHouse(db, pid, 'Bracer', 'atlas', now);
  db.prepare('UPDATE players SET stone = 100, ore = 1 WHERE id = ?').run(pid);
  for (let by = 0; by < 4; by++) game.placeBlock(db, pid, 0, by, 'seawall', now);
  assert.equal(game.playerView(db, pid, now).looseWalls, 2);
  const quake = { kind: 'quake', side: 'left', amp: season.strengthOf('quake', 9).amp };
  const fall = (cells) => simulateStrike(levelOf(cells), quake, 99).lost.length;
  assert.ok(fall(game.cellsOf(db, pid)) >= 1, 'unbraced, the top comes down');
  assert.equal(game.brace(db, pid, now).braced, 1, 'one orichalcum braces the lowest loose block');
  assert.throws(() => game.brace(db, pid, now), /takes 1 orichalcum/);
  db.prepare('UPDATE players SET ore = 5 WHERE id = ?').run(pid);
  assert.deepEqual(game.brace(db, pid, now), { braced: 1, left: 0 });
  assert.equal(game.playerView(db, pid, now).resources.ore, 4);
  assert.equal(fall(game.cellsOf(db, pid)), 0, 'braced, it rides out a great quake');
  assert.throws(() => game.brace(db, pid, now), /already stands firm/);
});

test('what falls can be put back for timber', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-11T18:00:00Z');
  const { a, d } = twoRivals(db, now);
  const t = now + 15 * 86400000;
  const r = raid.start(db, a, d, t);
  for (let i = 0; i < 5; i++) { const v = raid.shoot(db, r.id, a, 0.3, 0.55, t); if (v.status === 'done') break; }
  raid.finish(db, r.id, a, t);
  const before = game.playerView(db, d, t);
  assert.ok(before.fallen.length >= 1, 'the defender sees what fell');
  const timber = before.resources.timber, blocks = before.blocks.length;
  const out = game.repair(db, d, t);
  const after = game.playerView(db, d, t);
  assert.equal(after.blocks.length, blocks + out.repaired);
  assert.equal(after.resources.timber, timber - 3 * out.repaired);
  assert.equal(after.fallen.length, out.left);
  // Three days on, the chance is gone.
  db.prepare('INSERT INTO fallen (player_id, bx, by, kind, at) VALUES (?, 9, 0, ?, ?)').run(d, 'home', t);
  game.playerView(db, d, t + 2 * 86400000); // the day-21 cataclysm is seen (and anything it knocked down can be put back for 3 days from then)
  assert.throws(() => game.repair(db, d, t + 6 * 86400000), /Nothing is waiting/);
});

test('a wrecked catapult comes home with nothing and must be rebuilt; the bolt costs orichalcum', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-11T18:00:00Z');
  const { a, d } = twoRivals(db, now);
  for (let x = 1; x < 8; x++) game.placeBlock(db, d, x, 1, 'tower', now); // seven towers: 7 a shot against a catapult of 12
  const t = now + 15 * 86400000;
  const stoneBefore = game.playerView(db, a, t).resources.stone;
  const r = raid.start(db, a, d, t);
  let v;
  for (let i = 0; i < 5; i++) { v = raid.shoot(db, r.id, a, 1.2, 0.2, t); if (v.status === 'done') break; } // lobbed short on purpose
  assert.equal(v.status, 'done'); assert.equal(v.catapultHp, 0);
  assert.equal(v.result.wrecked, true);
  assert.deepEqual(v.result.loot, { stone: 0, timber: 0, ore: 0, food: 0 });
  assert.equal(game.playerView(db, a, t).resources.stone, stoneBefore);
  // The next raid needs the catapult rebuilt: 30 timber more.
  const priest = (priesthood.ensureStrongholds(db, t), db.prepare('SELECT id FROM players WHERE npc = 1').get().id);
  db.prepare('UPDATE players SET timber = 40, food = 50, ore = 1 WHERE id = ?').run(a);
  assert.throws(() => raid.start(db, a, priest, t + 1000), /rebuilding it takes 30 timber/);
  db.prepare('UPDATE players SET timber = 50 WHERE id = ?').run(a);
  const r2 = raid.start(db, a, priest, t + 1000);
  assert.equal(game.playerView(db, a, t + 1000).resources.timber, 5, '15 to mount it and 30 to rebuild');
  // Four shots, then the bolt: it costs 1 orichalcum, or can be swapped for a boulder.
  for (let i = 0; i < 4; i++) { v = raid.shoot(db, r2.id, a, 1.2, 0.2, t + 1000); if (v.status === 'done') break; }
  if (v.status !== 'done') {
    raid.shoot(db, r2.id, a, 1.2, 0.2, t + 1000);
    assert.equal(db.prepare('SELECT ore FROM players WHERE id = ?').get(a).ore, 0, 'the bolt took the orichalcum');
    assert.equal(JSON.parse(db.prepare('SELECT shots FROM raids WHERE id = ?').get(r2.id).shots)[4].ammo, 'bolt');
  }
});

test('computer players come in three strengths, and the strong outdo the easy', () => {
  const db = openDb(':memory:');
  const h = newPlayer(db, 'lv@example.com');
  let real = Date.parse('2026-12-11T20:00:00Z');
  let b = boards.create(db, h, 'live', real);
  boards.join(db, h, b.id, 'atlas', 'Idle', real);
  b = boards.start(db, b.id, real);
  const levels = db.prepare('SELECT bot_level AS l, COUNT(*) AS n FROM players WHERE board_id = ? AND bot = 1 GROUP BY bot_level').all(b.id);
  assert.equal(levels.length, 3, 'easy, steady and strong all sit at the table');
  for (let d = 0; d < 28 && b.status === 'live'; d++) b = boards.tick(db, boards.get(db, b.id), b.starts_at + d * b.day_secs * 1000 + 500);
  const hauled = (l) => db.prepare('SELECT AVG(hauled) AS a FROM players WHERE board_id = ? AND bot = 1 AND bot_level = ?').get(b.id, l).a;
  assert.ok(hauled(2) > hauled(1) && hauled(1) > hauled(0), `${hauled(0)} < ${hauled(1)} < ${hauled(2)}`);
});
import * as town from '../server/settlement.js';
import * as boards from '../server/boards.js';

test('computer players raid back, storm the Priesthood, and never pile onto one human in a day', (t) => {
  const was = process.env.NEW_PLAYER_SHIELD_DAYS; process.env.NEW_PLAYER_SHIELD_DAYS = '0'; // as on the live server
  t.after(() => { if (was == null) delete process.env.NEW_PLAYER_SHIELD_DAYS; else process.env.NEW_PLAYER_SHIELD_DAYS = was; });
  const db = openDb(':memory:');
  const h = newPlayer(db, 'rb@example.com');
  let real = Date.parse('2026-12-12T20:00:00Z');
  let b = boards.create(db, h, 'live', real);
  boards.join(db, h, b.id, 'atlas', 'Raider', real);
  b = boards.start(db, b.id, real);
  const day = (d) => b.starts_at + d * b.day_secs * 1000 + 500;
  for (let d = 0; d < 3; d++) b = boards.tick(db, boards.get(db, b.id), day(d));
  // Raid a steady or strong computer player of another House.
  const target = db.prepare(`SELECT id FROM players WHERE board_id = ? AND bot = 1 AND bot_level >= 1 AND house != 'atlas' ORDER BY bot_level DESC LIMIT 1`).get(b.id).id;
  const vnow = boards.virtualNow(boards.get(db, b.id), day(2) + 2000);
  db.prepare('UPDATE players SET timber = 300, food = 300, stone = 300 WHERE id IN (?, ?)').run(h, target);
  const r = raid.start(db, h, target, vnow);
  for (let i = 0; i < 5; i++) { const v = raid.shoot(db, r.id, h, 0.8, 0.5, vnow); if (v.status !== 'live') break; }
  raid.finish(db, r.id, h, vnow);
  b = boards.tick(db, boards.get(db, b.id), day(3));
  const back = db.prepare('SELECT COUNT(*) AS n FROM raids WHERE attacker_id = ? AND defender_id = ?').get(target, h).n;
  assert.equal(back, 1, 'they answer a raid at the next dawn');
  db.prepare('UPDATE players SET timber = 0, food = 0, stone = 0 WHERE id = ?').run(h); // nothing left worth taking
  b = boards.tick(db, boards.get(db, b.id), day(4));
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM raids WHERE attacker_id = ? AND defender_id = ?').get(target, h).n, 1, 'and only once');
  for (let d = 5; d < 20; d++) { db.prepare('UPDATE players SET timber = 300, food = 300, stone = 300 WHERE id = ?').run(h); b = boards.tick(db, boards.get(db, b.id), day(d)); }
  assert.ok(db.prepare('SELECT COUNT(*) AS n FROM raids r JOIN players d ON d.id = r.defender_id WHERE d.npc = 1 AND d.board_id = ?').get(b.id).n >= 3, 'the Priesthood gets stormed');
  // No two computer raids on the human within one game day.
  const at = db.prepare('SELECT created_at FROM raids WHERE defender_id = ? ORDER BY created_at').all(h).map((x) => x.created_at);
  for (let i = 1; i < at.length; i++) assert.ok(at[i] - at[i - 1] >= 86400000 - 1, `raids ${i - 1} and ${i} on the same day`);
  // The easy ones never raid.
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM raids r JOIN players a ON a.id = r.attacker_id WHERE a.bot = 1 AND a.bot_level = 0 AND a.board_id = ?').get(b.id).n, 0);
});

test('a cataclysm falls on every House: stores and the unhoused are at risk; granaries, a seed vault and roofs keep them', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-26T18:00:00Z'); // season day 20; the first cataclysm comes at dawn on day 21
  assert.ok(season.disaster(3).cataclysm && season.disaster(3).day === 21);
  const bare = newPlayer(db, 'bare@example.com', now), snug = newPlayer(db, 'snug@example.com', now);
  game.joinHouse(db, bare, 'Bare', 'atlas', now);
  game.joinHouse(db, snug, 'Snug', 'azaes', now);
  for (const id of [bare, snug]) db.prepare('UPDATE players SET stone = 200, timber = 200, food = 140, ore = 5, villagers = 10, walls_moved = 1 WHERE id = ?').run(id);
  for (const [x, kind] of [[3, 'granary'], [4, 'granary'], [5, 'home'], [6, 'home'], [7, 'vault'], [8, 'shelter']]) game.placeBlock(db, snug, x, 0, kind, now);
  const b0 = game.playerView(db, bare, now).resources;
  const after = Date.parse('2026-12-27T18:00:00Z');
  const b = game.playerView(db, bare, after), s = game.playerView(db, snug, after);
  for (const r of ['stone', 'timber', 'food']) assert.ok(b.resources[r] <= b0[r] - Math.floor((b0[r] - 20) * 0.15) + 3, `the bare settlement lost ${r}: ${b0[r]} → ${b.resources[r]}`);
  const took = (id) => JSON.parse(db.prepare('SELECT result FROM strikes WHERE player_id = ? ORDER BY id DESC').get(id).result).took;
  assert.equal(took(snug).food, undefined, 'the seed vault kept all the food');
  assert.ok(took(bare).food > 0);
  assert.ok(s.resources.stone >= 100, 'each standing granary kept 50 of each');
  assert.equal(b.villagers, 4, 'only as many as the hut houses are left');
  assert.equal(s.villagers, 10, 'homes and the shelter kept everyone');
  assert.ok(b.report.some((e) => /Cataclysm.*struck every House/.test(e.text) && /villagers with no roof/.test(e.text)));
});

test('the raid list: strongholds and rival settlements, the ones you can raid first, with why not for the rest', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-11T18:00:00Z');
  const { a, d } = twoRivals(db, now);
  priesthood.ensureStrongholds(db, now);
  const t = now + 15 * 86400000;
  const list = raid.targets(db, a, t);
  assert.ok(list.some((x) => x.npc) && list.some((x) => x.id === d));
  assert.ok(!list.some((x) => x.id === a));
  const firstNo = list.findIndex((x) => x.why);
  assert.ok(firstNo === -1 || list.slice(firstNo).every((x) => x.why), 'the raidable ones come first');
  const rival = list.find((x) => x.id === d);
  assert.equal(rival.banner, true); assert.ok(['rich', 'some', 'poor'].includes(rival.stores));
  db.prepare('UPDATE players SET peaceful = 1 WHERE id = ?').run(d);
  assert.match(raid.targets(db, a, t).find((x) => x.id === d).why, /peaceful/);
});

test('raid loot: a modest share, no more than the raiders can carry or your stores can hold; a beaten raid feeds the defender', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-11T18:00:00Z');
  const { a, d } = twoRivals(db, now);
  const t = now + 15 * 86400000;
  db.prepare('UPDATE players SET stone = 5000, timber = 5000, food = 5000 WHERE id = ?').run(d);
  const r = raid.start(db, a, d, t);
  let v;
  for (let i = 0; i < 5; i++) { v = raid.shoot(db, r.id, a, 0.3, 0.55, t); if (v.status === 'done') break; }
  const res = v.status === 'done' ? v.result : raid.finish(db, r.id, a, t);
  for (const k of ['stone', 'timber', 'food']) assert.ok(res.loot[k] <= raid.CARRY[k], `${k} ${res.loot[k]}`);
  assert.ok(res.loot.stone > 0 || res.wrecked || res.buildingsLost === 0);
  assert.ok(game.playerView(db, a, t).resources.stone <= game.playerView(db, a, t).storeCap, 'never past the stores');
  // Seven towers wreck the next raider's catapult: the defender keeps the 15 timber and 10 food they brought.
  db.prepare(`DELETE FROM plot_blocks WHERE player_id = ? AND kind != 'banner'`).run(d);
  db.prepare('UPDATE players SET stone = 500, timber = 500 WHERE id = ?').run(d);
  const bannerX = db.prepare(`SELECT bx FROM plot_blocks WHERE player_id = ? AND kind = 'banner'`).get(d).bx;
  for (let x = 0, n = 0; n < 7; x++) if (x !== bannerX) { game.placeBlock(db, d, x, 0, 'tower', t); n++; }
  db.prepare('UPDATE players SET timber = 100, food = 100, catapult_wrecked = 0, moves_used = 0 WHERE id = ?').run(a);
  const before = game.playerView(db, d, t + 86400000).resources;
  const r2 = raid.start(db, a, d, t + 86400000);
  for (let i = 0; i < 5; i++) { v = raid.shoot(db, r2.id, a, 1.2, 0.2, t + 86400000); if (v.status === 'done') break; }
  assert.equal(v.result.wrecked, true);
  const after = game.playerView(db, d, t + 86400000).resources;
  assert.equal(after.timber - before.timber, 15); assert.equal(after.food - before.food, 10);
});
