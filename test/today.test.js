import test from 'node:test';
import assert from 'node:assert/strict';
import {openDb} from '../server/db.js';
import * as auth from '../server/auth.js';
import * as game from '../server/game.js';
import * as boards from '../server/boards.js';
import * as daily from '../server/daily.js';
import {countdown,planDay} from '../public/today.js';

const start=Date.parse('2026-12-10T22:17:43.123Z'), day=86400000;
function seat(kind) {
  const db=openDb(':memory:');
  const url=auth.createLoginLink(db,'player@example.test','http://x',start);
  const pid=auth.redeemLoginToken(db,new URL(url).searchParams.get('token'),start).playerId;
  let b=null;
  if(kind) {
    b=boards.create(db,pid,kind,start-4000);
    boards.join(db,pid,b.id,'atlas','Tamar',start-2000);
    const waiting=game.playerView(db,pid,boards.EPOCH);
    assert.equal(boards.dayClock(b,waiting,boards.EPOCH,start-1),null);
    b=boards.start(db,b.id,start);
  } else game.joinHouse(db,pid,'Tamar','atlas',start);
  const view=real=>{
    const now=boards.virtualNow(b,real);
    const v=game.playerView(db,pid,now);
    return {...v,clock:boards.dayClock(b,v,now,real)};
  };
  return {db,pid,b,view};
}

for (const kind of ['quick','live','slow']) test(kind+' resets moves and myth exactly at the board boundary',()=>{
  const {db,pid,b,view}=seat(kind);
  const next=start+b.day_secs*1000;
  const old=view(next-1);
  assert.equal(old.movesLeft,3);
  assert.equal(old.clock.nextAt,next);
  assert.equal(old.clock.projected,6);
  assert.equal(boards.nextDawnIn(b,next-1),1);
  const myth=t=>daily.todayView(db,pid,boards.virtualNow(b,t)).myth.id;
  assert.notEqual(myth(next-1),myth(next));
  for (const real of [next,next+1,next+1500]) {
    const v=view(real);
    assert.equal(v.movesLeft,6);
    assert.equal(v.clock.saved,3);
    assert.equal(v.clock.day,2);
    assert.equal(v.clock.nextAt,next+b.day_secs*1000);
  }
  const end=start+b.day_secs*1000*b.days;
  const clock=boards.dayClock(b,old,boards.virtualNow(b,end-1),end-1);
  assert.equal(old.clock.floodAt,end);
  assert.equal(clock.nextAt,end);
  assert.equal(clock.final,true);
  assert.equal(clock.projected,null);
  assert.equal(boards.nextDawnIn(b,end),null);
  assert.equal(boards.dayClock({...b,status:'done'},old,boards.floodAt(b),end),null);
  db.close();
});

test('shared island uses local 06:00 even on a daylight saving change',()=>{
  const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:'America/Edmonton',hour:'2-digit',minute:'2-digit'});
  for(const date of ['2025-03-09','2025-11-02','2026-12-11']) {
    const midnight=Date.parse(date+'T00:00:00Z');
    const at=game.islandDawn(midnight);
    assert.equal(fmt.format(at),'06:00');
    assert.equal(game.gameDay(at),date);
    assert.notEqual(game.gameDay(at-1),date);
    assert.equal(game.islandDawn(at-1),at);
    assert.ok(game.islandDawn(at)>at);
  }
});

test('shared island can spend all six exactly once, then starts a fresh day with three',()=>{
  const {db,pid,view}=seat();
  const at=view(start).clock.nextAt;
  assert.equal(view(at-1).movesLeft,3);
  assert.equal(view(at).movesLeft,6);
  const stale=game.getPlayer(db,pid);
  for(let i=1;i<=6;i++){
    game.useMove(db,stale,at);
    const v=view(at);
    assert.equal(v.movesLeft,6-i);
    assert.equal(v.clock.saved,Math.max(0,3-i));
    assert.equal(v.clock.projected,Math.min(6,9-i));
  }
  assert.throws(()=>game.useMove(db,stale,at),/No moves/);
  assert.throws(()=>game.useMove(db,stale,at-1),/new day/);
  assert.equal(view(at+day).movesLeft,3);
  db.close();
});

test('a pre-upgrade untouched save retains its first dawn and early spending',()=>{
  for(const kind of [null,'slow']){
    const {db,pid,view}=seat(kind);
    db.prepare('UPDATE players SET moves_day=NULL WHERE id=?').run(pid);
    const v=view(start+day+1);
    assert.equal(v.movesLeft,6);
    const time=kind ? boards.EPOCH+day+1 : start+day+1;
    game.useMove(db,game.getPlayer(db,pid),time);
    assert.equal(view(start+day+2).movesLeft,5);
    db.close();
  }
});

test('Today uses building, raid and work costs even with no moves left',()=>{
  const {db,pid,view}=seat();
  const me={...view(start),goals:[],movesLeft:0,expeditions:[{id:'def',title:'Temple',status:'active'}],
    raidedToday:[],raidCost:{timber:45,food:10},myth:{done:false}};
  const world=game.worldView(db,start);
  world.plots.push({id:9999,npc:1});
  const plan=planDay(me,world,{kind:'surge'},false,false);
  const row=k=>plan.find(it=>it.go===k);
  assert.ok(row('myth').can && row('exp:def').can);
  assert.ok(row('fortify').can && !row('fortify').move);
  assert.match(row('fortify').note,/4 stone/);
  assert.match(row('build:shelter').note,/8 stone/);
  assert.match(row('raid').note,/45 timber/);
  assert.ok(plan.filter(it=>it.move).every(it=>!it.can));
  assert.ok(plan.some(it=>it.go==='haul' && !it.move && it.short));
  me.crews=[{res:'stone',villagers:0},{res:'food',villagers:0}];
  me.hungry=true;
  const returning=planDay(me,world,null,null,false).filter(it=>it.go==='gather');
  assert.ok(returning.some(it=>it.text.includes('quarry')));
  assert.ok(returning.every(it=>!it.move && it.can));
  assert.equal(countdown(1),'00:01');
  assert.equal(countdown(-1),'00:00');
  assert.equal(countdown(day),'24:00:00');
  db.close();
});

test('Final Flood guidance counts each column and prioritizes affordable protection without a move',t=>{
 const {db,pid,view}=seat('slow');t.after(()=>db.close());
 const me={...view(start),goals:[],movesLeft:0,expeditions:[],raidedToday:[],
   myth:{done:false},seaWall:{cols:[7,4,1]},blocks:[],resources:{stone:12,timber:6,ore:1,food:30}};
 const world=game.worldView(db,boards.EPOCH);
 const focus=ready=>planDay(me,world,{flood:true,need:6,thick:3},ready,false).find(x=>x.can&&!x.done);
 assert.equal(focus(false).go,'fortify');
 assert.match(focus(false).note,/7 more/);
 assert.equal(focus(true).go,'build:shelter');
 me.blocks.push({kind:'shelter'});
 assert.equal(focus(true).go,'build:vault');
 me.resources.ore=0;
 assert.equal(focus(true).go,'rehearse');
 assert.equal(me.movesLeft,0);
});
