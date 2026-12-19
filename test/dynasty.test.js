import test from 'node:test';
import assert from 'node:assert/strict';
import {openDb} from '../server/db.js';
import * as game from '../server/game.js';
import * as civ from '../server/civilization.js';
function setup(t){
 const db=openDb(':memory:');t.after(()=>db.close());
 const now=Date.parse('2026-12-11T18:00Z');
 function player(name){
  const id=db.prepare('INSERT INTO players(email,created_at,settled_at) VALUES (?,?,?)').run(name+'@example.test',now,now).lastInsertRowid;
  game.joinHouse(db,id,name,'atlas',now);
  return game.getPlayer(db,id);
 }
 return {db,now,a:player('Aria'),b:player('Bryn')};
}
test('dynasty stays private and a duplicate record cannot replace the first',t=>{
 const {db,now,a,b}=setup(t);
 const p={...a,board_id:95};
 civ.preserve(db,p,1,'held',26,[],{saved:4});
 civ.preserve(db,p,1,'lost',0,[]);
 const self=civ.view(db,a,now),other=civ.view(db,b,now);
 assert.equal(self.generations,1);
 assert.equal(self.dynasty[0].outcome.saved,4);
 assert.equal(other.generations,0);
 assert.equal(other.ruins.length,1);
 assert.equal(other.ruins[0].outcome,undefined);
 assert.equal(other.ruins[0].score,undefined);
});
test('old monuments keep their generation number beyond the twelve-site window',t=>{
 const {db,now,a}=setup(t);
 for(let i=1;i<=15;i++)civ.preserve(db,{...a,board_id:i},1,'held',i,[]);
 const c=civ.view(db,a,now);
 assert.equal(c.generations,15);assert.equal(c.dynasty.length,12);
 assert.equal(c.dynasty[0].score,15);assert.equal(c.dynasty[0].outcome,undefined);
});

