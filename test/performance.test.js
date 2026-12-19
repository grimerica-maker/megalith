// Correctness gates for work shared within a request. Timings live in tools/profile.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { joinHouse, worldView } from '../server/game.js';
import { ensureStrongholds } from '../server/priesthood.js';
import { levelOf, simulateStrike } from '../server/strike.js';
import { FRAME_EVERY } from '../server/physics.js';
import * as raid from '../server/raid.js';

const now = Date.parse('2026-12-11T18:00Z');
function fixture(t, offset) {
  const db = openDb(':memory:');
  t.after(() => db.close());
  const pid = db.prepare('INSERT INTO players(email,created_at,settled_at) VALUES (?,?,?)').run('ena@example.test', now, now).lastInsertRowid;
  joinHouse(db, pid, 'Ena', 'atlas', now);
  db.prepare('UPDATE players SET stone=50,food=50,timber=50,ore=5 WHERE id=?').run(pid);
  ensureStrongholds(db, now);
  const npc = db.prepare('SELECT id FROM players WHERE npc=1 ORDER BY id LIMIT 1 OFFSET ?').get(offset).id;
  const { id } = raid.start(db, pid, npc, now, { practice: true });
  db.prepare('UPDATE raids SET seed=123 WHERE id=?').run(id);
  return { db, pid, npc, id };
}
function snapshot(db) {
  return ['players', 'plot_blocks', 'events', 'raids', 'lore'].map(table =>
    db.prepare('SELECT * FROM ' + table + ' ORDER BY rowid').all());
}

test('each shot agrees with reloading and replaying, including automatic settlement', t => {
  const { db, pid, npc, id } = fixture(t, 1);
  const shots = [];
  let live;
  do {
    assert.ok(shots.length < raid.SHOTS.length);
    const { shot, ...view } = raid.shoot(db, id, pid, .65, .72, now);
    shots.push(shot);
    assert.deepEqual(view, raid.view(db, id, pid));
    live = view;
  } while (live.status === 'live');
  assert.ok(live.result);
  assert.deepEqual(raid.view(db, id, npc, true), { ...live, records: shots });
  const settled = snapshot(db);
  assert.deepEqual(raid.finish(db, id, pid, now), live.result);
  assert.deepEqual(raid.finish(db, id, pid, now, { withView: true }), live);
  assert.throws(() => raid.shoot(db, id, pid, .7, .8, now), /over/);
  assert.deepEqual(snapshot(db), settled);
});

test('manual finish checks ownership, includes the final balances and pays out only once', t => {
  const { db, pid, npc, id } = fixture(t, 0);
  raid.shoot(db, id, pid, .65, .72, now);
  const before = snapshot(db);
  assert.throws(() => raid.finish(db, id, npc, now, { withView: true }), /yours/);
  assert.throws(() => raid.view(db, id, -1, true), /yours/);
  assert.deepEqual(snapshot(db), before);
  const view = raid.finish(db, id, pid, now, { withView: true });
  assert.equal(view.status, 'done');
  assert.equal(view.shotsFired, 1);
  assert.deepEqual(view, raid.view(db, id, pid));
  const after = snapshot(db);
  assert.deepEqual(raid.finish(db, id, pid, now), view.result);
  assert.deepEqual(snapshot(db), after);
});

test('island silhouettes, block order and ranks update together within one board', t => {
  const db = openDb(':memory:');
  t.after(() => db.close());
  for (const id of [1, 2, 3]) {
    db.prepare('INSERT INTO players(id,email,created_at,settled_at,plot_x,plot_y,board_id,hauled) VALUES (?,?,?,?,?,1,?,3)')
      .run(id, id+'@example.test', now, now, id, id===3 ? 55 : null);
  }
  const put = db.prepare('INSERT INTO plot_blocks(player_id,bx,by,kind) VALUES (?,?,?,?)');
  const kinds = ['banner','home','granary','workshop','wall_timber','wall_stone','tower','observatory','vault','ruin'];
  for (let i=kinds.length-1; i>=0; i--) put.run(1, i, 0, kinds[i]);
  put.run(3, 0, 0, 'temple');
  const plots = () => worldView(db, now).plots.sort((a,b) => a.id-b.id);
  const [a, b, other] = plots();
  assert.equal(other, undefined);
  assert.equal(b.look, null);
  assert.equal(b.blocks, '');
  assert.equal(a.blocks, '00b10h20g30w40t50s60T70o80v90r');
  assert.deepEqual(a.look, {homes:3, walls:2, tower:1, temple:1, shelter:1, ruins:1, size:9, granary:1, workshop:1});
  assert.equal(a.stage, 3); // A ruin adds to the silhouette, never to the rank.
  put.run(1, 10, 0, 'seawall');
  assert.equal(plots()[0].stage, 4);
  for (let i=1; i<=5; i++) put.run(1, i, 1, 'home');
  assert.equal(plots()[0].stage, 5);
  db.prepare("DELETE FROM plot_blocks WHERE kind='observatory'").run();
  assert.equal(plots()[0].stage, 3);
});

test('skipping replay work preserves strike results and frames retain independent water levels', () => {
  const town = ['seawall','home','tower','wall_stone','granary','banner'].map((kind,bx) => ({kind,bx,by:0}));
  for (const ev of [{kind:'surge',height:3,side:'right',flood:true},{kind:'surge',height:2,side:'left'},
                    {kind:'quake',amp:.2},{kind:'fire',stones:6}]) {
    const {record, ...outcome} = simulateStrike(levelOf(town), ev, 77, true);
    assert.deepEqual(simulateStrike(levelOf(town), ev, 77), {...outcome, record:null});
    assert.ok(record.frames.length>1);
    assert.ok(record.frames.every(([step],i) => step === i*FRAME_EVERY));
    if (ev.kind==='surge') {
      const heights = record.frames.map(f => f[3].w[2]);
      assert.ok(heights[0].every(h => h===0));
      assert.ok(heights.some(cols => cols.some(h => h>0)));
      assert.ok(heights.at(-1).every(h => h===0));
    }
  }
});
