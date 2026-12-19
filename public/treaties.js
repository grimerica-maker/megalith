import {terms,invalidTrade,limit,goods} from './terms.js';
import {styles,cityAsset} from './architecture.js';

export const pending=m=>m?.civ?.offers.filter(o=>!o.active&&o.receiver===m.id).length||0;
const price=cost=>Object.entries(cost).map(([k,n])=>n+' '+k).join(' · ');
function line(parent,tag,text,cls){
 const el=document.createElement(tag);
 el.textContent=text;
 if(cls)el.className=cls;
 parent.append(el);
 return el;
}
function editor(panel,m,peer,existing,button,send){
 const d=line(panel,'details','','trade-editor');
 line(d,'summary',existing?'Counteroffer':'New trade');
 const initial=existing?terms(existing,true):{give:'stone',want:'food',give_qty:10,want_qty:10};
 const fields={};
 for(const [key,title] of [['give','You give'],['want','You receive']]){
   const div=line(d,'div','','trade-line');
   line(div,'label',title);
   const n=document.createElement('input');
   n.type='number';n.min=1;n.max=limit;n.step=1;n.value=initial[key+'_qty'];n.inputMode='numeric';
   n.setAttribute('aria-label',title+' amount');
   const sel=document.createElement('select');
   sel.setAttribute('aria-label',title+' resource');
   for(const resource of goods)sel.add(new Option(resource,resource));
   sel.value=initial[key];div.append(n,sel);fields[key]=sel;fields[key+'_qty']=n;
 }
 const read=()=>({give:fields.give.value,want:fields.want.value,give_qty:fields.give_qty.valueAsNumber,want_qty:fields.want_qty.valueAsNumber});
 const note=line(d,'small','');note.setAttribute('aria-live','polite');
 const submit=button(d,existing?'Send counteroffer':'Send offer',()=>send({op:existing?'counter':'offer',id:existing?.id,peer,...read()}));
 function update(){
   const t=read(),issue=invalidTrade(t,m.resources,m.storeCap);
   submit.disabled=!!issue;
   note.textContent=issue||'After trade · '+(m.resources[t.give]-t.give_qty)+' '+t.give+' · '+(m.resources[t.want]+t.want_qty)+' '+t.want;
 }
 d.oninput=update;update();
}
export function renderTreaties(m,{row,button,send,haul}){
 const c=m.civ,w=m.work;
 const hero=row('');hero.className='house-work';
 if(w){
   const house=styles[m.house];
   const art=new Image();art.alt='';art.src=cityAsset(m.house,Math.min(5,w.stage+1),'landmark');hero.append(art);
   line(hero,'small','HOUSE OF '+house.name.toUpperCase()+' · '+w.stage+'/5 STAGES');
   line(hero,'h3',w.next?.name||'Megalith complete');
   line(hero,'span',w.stones+(w.next?' / '+w.next.at:'')+' stones · You hauled '+m.hauled);
   const bar=line(hero,'progress','');bar.max=w.next?.at||w.stones||1;bar.value=w.stones;bar.setAttribute('aria-label','House stones');
   line(hero,'small',w.next?.gives||'All five stages raised.');
   if(w.top.length)line(hero,'small','Contributors · '+w.top.map(x=>x.name+' '+x.hauled).join(' · '));
   const d=line(hero,'details','','contribute');
   line(d,'summary','Contribute a stone');
   for(const [party,label,cost] of [[false,'Haul · 1 move',m.haulCost],[true,'Work party · No move',m.partyCost]]){
     const div=line(d,'div','','haul-choice');
     const off=party?!m.partyReady:!m.movesLeft;
     button(div,label,()=>haul(party),off||Object.entries(cost).some(([k,v])=>m.resources[k]<v));
     line(div,'small',off?(party?'Returns at dawn':'Out of moves'):price(cost));
   }
 }
 const intro=row('');intro.className='treaty-intro';
 button(intro,'Refresh',()=>send());
 line(intro,'b','Diplomacy · '+pending(m)+' incoming');
 line(intro,'small','Your stores · '+goods.map(k=>m.resources[k]+' '+k).join(' · '));
 line(intro,'small','Trades settle on acceptance. Alliances block raids both ways.');
 if(!c.peers.length)line(intro,'small','No other human settlement has joined this game.');
 const received=p=>c.offers.some(o=>!o.active&&o.sender===p.id);
 for(const p of [...c.peers].sort((a,b)=>Number(received(b))-Number(received(a)))){
   const panel=row('');panel.className='treaty-peer';panel.dataset.peer=p.id;
   const pair=c.offers.filter(o=>[o.sender,o.receiver].includes(p.id));
   const pact=pair.find(o=>o.kind==='pact'),trade=pair.find(o=>o.kind==='offer');
   const act=(el,label,op,o,disabled)=>button(el,label,()=>send({op,id:o?.id,peer:p.id}),disabled);
   const head=line(panel,'div','','peer-head');
   const art=new Image();art.src=cityAsset(p.house,2,'home');art.alt='';head.append(art);
   const identity=line(head,'div','');
   line(identity,'b',p.name);line(identity,'small','House of '+styles[p.house].name);
   if(p.house===m.house&&!pact)line(head,'span','Housemate');
   else if(!pact)act(head,'Propose alliance','pact');
   else{
     const mine=pact.sender===m.id;
     line(head,'span',pact.active?'Allied':mine?'Pact sent':'Pact requested');
     if(!mine&&!pact.active)act(panel,'Accept alliance','accept',pact);
     act(panel,pact.active?'End alliance':mine?'Withdraw pact':'Decline pact','cancel',pact);
   }
   const incoming=trade&&trade.receiver===m.id;
   if(trade){
     const t=terms(trade,incoming);
     const deal=line(panel,'div','','trade-terms');
     line(deal,'small',incoming?'OFFER RECEIVED':'OFFER SENT');
     line(deal,'b','You give '+t.give_qty+' '+t.give+' · You receive '+t.want_qty+' '+t.want);
     if(incoming){
       const reason=c.stage<2?'Reach stage II to trade.':invalidTrade(t,m.resources,m.storeCap);
       if(reason)line(deal,'small',reason);
       button(deal,'Accept trade',()=>send({op:'accept',id:trade.id,peer:p.id,...t}),!!reason);
     }
     act(deal,incoming?'Decline trade':'Withdraw offer','cancel',trade);
   }
   if(c.stage<2)line(panel,'small','Trading opens at stage II.');
   else if(!trade||incoming)editor(panel,m,p.id,trade,button,send);
 }
}