const will={op:'bequeath',board:0,season:1,title:'Cairn of the Sun',parent:null,tablets:[],supply:'timber',artifact:null};
function plan(db,p,now){
 db.prepare('UPDATE players SET timber=65,stone=65,ore=6 WHERE id=?').run(p.id);
 for(let x=0;x<5;x++)game.placeBlock(db,p.id,x,0,'home',now);
 for(const key of ['sail','craft','drill'])civ.act(db,p.id,{op:'learn',key},now);
 db.prepare('INSERT INTO artifacts VALUES (?,?)').run(p.id,'Jade oar');
}
test('Monument edits cost no moves, reject unsupported choices and record the actual Flood',t=>{
 const {db,now,a,b}=setup(t);
 plan(db,a,now);
 const before=game.playerView(db,a.id,now);
 const set=patch=>civ.act(db,a.id,{...will,...patch},now);
 for(const patch of [{title:''},{title:'<img>'},{title:'A'.repeat(33)},{board:4},{season:2},{parent:8},{supply:'ore'},{artifact:'False idol'},{tablets:['stars']},{tablets:['sail','craft']},{tablets:['__proto__']}])
   assert.throws(()=>set(patch));
 set({title:'First draft'});
 set({artifact:'Jade oar',tablets:['craft']});
 assert.equal(game.playerView(db,a.id,now).movesLeft,before.movesLeft);
 assert.deepEqual(game.playerView(db,a.id,now).resources,before.resources);
 game.applyFlood(db,a.id,1,now);
 const row=JSON.parse(db.prepare('SELECT data FROM monuments WHERE pid=?').get(a.id).data);
 assert.equal(row.bequest.title,will.title);
 assert.deepEqual(row.bequest.tablets,['craft']);
 const survivors=game.cellsOf(db,a.id).filter(c=>c.kind!=='ruin').map(c=>[c.bx,c.by]);
 assert.deepEqual(row.outcome.standing.sort(),survivors.sort());
 assert.equal(row.outcome.saved,game.getPlayer(db,a.id).villagers);
 assert.equal(civ.view(db,b,now).family.length,0);
 civ.preserve(db,a,2,'Survived',5,[]);
 assert.equal(JSON.parse(db.prepare('SELECT data FROM monuments WHERE season=2').get().data).bequest,undefined);
});
test('Branch selection is owner-only and all generations remain in the family tree',t=>{
 const {db,now,a,b}=setup(t);
 for(let i=1;i<=15;i++)civ.preserve(db,{...a,board_id:i},1,'held',i,[]);
 const c=civ.view(db,a,now);
 assert.equal(c.family.length,15);assert.equal(c.family[14].parent,14);
 assert.equal(c.dynasty.length,12);
 assert.throws(()=>civ.act(db,b.id,{...will,parent:1},now));
 civ.act(db,a.id,{...will,parent:2},now);
 assert.equal(civ.view(db,a,now).bequest.parent,2);
});
test('Personal excavation prioritizes a tablet, checks chamber and pays one family cache per season',t=>{
 const {db,now,a,b}=setup(t);
 plan(db,a,now);
 const entry={...will,artifact:'Jade oar',tablets:['drill']};
 civ.act(db,a.id,entry,now);
 const old=civ.state(db,a);
 for(const board of [8,9,10]){
   db.prepare('INSERT INTO civilizations VALUES(?,?,?)').run(a.id,board,JSON.stringify(old));
   civ.preserve(db,{...a,board_id:board},1,'Survived',88,[]);
 }
 db.prepare('UPDATE civilizations SET data=? WHERE pid=? AND board=0').run(JSON.stringify({...old,tech:[]}),a.id);
 const path='UURRRRRUDDDDDRRRDRLUUUUURRRRDD';
 const dig=(who,id,route=path)=>civ.act(db,who.id,{op:'dig',id,path:route},now);
 const get=()=>game.getPlayer(db,a.id),start=get().timber;
 dig(a,1,'UURRRRDDDDRRRRUUUURRRRDD');
 assert.deepEqual(civ.state(db,a).tech,['drill']);
 assert.equal(get().timber,start);
 dig(a,3);assert.equal(get().timber,start+4);assert.equal(civ.state(db,a).gift.id,3);
 assert.throws(()=>dig(a,3));
 dig(a,2,path.replace(/[UD]/g,ch=>ch==='U'?'D':'U'));
 assert.equal(get().timber,start+4);
 dig(b,1);
 const other=civ.view(db,b,now);
 assert.equal(other.gift,undefined);
 assert.equal(other.family.length,0);
 assert.equal(other.ruins.find(x=>x.id===1).bequest,undefined);
 assert.equal(JSON.stringify(other).includes('Jade oar'),false);
});

test('Archive saves two unique tablets and a gated choice waits for its prerequisite within the same dig',async t=>{
 const {inherit}=await import('../public/inheritance.js');
 const {db,now,a}=setup(t);
 plan(db,a,now);
 const tree=civ.view(db,a,now).tree;
 const site={archive:true,tech:['drill','craft','arches','sail'],bequest:{tablets:['arches','craft']}};
 assert.deepEqual(inherit(tree,4,[],site),['craft','arches']);
 assert.deepEqual(inherit(tree,3,[],site),['craft','drill']);
 assert.deepEqual(inherit(tree,2,[],site),['sail']);
 assert.deepEqual(inherit(tree,4,[],site,true),['craft','arches','drill']);
 assert.deepEqual(inherit(tree,1,[],site,true),[]);
 const s=civ.state(db,a);
 s.tech.push('arches','chamber');
 db.prepare('UPDATE civilizations SET data=? WHERE pid=?').run(JSON.stringify(s),a.id);
 assert.throws(()=>civ.act(db,a.id,{...will,tablets:['craft','craft']},now));
 civ.act(db,a.id,{...will,tablets:['craft','arches']},now);
 assert.deepEqual(civ.state(db,a).bequest.tablets,['craft','arches']);
});
