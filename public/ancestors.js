import {cityAsset,styles} from './architecture.js';
import {inherit} from './inheritance.js';

function add(el,tag,text='',cls=''){
 const node=document.createElement(tag);
 node.textContent=text;
 if(cls)node.className=cls;
 el.append(node);
 return node;
}
function select(el,label,opts,value){
 const field=add(el,'label',label);
 const sel=add(field,'select');
 for(const [key,text] of opts)sel.add(new Option(text,key));
 sel.value=value;
 return sel;
}
const nameOf=(c,k)=>c.tree[k]?.[5]||k;
const names=(c,keys)=>keys.map(k=>nameOf(c,k)).join(', ');
function stamp(parent,record,kind='landmark'){
 const pic=add(parent,'img');
 pic.src=cityAsset(record.house,record.stage,kind);pic.alt='';
 return pic;
}
function planner(top,m,save){
 const c=m.civ,w=c.bequest,archive=c.tech.includes('chamber');
 const d=add(top,'details','','will');
 const summary=add(d,'summary',w?'Edit monument · '+w.title:'Plan your legacy');
 summary.title='Choose the monument, tablets and artifact you leave after the Flood';
 if(!c.family.length&&!w)d.open=true;
 const form=add(d,'form');
 add(form,'small','Your private inscription and tablets pass to this account after the Flood. You can revise them until then.');
 const field=add(form,'label','Monument name');
 const title=add(field,'input');
 title.name='inscription';title.maxLength=32;title.required=true;
 title.value=w?.title||('Hall of '+m.name.replace(/[^\p{L}\p{N} .’'–-]/gu,'')).trim().slice(0,32);
 const parent=c.family.length?select(form,'Predecessor',c.family.map((x,i)=>[x.id,'Generation '+(i+1)+' · '+x.name]).reverse(),w?.parent??c.family.at(-1).id):null;
 const tablets=[];
 if(c.tech.length){
   for(let i=0;i<(archive?2:1);i++){
     const opts=[['','Discovery order'],...c.tech.map(k=>[k,nameOf(c,k)])];
     tablets.push(select(form,i?'Second tablet':'First tablet',opts,w?.tablets[i]||''));
   }
   add(form,'small','Your heirs recover eligible tablets first. Stage and research requirements still apply.'+(archive?'':' Research Underground archive for a second tablet.'));
 }else add(form,'small','Research a technology in City to choose your first tablet.');
 const artifact=select(form,'Chamber artifact',[['','Leave empty'],...c.collection.map(x=>[x,x])],w?.artifact||'');
 const supply=select(form,'Family cache',[['food','4 food'],['timber','4 timber'],['stone','4 stone']],w?.supply||'food');
 const sync=()=>{supply.parentElement.hidden=!artifact.value;};
 artifact.onchange=sync;sync();
 add(form,'small',c.collection.length?'Seal a copy to unlock a supply cache in the inner chamber. Your original stays in your collection. One cache per season.':'Find a relic on a voyage or excavation to seal a copy here.');
 const submit=add(form,'button','Save monument · Free');
 const msg=add(form,'small');msg.setAttribute('role','status');
 form.onsubmit=async ev=>{
   ev.preventDefault();
   const picks=tablets.map(el=>el.value).filter(Boolean);
   if(new Set(picks).size!==picks.length){msg.textContent='Choose different tablets.';return;}
   submit.disabled=true;
   try{await save({op:'bequeath',board:m.boardId||0,season:c.season,title:title.value.trim(),
     parent:parent?Number(parent.value):null,tablets:picks,artifact:artifact.value||null,supply:supply.value});}
   finally{submit.disabled=false;}
 };
}
function layout(el,site,record,button){
 const standing=record.outcome?.standing;
 const house=styles[site.house];
 const plot=add(el,'div','','memory-plot');
 const cells=site.buildings.filter(b=>b[2]!=='banner');
 const height=Math.max(3,...cells.map(c=>c[1]+1));
 plot.style.aspectRatio='12/'+height;
 plot.style.setProperty('--cloth',house.cloth);
 const images=cells.map(([x,y,k])=>{
   const img=stamp(plot,{...site,stage:record.stage},k);
   img.style.left=x*100/12+'%';img.style.bottom=y*100/height+'%';
   img.title=k.replace('_',' ')+' · '+(x+1)+', '+(y+1);
   if(standing&&!standing.some(([a,b])=>a===x&&b===y))img.dataset.lost='1';
   return img;
 });
 if(!images.length){
   add(plot,'span','No structures recorded');
 }
 const bar=add(el,'div','','compare');
 const status=add(bar,'small');
 function show(after){
   plot.classList.toggle('washed',after);
   status.textContent=after?'After the Flood · Faded blocks fell':'Before the Flood · '+cells.length+' blocks';
   if(toggle)toggle.textContent=after?'Show original':'Show damage';
 }
 const toggle=standing&&images.length?button(bar,'Show damage',()=>show(!plot.classList.contains('washed'))):null;
 show(false);
}
export function ancestors(m,{row,button,send,explore,build}){
 const c=m.civ,line=c.family;
 const top=row('');top.className='lineage';
 const head=add(top,'div','','lineage-head');
 add(head,'b','Your dynasty');
 add(head,'span','Generation '+(c.generations+1));
 planner(top,m,send);
 if(!line.length){
   add(top,'small','Your first Flood will record who survived and which buildings stood. Return with this account to visit the ruins.');
 }
 const current={id:0,name:m.name,stage:c.stage,house:m.house,parent:c.bequest?.parent??line.at(-1)?.id};
 const family=[...line,current];
 const pick=line.length?select(top,'Family tree',family.map((x,i)=>[x.id,(x===current?'Now':'G'+(i+1))+' · '+x.name+' · '+(x.title||styles[x.house].name)]).reverse(),line.at(-1).id):null;
 const branch=add(top,'div','','branch');
 const detail=add(top,'div','','memory');
 function render(id){
   const person=family.find(x=>x.id===id);
   const parent=family.find(x=>x.id===person.parent);
   const children=family.filter(x=>x.parent===id);
   pick.value=id;
   branch.replaceChildren();detail.replaceChildren();
   function node(parent,x){
     const b=button(parent,'',()=>render(x.id));
     b.setAttribute('aria-pressed',x===person);
     stamp(b,x,'banner');
     add(b,'span',(x===current?'You':'G'+(line.indexOf(x)+1))+' · '+x.name);
   }
   if(parent)node(branch,parent);
   node(branch,person);
   if(children.length){
     const heirs=add(branch,'div','','descendants');
     children.forEach(x=>node(heirs,x));
   }
   if(person===current){
     add(detail,'h3',c.bequest?.title||'Your settlement');
     add(detail,'small',c.stageName+' · '+c.progress.blocks+' buildings · '+c.tech.length+' discoveries');
     button(detail,'Edit your legacy',()=>{const d=top.querySelector('details');d.open=true;d.querySelector('input').focus();});
     return;
   }
   const record=c.dynasty.find(r=>r.id===id),site=c.ruins.find(r=>r.id===id);
   const hero=add(detail,'div','','memorial');
   stamp(hero,person);
   add(hero,'small','HOUSE OF '+styles[person.house].name.toUpperCase()+'  ·  '+person.score+' POINTS');
   add(hero,'h3',person.title||'Monument of '+person.name);
   add(hero,'span',c.stages[person.stage-1]+' · '+person.tier);
   if(!record){add(detail,'small','Only the twelve most recent generations can be excavated.');return;}
   layout(detail,site,record,button);
   const o=record.outcome;
   if(o?.population!=null){
     const facts=add(detail,'div','','flood-facts');
     for(const [value,text] of [[o.saved+' / '+o.population,'Survivors'],[o.lost,'Buildings lost'],[o.wave,'Wave height']]){
       const fact=add(facts,'div');add(fact,'b',value);add(fact,'small',text);
     }
     add(detail,'small',[o.wallHeld?'Wall held':'Water broke through',o.vault&&'Vault stood',o.shelter&&'Shelter stood',o.hauled!=null&&o.hauled+' stones hauled'].filter(Boolean).join(' · '));
   }else add(detail,'small','This early record has no survivor count.');
   const w=record.bequest;
   if(w?.tablets.length)add(detail,'div','Sealed tablets · '+names(c,w.tablets),'etched');
   if(w?.artifact)add(detail,'small','Chamber · '+w.artifact+(c.gift?' · Cache already claimed':' · Up to 4 '+w.supply));
   const dug=c.dug.includes(id);
   const possible=inherit(c.tree,c.stage,c.tech,record);
   const unknown=record.tech.filter(k=>!c.tech.includes(k));
   if(!dug){
     add(detail,'small',possible.length?'Eligible now · '+names(c,possible):unknown.length?'Reach the required stage or study prerequisites to inherit. Ore replaces unavailable research.':'No new research here. Recover ore instead.');
     if(unknown.length)add(detail,'small','Unlearned · '+names(c,unknown));
     button(detail,'Explore ruins · 1 move',()=>explore(site,record),c.dug.length>=3);
     if(!m.movesLeft)add(detail,'small','Explore for free. Claiming the tablet requires one move.');
   }else add(detail,'b','✓ Excavated this season');
   const target=site.buildings.filter(([, ,k])=>k!=='ruin'&&k!=='banner').length;
   if(target){
     add(detail,'small',(c.progress.blocks>=target?'Town size matched':'Match this town')+' · '+c.progress.blocks+' / '+target+' blocks');
     const progress=add(detail,'progress');progress.max=target;progress.value=Math.min(c.progress.blocks,target);progress.setAttribute('aria-label','Town size');
   }
   button(detail,'Build',build);
 }
 if(pick){pick.onchange=()=>render(Number(pick.value));render(Number(pick.value));}
 const status=row('');status.className='relics';
 add(status,'b','Excavations left · '+(3-c.dug.length)+' / 3');
 if(c.gift)add(status,'small','Family cache recovered · +'+c.gift.amount+' '+c.gift.resource);
 const collection=add(status,'details');
 add(collection,'summary','Collection · '+c.collection.length);
 if(!c.collection.length)add(collection,'small','Sail or excavate to discover artifacts.');
 for(const item of c.collection)add(collection,'small',item);
 for(const site of c.ruins.filter(x=>!x.own)){
   const r=row('');r.className='outsider';r.dataset.site=site.id;
   add(r,'b',site.name+' · '+styles[site.house].name);
   add(r,'small','Foreign monument · Season '+site.season);
   if(!c.dug.includes(site.id))button(r,'Explore ruins · 1 move',()=>explore(site),c.dug.length>=3);
   else{
     add(r,'small',c.stages[site.stage-1]+' · '+site.score+' points · '+site.tier+(site.archive?' · Underground archive':'')+' · '+names(c,site.tech));
     layout(r,site,site,button);
   }
 }
}
