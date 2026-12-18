import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openDb} from '../server/db.js';
import * as game from '../server/game.js';
import * as civ from '../server/civilization.js';
import * as raid from '../server/raid.js';
import {hpOf} from '../server/settlement.js';
import {LAYOUTS_FOR_TEST,ensureStrongholds,restore} from '../server/priesthood.js';
import {originalIsland,shores} from '../server/world.js';
import {migrateCoast} from '../server/coast.js';
const now=Date.parse('2026-12-11T18:00Z');
function village(db,house='atlas'){
 const pid=db.prepare('INSERT INTO players(email,created_at,settled_at) VALUES (?,?,?)').run(house+'@example.com',now,now).lastInsertRowid;
 game.joinHouse(db,pid,'Captain '+pid,house,now);
 db.prepare('UPDATE players SET stone=50,food=50,timber=50,ore=5 WHERE id=?').run(pid);
 for(const i of [0,1])game.placeBlock(db,pid,i,0,'home',now);
 return pid;
}
test('A direct hit damages a tower, a clean miss leaves the late fortress intact',()=>{
 const raw=LAYOUTS_FOR_TEST[2].map(([bx,by,kind])=>({bx,by,kind}));
 raw.push({bx:10,by:0,kind:'banner'});
 const cells=raw.map((c,id)=>({...c,id,hp:hpOf(raw,c)}));
 const level={cells,byId:Object.fromEntries(cells.map(c=>[c.id,c]))};
 const sim=power=>raid.simulate(level,[{power,angle:.65,ammo:'boulder'}],123,true);
 const miss=sim(.7),hit=sim(.5);
 assert.deepEqual(miss.destroyed,[]);
 assert.ok(miss.records[0].events.every(e=>e[1]==='land'&&e[2]>12));
 assert.ok(hit.destroyed.length>0);
 assert.equal(hit.records[0].events[0][1],'land');
 assert.deepEqual(sim(.5).destroyed,hit.destroyed);
});
test('All five stages, research, land and sea exploration, artifacts and inheritance',()=>{
 const db=openDb(':memory:'),pid=village(db);
 const run=b=>civ.act(db,pid,b,now),view=()=>civ.view(db,game.getPlayer(db,pid),now);
 for(const [n,i] of [[0,1],[2,2],[5,3],[9,4],[14,5]])assert.equal(civ.stageOf(Array(n).fill({kind:'temple'}),3),i);
 assert.equal(view().stage,2);
 assert.throws(()=>run({op:'learn',key:'stars'}));
 run({op:'learn',key:'sail'});
 assert.equal(game.getPlayer(db,pid).stone,40);
 run({op:'fish'});assert.throws(()=>run({op:'fish'}));
 assert.throws(()=>run({op:'sail',key:'azaes'}));
 const route='RRRRRRPRRRPRRR';
 const year=view().year;
 const dy=1+(year+3)%7-4;
 run({op:'sail',key:'azaes',path:route+(dy>0?'D':'U').repeat(Math.abs(dy))});assert.throws(()=>run({op:'sail',key:'azaes'}));
 run({op:'survey',key:'mneseus'});
 assert.equal(view().collection.length,1);
 const past=village(db,'gadeirus');
 civ.act(db,past,{op:'learn',key:'sail'},now);
 civ.preserve(db,{...game.getPlayer(db,past),board_id:7},1,'Survived',72,[]);
 const m=view().ruins[0];assert.throws(()=>run({op:'dig',id:m.id}));run({op:'dig',id:m.id,path:'UURRRRDDDDRRRRUUUURRRRDD'});assert.equal(view().collection.length,2);
 assert.throws(()=>run({op:'dig',id:m.id}));
 for(const s of shores)assert.notEqual(game.island[s.y*64+s.x].terrain,'water');
 db.close();
});
test('Trades settle once, pacts stop raids and four bosses have individual specialties',()=>{
 const db=openDb(':memory:'),a=village(db),b=village(db,'azaes');
 const play=(id,op,args={})=>civ.act(db,id,{op,peer:id===a?b:a,...args},now);
 const player=id=>game.getPlayer(db,id);
 play(a,'offer',{give:'stone',want:'timber'});
 const id=civ.view(db,player(b),now).offers[0].id;
 assert.throws(()=>play(a,'accept',{id}));
 play(b,'accept',{id});assert.equal(player(a).stone,36);assert.equal(player(b).stone,56);
 assert.throws(()=>play(b,'accept',{id}));
 play(b,'pact');play(a,'accept',{id:civ.view(db,player(a),now).offers[0].id});
 assert.match(raid.raidCheck(db,player(a),player(b),now),/alliance/);
 ensureStrongholds(db,now);
 const bosses=new Set();
 for(const {id} of db.prepare('SELECT id FROM players WHERE npc=1').all()){
  restore(db,id,now);const r=raid.start(db,a,id,now,{practice:true});
  bosses.add(r.boss[0]);raid.finish(db,r.id,a,now);
 }
 assert.equal(bosses.size,4);db.close();
});
test('An old field crew keeps its resource and a drowned home relocates only once',()=>{
 const db=openDb(':memory:'),id=village(db),old=originalIsland();
 const field=old.find(t=>t.region==='atlas'&&t.terrain==='farm');
 db.prepare('INSERT INTO crews(player_id,x,y,villagers) VALUES (?,?,?,2)').run(id,field.x,field.y);
 db.prepare('UPDATE players SET plot_x=0,plot_y=0 WHERE id=?').run(id);
 db.exec('DROP TABLE coast_v3');migrateCoast(db);
 const p=game.getPlayer(db,id);
 assert.notEqual(game.island[p.plot_y*64+p.plot_x].terrain,'water');
 const c=db.prepare('SELECT * FROM crews WHERE player_id=?').get(id);
 assert.equal(game.island[c.y*64+c.x].terrain,'farm');
 migrateCoast(db);assert.deepEqual(game.getPlayer(db,id),p);db.close();
});
