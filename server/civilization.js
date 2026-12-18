import { chart,travel } from '../public/routes.js';
import { shores } from './world.js';
import { GameError,gameDay,calOf,settle,useMove,storeCapOf } from './game.js';
const fail=msg=>{throw new GameError(msg)};
const resources=['food','stone','timber'];
const stages=['Coastal camp','Fishing village','Fortified town','Temple city','Megalithic capital'];
const climate=[
 ['High tides','food',18,'Spring shoals teem with fish.'],
 ['Amber winds','timber',14,'Storms wash cedar onto the strand.'],
 ['Volcanic winter','stone',15,'Basalt lies exposed on the coast.']
];
const tree={
 sail:[2,null,6,6,0,'Sailing','Reach the outer islands and fish once per dawn.'],
 craft:[3,null,12,4,0,'Polygonal masonry','New sea walls include earthquake clamps.'],
 drill:[3,null,4,12,0,'Garrison','Choose shields or a fortified tower line.'],
 stars:[4,'sail',6,4,1,'Star charts','Reveal the entire disaster calendar.'],
 arches:[4,'craft',10,8,1,'Reinforced arches','Homes and workshops gain 40% siege strength.'],
 chamber:[5,'arches',14,10,2,'Underground archive','Protect a second discovery for your heirs.'],
 refuge:[5,'stars',10,18,2,'High refuge','Keep at least 90% of your people after the Flood.']
};
const fresh=()=>({stage:1,tech:[],visited:[],formation:'standard',survey:[],dug:[]});
export function state(db,p){
 const row=db.prepare('SELECT data FROM civilizations WHERE pid=? AND board=?').get(p.id,p.board_id||0);
 return row?JSON.parse(row.data):fresh();
}
function save(db,p,s){db.prepare('INSERT OR REPLACE INTO civilizations VALUES (?,?,?)').run(p.id,p.board_id||0,JSON.stringify(s));}
export function stageOf(cells,hauled){
 const n=cells.filter(c=>!['banner','ruin'].includes(c.kind)).length;
 const has=k=>cells.some(c=>c.kind===k);
 if(n<2)return 1;
 if(n<5)return 2;
 if(n<9||!(has('temple')||has('observatory')))return 3;
 return n>=14&&hauled>=3?5:4;
}
function local(db,p,now) {
 const s=state(db,p),bid=p.board_id||0, cal=calOf(db,p);
 const season=bid?1:cal.seasonOf(cal.seasonDay(gameDay(now)));
 const year=bid?bid:season;
 if(season!==s.season){s.season=season;s.visited=[];s.survey=[];s.dug=[];}
 const cells=db.prepare('SELECT kind FROM plot_blocks WHERE player_id=?').all(p.id);
 const stage=Math.max(s.stage,stageOf(cells,p.hauled));
 if(stage!==s.stage){s.stage=stage;save(db,p,s);}
 return {s,bid,season,year,climate:climate[(year-1)%3]};
}
export function preserve(db,p,n,tier,score,cells){
 if(p.npc||p.bot)return;
 const s=state(db,p);
 const monument={name:p.name,house:p.house,score,tier,tech:s.tech,archive:s.tech.includes('chamber'),stage:Math.max(s.stage,stageOf(cells,p.hauled)),buildings:cells.map(c=>[c.bx,c.by,c.kind])};
 db.prepare('INSERT OR IGNORE INTO monuments(pid,board,season,data) VALUES(?,?,?,?)').run(p.id,p.board_id||0,n,JSON.stringify(monument));
}
function ruins(db,p,bid,season){
 // Private games only export their owner's history to that player.
 return db.prepare(`SELECT m.id,m.pid,m.season,m.data FROM monuments m WHERE
   NOT (m.board=? AND m.season>=?) AND (m.pid=? OR NOT EXISTS(SELECT 1 FROM rooms WHERE board=m.board))
   ORDER BY (m.pid=?) DESC,m.id DESC LIMIT 12`).all(bid,season,p.id,p.id).map(r=>({id:r.id,season:r.season,own:r.pid===p.id,...JSON.parse(r.data)}));
}
export function view(db,p,now){
 const {s,bid,season,year,climate}=local(db,p,now);
 const peers=db.prepare('SELECT id,name,house FROM players WHERE COALESCE(board_id,0)=? AND house IS NOT NULL AND npc=0 AND bot=0 AND id<>? ORDER BY id').all(bid,p.id);
 const offers=db.prepare('SELECT * FROM diplomacy WHERE board=? AND season=? AND (sender=? OR receiver=?)').all(bid,season,p.id,p.id);
 const collection=db.prepare('SELECT item FROM artifacts WHERE pid=? ORDER BY rowid DESC').all(p.id).map(x=>x.item);
 return {...s,stageName:stages[s.stage-1],stages,tree,peers,offers,collection,ruins:ruins(db,p,bid,season).map(m=>s.dug.includes(m.id)?m:{id:m.id,name:m.name,house:m.house,own:m.own,season:m.season,buildings:m.buildings}),climate,year,day:gameDay(now)};
}
function pay(db,p,stone,timber,ore){
 if(p.stone<stone||p.timber<timber||p.ore<ore)fail('Gather the required supplies first.');
 db.prepare('UPDATE players SET stone=stone-?,timber=timber-?,ore=ore-? WHERE id=?').run(stone,timber,ore,p.id);
}
function relic(db,p,item){
 db.prepare('INSERT OR IGNORE INTO artifacts VALUES (?,?)').run(p.id,item);
}
function give(db,p,key,qty){
 const added=Math.max(0,Math.min(qty,Math.floor(storeCapOf(db,p.id)-p[key])));
 db.prepare('UPDATE players SET '+key+'='+key+'+? WHERE id=?').run(added,p.id);
 return added;
}
export function act(db,id,b,now){
 const p=settle(db,id,now);
 if(!p.house || (p.board_id && db.prepare("SELECT status FROM boards WHERE id=?").get(p.board_id)?.status!=='live'))fail('Enter an active settlement first.');
 const {s,bid,season,year,climate}=local(db,p,now);
 const day=gameDay(now), has=k=>s.tech.includes(k);
 let note='';
 if(b.op==='learn'){
   if(!Object.hasOwn(tree,b.key)||typeof b.key!=='string')fail('Unknown technology.');
   const [stage,parent,stone,timber,ore,name]=tree[b.key];
   if(s.stage<stage||parent&&!has(parent)||has(b.key)) fail('Check the prerequisites.');
   pay(db,p,stone,timber,ore);s.tech.push(b.key);note=name+' learned.';
 }else if(b.op==='formation'){
   if(!has('drill')||!['shields','towers','standard'].includes(b.key))fail('Study Garrison first.');
   s.formation=b.key;note='Defences changed for future raids.';
 }else if(b.op==='survey'){
   if(!shores.some(h=>h.house===b.key)||b.key===p.house||s.survey.includes(b.key))fail('Choose uncharted land.');
   useMove(db,p,now);s.survey.push(b.key);note='Scouts mapped the coast.';
 }else if(b.op==='fish'||b.op==='sail'){
   if(!has('sail'))fail('Learn Sailing first.');
   if(b.op==='fish'){
     if(s.fished===day)fail('Your fishing crew returns at dawn.');
     const n=give(db,p,'food',climate[1]==='food'?12:8);
     if(!n)fail('Your stores are full.');
     s.fished=day;note='Fishing boats brought in '+n+' food.';
   }else{
     const site=shores.find(x=>x.house===b.key);
     if(!site||s.visited.includes(b.key))fail('Choose an unvisited island.');
     const trip=travel(chart(true,year+shores.indexOf(site)),b.path);
     if(!trip?.won)fail('Reach the harbour first.');
     useMove(db,p,now);s.visited.push(b.key);
     if(!s.survey.includes(b.key))s.survey.push(b.key);
     const item=site.relic+' · '+climate[0];relic(db,p,item);
     const requested=climate[2]+trip.bonus,received=give(db,p,climate[1],requested);
     note='Recovered '+item+' and '+received+' '+climate[1]+'.'
       +(trip.victories?' Defeated '+trip.victories+(trip.victories===1?' corsair.':' corsairs.'):'')
       +(received<requested?' Storage limit reached.':'');
   }
 }else if(b.op==='dig'){
   const m=ruins(db,p,bid,season).find(x=>x.id===b.id);
   if(!m||s.dug.includes(m.id)||s.dug.length>=3)fail('No more excavation here this season.');
   const trip=travel(chart(false,m.id,m.buildings),b.path);
   if(!trip?.won)fail('Find all three seals and reach the archive.');
   if(b.legacy!=null&&(!trip.chamber||!['plans','tools'].includes(b.legacy)))fail('Unlock the inner chamber first.');
   useMove(db,p,now);s.dug.push(m.id);
   const item=m.name+' · '+m.house+' tablet #'+m.id+' · '+m.tier+' · '+m.score+' points · '+stages[m.stage-1];
   relic(db,p,item); note='Unearthed '+item+'.';
   const plans=trip.chamber&&b.legacy!=='tools';
   const inherited=[];
   for(let i=0;i<(m.archive?2:1)+Number(plans);i++){
     const next=m.tech.find(k=>Object.hasOwn(tree,k)&&!has(k)&&!inherited.includes(k)&&s.stage>=tree[k][0]&&(!tree[k][1]||has(tree[k][1])||inherited.includes(tree[k][1])));
     if(!next)break;
     inherited.push(next);
   }
   if(trip.chamber){
     const heirloom=(plans?'Architect’s scroll':'Mason’s hammer')+' · '+m.name+' #'+m.id;
     relic(db,p,heirloom);
     note+=' '+heirloom+'.';
     if(!plans)note+=' +'+give(db,p,'stone',12)+' stone.';
   }
   if(inherited.length){s.tech.push(...inherited);note+=' Recovered '+inherited.map(k=>tree[k][5]).join(' and ')+'.';}
   if(!inherited.length||trip.bonus)note+=' Recovered '+give(db,p,'ore',trip.bonus+(inherited.length?0:1)+(plans&&inherited.length<=(m.archive?2:1)?1:0))+' ore.';
 }else {
   const peer=db.prepare('SELECT * FROM players WHERE id=? AND COALESCE(board_id,0)=? AND npc=0 AND bot=0 AND house IS NOT NULL').get(Number(b.peer),bid);
   if(!peer||peer.id===id)fail('Choose another player in this game.');
   const pair=[id,peer.id];
   const q=db.prepare('SELECT * FROM diplomacy WHERE board=? AND season=? AND sender IN (?,?) AND receiver IN (?,?)').all(bid,season,...pair,...pair);
   if(b.op==='offer'||b.op==='pact'){
     if(q.some(o=>o.kind===b.op))fail('An agreement already exists.');
     if(b.op==='offer'&&(s.stage<2||!resources.includes(b.give)||!resources.includes(b.want)||b.give===b.want||p[b.give]<10))fail('Choose different goods and hold at least 10 to trade.');
     if(b.op==='pact'&&db.prepare("SELECT 1 FROM raids WHERE status='live' AND attacker_id IN (?,?) AND defender_id IN (?,?)").get(...pair,...pair))fail('Finish the raid first.');
     db.prepare('INSERT INTO diplomacy(board,season,sender,receiver,kind,give,want) VALUES(?,?,?,?,?,?,?)').run(bid,season,id,peer.id,b.op,b.op==='offer'?b.give:null,b.op==='offer'?b.want:null);
     note='Proposal sent.';
   }else{
     const o=q.find(r=>r.id===b.id);
     if(!o)fail('This proposal has expired.');
     if(b.op==='accept'&&o.receiver===id&&!o.active){
       if(o.kind==='pact'){
         if(db.prepare("SELECT 1 FROM raids WHERE status='live' AND attacker_id IN (?,?) AND defender_id IN (?,?)").get(...pair,...pair))fail('Finish the raid first.');
         db.prepare('UPDATE diplomacy SET active=1 WHERE id=?').run(o.id);
         note='Alliance sealed. Neither side can raid the other.';
       }else{
         const other=settle(db,peer.id,now);
         if(s.stage<2||p[o.want]<10||other[o.give]<10||p[o.give]+10>storeCapOf(db,id)||other[o.want]+10>storeCapOf(db,other.id))fail('Both players need a village, supplies and space for 10.');
         for(const [pid,plus,minus] of [[id,o.give,o.want],[other.id,o.want,o.give]])db.prepare(`UPDATE players SET ${plus}=${plus}+10,${minus}=${minus}-10 WHERE id=?`).run(pid);
         db.prepare('DELETE FROM diplomacy WHERE id=?').run(o.id);
         note='Trade complete.';
       }
     }else if(b.op==='cancel'){
       db.prepare('DELETE FROM diplomacy WHERE id=?').run(o.id);note='Agreement closed.';
     }else fail('Only the recipient can accept.');
   }
   db.prepare('INSERT INTO events(player_id,at,text) VALUES(?,?,?)').run(peer.id,now,p.name+' · '+note);
 }
 save(db,p,s);
 db.prepare('INSERT INTO events(player_id,at,text) VALUES(?,?,?)').run(id,now,note);
 return note;
}
