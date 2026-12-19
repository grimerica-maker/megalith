import {inherit} from '../public/inheritance.js';
import {hazards,beginWatch,watchView,stormAt,impact} from './watch.js';
import {cellsOf,boardRow,rememberFallen} from './game.js';
import {invalidTrade,terms} from '../public/terms.js';
import {voyageLog} from '../public/discoveries.js';
import { chart,travel } from '../public/routes.js';
import { shores } from './world.js';
import { GameError,gameDay,calOf,settle,useMove,storeCapOf } from './game.js';
const fail=msg=>{throw new GameError(msg)};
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
const haulTarget=3;
const thresholds=[0,2,5,9,14];
export function progress(cells,hauled){
 const blocks=cells.filter(c=>!['banner','ruin'].includes(c.kind)).length;
 const sacred=cells.some(c=>c.kind==='temple'||c.kind==='observatory');
 return {blocks,sacred,hauled,thresholds,haulTarget};
}
export function stageOf(cells,hauled){
 const {blocks,sacred}=progress(cells,hauled);
 return stageFromCounts(blocks,sacred,hauled);
}
export function stageFromCounts(n,hasTemple,hauled){
 if(n<thresholds[1])return 1;
 if(n<thresholds[2])return 2;
 if(n<thresholds[3]||!hasTemple)return 3;
 return n>=thresholds[4]&&hauled>=haulTarget?5:4;
}
function local(db,p,now) {
 const s=state(db,p),bid=p.board_id||0, cal=calOf(db,p);
 const season=bid?1:cal.seasonOf(cal.seasonDay(gameDay(now)));
 const year=bid?bid:season;
 if(season!==s.season){s.season=season;s.visited=[];s.logbook={};s.survey=[];s.dug=[];delete s.bequest;delete s.gift;}
 const cells=db.prepare('SELECT kind FROM plot_blocks WHERE player_id=?').all(p.id);
 const stage=Math.max(s.stage,stageOf(cells,p.hauled));
 if(stage!==s.stage){s.stage=stage;save(db,p,s);}
 return {s,bid,season,year,cells,climate:climate[(year-1)%3]};
}
export function preserve(db,p,n,tier,score,cells,outcome){
 if(p.npc||p.bot)return;
 const s=state(db,p);
 // The island may catch up multiple seasons in one request. A will is
 // specific to its original season and must never be copied to later Floods.
 const bequest=s.season===n?s.bequest:undefined;
 const monument={bequest,outcome,name:p.name,house:p.house,score,tier,tech:s.tech,archive:s.tech.includes('chamber'),stage:Math.max(s.stage,stageOf(cells,p.hauled)),buildings:cells.map(c=>[c.bx,c.by,c.kind])};
 db.prepare('INSERT OR IGNORE INTO monuments(pid,board,season,data) VALUES(?,?,?,?)').run(p.id,p.board_id||0,n,JSON.stringify(monument));
}
function ruins(db,p,bid,season){
 // Private games only export their owner's history to that player.
 return db.prepare(`SELECT m.id,m.pid,m.season,m.data FROM monuments m WHERE
   NOT (m.board=? AND m.season>=?) AND (m.pid=? OR NOT EXISTS(SELECT 1 FROM rooms WHERE board=m.board))
   ORDER BY (m.pid=?) DESC,m.id DESC LIMIT 12`).all(bid,season,p.id,p.id).map(r=>({id:r.id,season:r.season,own:r.pid===p.id,...JSON.parse(r.data)}));
}
// Lightweight succession records include older generations outside the
// twelve explorable sites. Older saves follow the preceding ruler by default.
function lineage(db,p,bid,season){
 const rows=db.prepare(`SELECT id,json_extract(data,'$.name') AS name,json_extract(data,'$.house') AS house,
    json_extract(data,'$.bequest.parent') AS parent,json_extract(data,'$.bequest.title') AS title,
    json_extract(data,'$.stage') AS stage,json_extract(data,'$.tier') AS tier,json_extract(data,'$.score') AS score
    FROM monuments WHERE pid=? AND NOT (board=? AND season>=?) ORDER BY id`).all(p.id,bid,season);
 return rows.map((x,i)=>({...x,parent:x.parent??rows[i-1]?.id??null}));
}
function will(db,p,s,b,bid,season){
 if(b.board!==bid||b.season!==season)fail('Reopen Ancestors for the current season.');
 if(typeof b.title!=='string'||!/^[\p{L}\p{N} .’'–-]{1,32}$/u.test(b.title)||!b.title.trim())fail('Use a monument name of 1 to 32 letters, numbers or spaces.');
 const family=lineage(db,p,bid,season);
 if(family.length?!family.some(x=>x.id===b.parent):b.parent!==null)fail('Choose a ruler in your dynasty.');
 if(!Array.isArray(b.tablets)||b.tablets.length>(s.tech.includes('chamber')?2:1)||
    new Set(b.tablets).size!==b.tablets.length||b.tablets.some(k=>typeof k!=='string'||!Object.hasOwn(tree,k)||!s.tech.includes(k)))
   fail('Select distinct technologies you already know.');
 if(b.artifact!==null&&(typeof b.artifact!=='string'||!db.prepare('SELECT 1 FROM artifacts WHERE pid=? AND item=?').get(p.id,b.artifact)))
   fail('Select an artifact from your collection.');
 if(!['food','stone','timber'].includes(b.supply))fail('Choose a valid supply.');
 return {parent:b.parent,title:b.title.trim(),tablets:b.tablets,artifact:b.artifact,supply:b.supply};
}
// Enable only after a player has a chance to see warnings. Existing saves
// start with future days only. NPCs never have a private watch.
export function enableWatch(db,p,now,s=state(db,p)){
 if(!p.board_id||p.npc||s.weather)return;
 const board=boardRow(db,p);
 if(board?.kind!=='slow')return;
 const events=beginWatch(board,calOf(db,p).seasonDay(gameDay(now)));
 if(events){s.weather=events;save(db,p,s);}
}
export function resolveWeather(db,id,day,now){
 const p=db.prepare('SELECT * FROM players WHERE id=?').get(id);
 const s=state(db,p),e=s.weather?.find(x=>x.day===day&&!x.result);
 if(!e)return;
 db.exec('SAVEPOINT local_weather');
 try{
   const cells=cellsOf(db,id);
   e.result=impact(e,p,cells);
   const {block,loss,resource,message}=e.result;
   if(block){
     rememberFallen(db,id,block,now);
     db.prepare('DELETE FROM plot_blocks WHERE player_id=? AND bx=? AND by=?').run(id,block.bx,block.by);
   }
   if(loss)db.prepare('UPDATE players SET '+resource+'='+resource+'-? WHERE id=?').run(loss,id);
   save(db,p,s);
   const title=hazards[e.kind].title;
   db.prepare('INSERT INTO events(player_id,at,text) VALUES(?,?,?)').run(id,now,title+' · Day '+day+' · '+message);
   db.exec('RELEASE local_weather');
 }catch(err){
   db.exec('ROLLBACK TO local_weather; RELEASE local_weather');
   throw err;
 }
}
export function view(db,p,now,showWatch=false){
 const {s,bid,season,year,climate,cells}=local(db,p,now);
 const peers=db.prepare('SELECT id,name,house FROM players WHERE COALESCE(board_id,0)=? AND house IS NOT NULL AND npc=0 AND bot=0 AND id<>? ORDER BY id').all(bid,p.id);
 const offers=db.prepare('SELECT * FROM diplomacy WHERE board=? AND season=? AND (sender=? OR receiver=?)').all(bid,season,p.id,p.id);
 const collection=db.prepare('SELECT item FROM artifacts WHERE pid=? ORDER BY rowid DESC').all(p.id).map(x=>x.item);
 const sites=ruins(db,p,bid,season);
 const ancestors=sites.filter(m=>m.own);
 const family=lineage(db,p,bid,season),generations=family.length;
 const dynasty=ancestors.map(({id,stage,score,tier,tech,outcome,bequest,archive})=>({id,stage,score,tier,tech,outcome,bequest,archive}));
 if(showWatch)enableWatch(db,p,now,s);
 const {weather,...visible}=s;
 const watch=showWatch&&weather?watchView(weather,calOf(db,p).seasonDay(gameDay(now)),p,cellsOf(db,p.id)):null;
 if(watch){
   let changed=false;
   for(const e of watch.entries)if(e.goal){
     const record=weather.find(x=>x.day===e.day);
     if(record.recovered)e.goal.done=true;
     else if(e.goal.done){record.recovered=true;changed=true;}
   }
   if(changed)save(db,p,s);
 }
 return {...visible,watch,progress:progress(cells,p.hauled),stageName:stages[s.stage-1],stages,tree,peers,offers,collection,generations,dynasty,family,
   ruins:sites.map(({outcome,bequest,...m})=>s.dug.includes(m.id)?m:{id:m.id,name:m.name,house:m.house,own:m.own,season:m.season,buildings:m.buildings}),climate,year,day:gameDay(now)};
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
 const today=calOf(db,p).seasonDay(day);
 const rough=stormAt(s.weather,today);
 if(b.op==='bequeath'){
   s.bequest=will(db,p,s,b,bid,season);
   note='Monument saved · '+s.bequest.title+'. You can revise it until the Flood.';
 }else if(b.op==='prepare'){
   const plan=watchView(s.weather,today,p,cellsOf(db,id))?.entries.find(e=>e.day===b.day);
   if(!plan||plan.day<=today||plan.prepared||plan.result||b.kind!==plan.kind||bid!==b.board)
     fail('Check the current warning before preparing.');
   if(p[plan.cost]<plan.amount)fail('Gather more '+plan.cost+' first.');
   db.prepare('UPDATE players SET '+plan.cost+'='+plan.cost+'-? WHERE id=?').run(plan.amount,id);
   s.weather.find(e=>e.day===plan.day).prepared=true;
   note=plan.title+' · Protection ready for day '+plan.day+'.';
 }else if(b.op==='learn'){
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
 }else if(b.op==='fish'||b.op==='sail'||b.op==='retrace'){
   if(!has('sail'))fail('Learn Sailing first.');
   if(b.op==='fish'){
     if(s.fished===day)fail('Your fishing crew returns at dawn.');
     const n=give(db,p,'food',(climate[1]==='food'?12:8)/(rough?2:1));
     if(!n)fail('Your stores are full.');
     s.fished=day;note='Fishing boats brought in '+n+' food.';
   }else{
     const site=shores.find(x=>x.house===b.key);
     const revisit=b.op==='retrace';
     if(!site||s.visited.includes(b.key)!==revisit)fail(revisit?'Land on this island first.':'Choose an unvisited island.');
     const trip=travel(chart(true,year+shores.indexOf(site)),b.path);
     if(!trip?.won)fail('Reach the harbour first.');
     s.logbook??={};
     s.logbook[b.key]=voyageLog(b.key,trip,s.logbook[b.key]);
     if(revisit){
       note='Log updated · '+s.logbook[b.key].found.length+'/2 discoveries. No move spent.';
     }else{
       useMove(db,p,now);s.visited.push(b.key);
       if(!s.survey.includes(b.key))s.survey.push(b.key);
       const item=site.relic+' · '+climate[0];relic(db,p,item);
       const requested=climate[2]-(rough?4:0)+trip.bonus,received=give(db,p,climate[1],requested);
       note='Recovered '+item+' and '+received+' '+climate[1]+'.'
         +(trip.victories?' Defeated '+trip.victories+(trip.victories===1?' corsair.':' corsairs.'):'')
         +(received<requested?' Storage limit reached.':'');
     }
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
   const inherited=inherit(tree,s.stage,s.tech,m.own?m:{...m,bequest:null},plans);
   if(m.own&&trip.chamber&&m.bequest?.artifact&&!s.gift){
     const key=m.bequest.supply;
     if(['stone','food','timber'].includes(key)){
       const n=give(db,p,key,4);
       if(n){
         s.gift={id:m.id,amount:n,resource:key};
         note+=' Family cache · +'+n+' '+key+'.';
       }else note+=' No space for the family cache.';
     }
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
   if(['offer','counter','pact'].includes(b.op)){
     const pact=b.op==='pact',kind=pact?'pact':'offer';
     const existing=q.find(o=>o.kind===kind);
     if(b.op==='counter'){
       if(!existing||existing.receiver!==id||existing.id!==b.id)fail('Only the recipient of a current offer can counter.');
     }else if(existing)fail('An agreement already exists.');
     const {give,want,give_qty:g,want_qty:w}=terms(b);
     if(pact){
       if(peer.house===p.house)fail('Your House already protects both settlements.');
       if(db.prepare("SELECT 1 FROM raids WHERE status='live' AND attacker_id IN (?,?) AND defender_id IN (?,?)").get(...pair,...pair))fail('Finish the raid first.');
     }else{
       if(s.stage<2)fail('Reach a fishing village to trade.');
       const issue=invalidTrade(b,p,storeCapOf(db,id));
       if(issue)fail(issue);
     }
     if(existing)db.prepare('DELETE FROM diplomacy WHERE id=?').run(existing.id);
     db.prepare('INSERT INTO diplomacy(board,season,sender,receiver,kind,give,want,give_qty,want_qty) VALUES(?,?,?,?,?,?,?,?,?)')
       .run(bid,season,id,peer.id,kind,pact?null:give,pact?null:want,pact?10:g,pact?10:w);
     note=pact?'Alliance proposed.':(existing?'Counteroffer':'Offer')+' sent · '+g+' '+give+' for '+w+' '+want+'.';
   }else{
     const o=q.find(r=>r.id===b.id);
     if(!o)fail('This proposal has expired.');
     if(b.op==='accept'&&o.receiver===id&&!o.active){
       if(o.kind==='pact'){
         if(db.prepare("SELECT 1 FROM raids WHERE status='live' AND attacker_id IN (?,?) AND defender_id IN (?,?)").get(...pair,...pair))fail('Finish the raid first.');
         db.prepare('UPDATE diplomacy SET active=1 WHERE id=?').run(o.id);
         note='Alliance sealed. Neither side can raid the other.';
       }else{
         // An older client always displays ten for ten. Require the recipient's
         // displayed terms for negotiated amounts before transferring anything.
         const mine=terms(o,true);
         if((o.give_qty!==10||o.want_qty!==10)&&Object.keys(mine).some(k=>b[k]!==mine[k]))
           fail('Refresh the game and check the quantities before accepting.');
         const other=settle(db,peer.id,now);
         if(s.stage<2||local(db,other,now).s.stage<2)fail('Both settlements need a fishing village.');
         const issue=invalidTrade(mine,p,storeCapOf(db,id));
         if(issue)fail(issue);
         if(invalidTrade(o,other,storeCapOf(db,other.id)))fail('The other village lacks supplies or storage space. Counter or decline.');
         for(const [pid,deal] of [[id,mine],[other.id,o]]){
           const {give,want,give_qty:g,want_qty:w}=deal;
           db.prepare(`UPDATE players SET ${give}=${give}-?,${want}=${want}+? WHERE id=?`).run(g,w,pid);
         }
         db.prepare('DELETE FROM diplomacy WHERE id=?').run(o.id);
         note='Trade complete · '+o.give_qty+' '+o.give+' exchanged for '+o.want_qty+' '+o.want+'.';
       }
     }else if(b.op==='cancel'){
       db.prepare('DELETE FROM diplomacy WHERE id=?').run(o.id);note=o.active?'Alliance ended.':(o.kind==='pact'?'Alliance proposal':'Trade offer')+(o.sender===id?' withdrawn.':' declined.');
     }else fail('Only the recipient can accept.');
   }
   db.prepare('INSERT INTO events(player_id,at,text) VALUES(?,?,?)').run(peer.id,now,p.name+' · '+note);
 }
 save(db,p,s);
 db.prepare('INSERT INTO events(player_id,at,text) VALUES(?,?,?)').run(id,now,note);
 return note;
}
