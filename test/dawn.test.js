import test from 'node:test';
import assert from 'node:assert/strict';
import {openDb} from '../server/db.js';
import * as auth from '../server/auth.js';
import * as boards from '../server/boards.js';
import * as game from '../server/game.js';
import * as daily from '../server/daily.js';
import * as myths from '../server/myths.js';
import {stats} from '../server/admin.js';
const player=(db,email)=>Number(db.prepare('INSERT INTO players(email,created_at,settled_at) VALUES(?,?,?)').run(email,Date.now(),Date.now()).lastInsertRowid);

test('practice uses real waves and a wall changes the outcome',()=>{
  assert.ok(game.firstDawn(false).lost.length>0);
  assert.equal(game.firstDawn(true).flooded,0);
  assert.ok(game.firstDawn(true).record.frames.length>1);
});
test('private games never match publicly and require their code',()=>{
  const db=openDb(':memory:'), a=player(db,'a'), b=player(db,'b'), c=player(db,'c');
  const room=boards.create(db,a,'quick',Date.now(),true);
  const code=boards.boardSummary(db,room).code;
  boards.join(db,a,room.id,'atlas','Ad',Date.now(),code);
  assert.equal(boards.lobby(db,b).open.length,0);
  assert.throws(()=>boards.join(db,b,room.id,'azaes','Bo'),/invitation/);
  assert.notEqual(boards.quickPlay(db,c,'quick','atlas','Cy').id,room.id);
  boards.join(db,b,room.id,'azaes','Bo',Date.now(),code);
  assert.equal(room.day_secs,36);
  assert.equal(boards.boardSummary(db,room).players.length,2);
  const income=game.incomeOf(db,a);
  assert.ok(income.stone>income.timber);
  db.close();
});
test('claim needs same browser, preserves player, rotates sessions and cannot be reused',()=>{
  const db=openDb(':memory:'), a=player(db,'guest:a'),b=player(db,'guest:b'),now=Date.now();
  const token=new URL(auth.createLoginLink(db,'one@example.com','http://localhost',now)).searchParams.get('token');
  db.prepare('INSERT INTO guest_claims VALUES (?,?)').run(token,a);
  db.prepare('INSERT INTO sessions(token,player_id,expires_at) VALUES (?,?,?)').run('old',a,now+5000);
  assert.ok(auth.redeemLoginToken(db,token,now,b).wrongBrowser);
  const result=auth.redeemLoginToken(db,token,now,a);
  assert.equal(result.playerId,a);
  assert.equal(auth.playerFromSession(db,'old',now),null);
  assert.equal(auth.redeemLoginToken(db,token,now,a),null);
  assert.equal(game.getPlayer(db,a).email,'one@example.com');
  db.close();
});
test('wall plans respect obstacles, resources, move count and wave width',()=>{
  const db=openDb(':memory:'),id=player(db,'a'),now=Date.now();
  game.joinHouse(db,id,'Keeper','atlas',now);
  const before=game.playerView(db,id,now);
  assert.throws(()=>game.buildWallPlan(db,id,7,now));
  game.buildWallPlan(db,id,1,now);
  const after=game.playerView(db,id,now);
  assert.equal(after.movesLeft,before.movesLeft);
  assert.equal(after.resources.stone,before.resources.stone-4);
  assert.equal(after.seaWall.height,1);
  const plan=game.wallPlan([{bx:0,by:0,kind:'home'}],{side:'left',floodHeight:6},0);
  assert.ok(plan.blocked);assert.equal(plan.spots.length,12);
  db.close();
});
test('myths offer equal total goods, reveal a second warning and reject stale attempts',()=>{
  const db=openDb(':memory:'),id=player(db,'a'),now=boards.EPOCH;
  boards.quickPlay(db,id,'quick','mneseus','Keeper');
  const v=game.playerView(db,id,now);
  assert.ok(v.forecast[0].houses);assert.equal(v.forecast[1].kind,null);
  const t=daily.todayView(db,id,now);
  const correct=myths.MYTHS.find(m=>m.id===t.myth.id).answer;
  const total=x=>Object.values(x).reduce((a,b)=>a+b,0);
  assert.equal(total(t.offerings.masonry),total(t.offerings.harvest));
  assert.throws(()=>daily.answer(db,id,correct,now,'harvest','stale'));
  const r=daily.answer(db,id,correct,now,'masonry',t.myth.id);
  assert.deepEqual(r.paid,t.offerings.masonry);
  assert.ok(game.playerView(db,id,now).forecast[1].kind);
  assert.throws(()=>daily.answer(db,id,correct,now));
  db.close();
});
test('real calendar return counts ignore virtual time and incomplete days',()=>{
  const db=openDb(':memory:'),now=Date.now(),d=Math.floor(now/86400000);
  db.prepare('INSERT INTO starts VALUES (1,?,1),(2,?,0)').run(d-8,d);
  db.prepare('INSERT INTO visits VALUES (1,?)').run(d-1);
  const r=stats(db,now).retention;
  assert.deepEqual(r.map(x=>[x.eligible,x.returned]),[[1,0],[1,1],[0,0]]);
  db.close();
});

test('startup preserves every current building, including sea walls and ruins',async()=>{
  const {migrate}=await import('../server/db.js');
  const {BUILDINGS}=await import('../server/settlement.js');
  const db=openDb(':memory:'),pid=player(db,'wall-test');
  const kinds=Object.keys(BUILDINGS).sort();
  kinds.forEach((kind,i)=>db.prepare('INSERT INTO plot_blocks(player_id,bx,by,kind) VALUES(?,?,?,?)').run(pid,i%12,Math.floor(i/12),kind));
  migrate(db);migrate(db);
  assert.deepEqual(db.prepare('SELECT kind FROM plot_blocks WHERE player_id=? ORDER BY kind').all(pid).map(r=>r.kind),kinds);
  db.close();
});
