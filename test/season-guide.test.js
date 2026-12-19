import test from 'node:test';
import assert from 'node:assert/strict';
import {seasonGuide,thickFor} from '../public/season-guide.js';
import {openDb} from '../server/db.js';
import * as auth from '../server/auth.js';
import * as game from '../server/game.js';
import * as boards from '../server/boards.js';
import * as civ from '../server/civilization.js';
import * as town from '../server/settlement.js';

const start=Date.parse('2026-12-11T22:05:17.327Z'), DAY=86400000;
const world={buildings:town.BUILDINGS};
function player(day=1) {
  return {
    board:{kind:'slow',status:'live'},dayClock:{days:28,day},house:'atlas',
    blocks:[],fallen:[],villagers:3,housing:4,nextRecruitCost:10,
    crews:[{res:'food',villagers:1},{res:'stone',villagers:1},{res:'timber',villagers:1}],
    resources:{stone:10,timber:15,food:16,ore:1},
    seaWall:{cols:[0,0,0]},seawallCost:4,dragon:{floodHeight:6,side:'left'},waveCut:0,
    movesLeft:3,partyReady:true,haulCost:{stone:10,timber:10,food:10},partyCost:{stone:25,timber:25,food:25},
    hauled:0,expeditions:[],myth:{done:false},lore:[],
    civ:{stage:1,tree:{sail:[2,null,6,6,0]},tech:[],visited:[]}
  };
}

test('Only live 28-day Civilization boards after onboarding show the guide',()=>{
  const p=player();
  for(const kind of ['quick','live']) assert.equal(seasonGuide({...p,board:{...p.board,kind}},world),null);
  for(const status of ['open','done']) assert.equal(seasonGuide({...p,board:{...p.board,status}},world),null);
  for(const overrides of [{board:null},{tutorial:{guided:true}},{tutorial:{step:'moves'}},{dayClock:null},
      {dayClock:{days:84,day:5}},{dayClock:{days:28,day:29}},{dayClock:{days:28,day:0}}])
    assert.equal(seasonGuide({...p,...overrides},world),null);
  assert.equal(seasonGuide(p,world).current.label,'Settle');
});

test('Every day belongs to exactly one week and planning changes no part of a save',()=>{
  for(let day=1;day<=28;day++){
    const p=player(day), before=structuredClone(p);
    const g=seasonGuide(p,world);
    assert.deepEqual(g.weeks.map(w=>w.label),['Settle','Explore','Fortify','Survive']);
    assert.equal(g.weeks.filter(w=>day>=w.start&&day<=w.end).length,1);
    assert.ok(g.current.start<=day && day<=g.current.end);
    assert.equal(g.current.goals.length,3);
    assert.deepEqual(p,before);
    assert.deepEqual(seasonGuide(JSON.parse(JSON.stringify(p)),world),g);
  }
});

test('The server board clock and chapter boundaries agree down to the last millisecond',()=>{
  const db=openDb(':memory:');
  const link=auth.createLoginLink(db,'player@example.test','http://x',start);
  const id=auth.redeemLoginToken(db,new URL(link).searchParams.get('token'),start).playerId;
  const waiting=boards.create(db,id,'slow',start-30000);
  boards.join(db,id,waiting.id,'atlas','Ezra',start-5000);
  const b=boards.start(db,waiting.id,start);
  for(const elapsed of [0,7*DAY-1,7*DAY,14*DAY-1,14*DAY,21*DAY-1,21*DAY,28*DAY-1]){
    const real=start+elapsed, now=boards.virtualNow(b,real);
    const v=game.playerView(db,id,now);
    const snapshot={...player(),...v,board:boards.boardSummary(db,b,real),
      civ:civ.view(db,game.getPlayer(db,id),now),dayClock:boards.dayClock(b,v,now,real)};
    const before=game.getPlayer(db,id), forecast=game.floodPreview(db,id,now);
    const g=seasonGuide(snapshot,world);
    assert.equal(g.active,Math.floor(elapsed/(7*DAY)));
    assert.equal(g.day,snapshot.board.day);
    assert.equal(g.weeks[3].goals[2].done,forecast.wallHeld);
    assert.equal(snapshot.movesLeft,elapsed===0?3:6);
    assert.deepEqual(game.getPlayer(db,id),before);
    assert.deepEqual(game.floodPreview(db,id,now),forecast);
  }
  db.close();
});

test('Homes and active crews reflect damage, empty sites and restaffing in later weeks',()=>{
  const p=player(16);
  p.blocks=[{kind:'home'}];p.villagers=5;
  const first=()=>seasonGuide(p,world).weeks[0];
  assert.equal(first().done,3);
  p.blocks=[{kind:'ruin'}];p.fallen=[{kind:'home'}];p.crews[0].villagers=0;
  assert.equal(first().done,1);
  assert.equal(first().goals[0].go,'settlement');
  assert.match(first().goals[2].detail,/food/);
  p.crews[0].villagers=1;assert.equal(first().done,2);
});

test('Sailing requires research and a real landing. Scouting alone is insufficient',()=>{
  const p=player(8);
  const goals=()=>seasonGuide(p,world).current.goals;
  assert.equal(goals()[0].go,'settlement');
  assert.equal(goals()[1].go,null);
  p.civ.stage=2;p.resources.stone=1;assert.equal(goals()[0].go,'gather');
  p.resources.stone=6;assert.equal(goals()[0].go,'research');
  p.civ.tech=['sail'];p.civ.survey=['atlas'];
  assert.equal(goals()[1].go,'voyages');
  assert.equal(goals()[1].done,false);
  p.civ.visited=['atlas'];p.lore=[{},{},{}];
  assert.equal(seasonGuide(p,world).current.done,3);
});

test('Wall objectives match actual column rules with and without the House stone ring',()=>{
  const p=player(22);
  for(const cut of [0,1]){
    p.waveCut=cut;
    for(const cols of [[8,0,0],[4,4,0],[5,5,0],[7,6,5],[6,6,6],[5,7,9]]){
      p.seaWall={cols};const g=seasonGuide(p,world);
      for(const [index,height] of [[2,4],[3,6-cut]]){
        const w=g.weeks[index].goals[2];
        assert.equal(thickFor(height),town.thickFor(height));
        assert.equal(w.done,town.wallHolds({cols},height));
        assert.ok(w.value<=w.target);
      }
    }
  }
  p.hauled=3;p.blocks=['tower','shelter','vault'].map(kind=>({kind}));
  assert.deepEqual(seasonGuide(p,world).weeks.slice(2).map(w=>w.done),[3,3]);
});

test('Empty banks respect previously opened expeditions and once-a-day work parties',()=>{
  const p=player(28);
  p.dayClock.final=true;
  p.movesLeft=0;
  p.civ.tech=['sail'];
  p.myth.done=true;
  p.expeditions=[{id:'temple',status:'new'}];
  p.resources={stone:35,timber:30,food:30,ore:2};
  const choices=()=>seasonGuide(p,world).weeks;
  assert.equal(choices()[1].goals[1].go,null);
  assert.equal(choices()[1].goals[2].go,null);
  assert.match(choices()[1].goals[2].detail,/before the Flood/);
  assert.equal(choices()[2].goals[1].go,'haul');
  assert.match(choices()[2].goals[1].detail,/no move/);
  p.expeditions[0].status='active';
  p.partyReady=false;
  assert.equal(choices()[1].goals[2].go,'exp:temple');
  assert.equal(choices()[2].goals[1].go,null);
  assert.equal(choices()[3].goals[1].go,'build:vault');
  p.resources.ore=0;
  assert.equal(choices()[3].goals[1].go,'gather');
});
