// Local hazards sit between the existing strikes. Never change strike IDs,
// house targeting, reveal rules or the Flood seed.
import {rng} from './world.js';
import {firmCells,BUILDINGS} from './settlement.js';

export const hazards={
 ash:{title:'Volcanic eruption',action:'Cover the woodpile',cost:'stone',resource:'timber',floor:5,max:8,
   warning:'Hot ash can ruin up to 8 timber. The last 5 are safe. A granary halves the loss.'},
 drought:{title:'Drought',action:'Line a cistern',cost:'stone',resource:'food',floor:20,max:12,
   warning:'Up to 12 food can spoil above your reserve of 20. A granary halves the loss. A seed vault protects all food.'},
 storm:{title:'Coastal storm',action:'Rig storm sails',cost:'timber',
   warning:'For one day, fishing yields half the usual catch and new landings bring 4 fewer supplies. Relics and bonus cargo stay safe.'},
 tremor:{title:'Local earthquake',action:'Shore up the rooftops',cost:'timber',
   warning:'One exposed block on a shaky stack can fall. Widen the stack or brace loose stone walls to keep them standing.'}
};
export function schedule(seed){
 const order=Object.keys(hazards),r=rng(seed+83891);
 for(let i=order.length-1;i>0;i--){
   const j=Math.floor(r()*(i+1));
   [order[i],order[j]]=[order[j],order[i]];
 }
 return [5,11,18,24].map((day,i)=>({day,kind:order[i]}));
}
export function beginWatch(board,day){
 if(board?.kind!=='slow'||board.status!=='live'||board.days!==28||board.every!==3)return;
 const events=schedule(board.seed).filter(ev=>ev.day>day);
 return events.length?events:undefined;
}
export function stormAt(events,day){
 return !!events?.some(e=>e.kind==='storm'&&e.day===day&&e.result?.rough);
}
export function risk(event,p,cells){
 const h=hazards[event.kind];
 if(event.kind==='tremor'){
   const firm=firmCells(cells);
   const block=cells.filter((c,i)=>{
     const b=BUILDINGS[c.kind];
     return !firm.has(i)&&!b.fixed&&!b.ruin&&!b.protected&&!c.braced&&
       !cells.some(x=>x.bx===c.bx&&x.by>c.by);
   }).sort((a,b)=>b.by-a.by||a.bx-b.bx)[0];
   return {block,detail:block?BUILDINGS[block.kind].label+' at risk · Column '+(block.bx+1)+', row '+(block.by+1):'All exposed buildings are stable.'};
 }
 if(event.kind==='storm')return {detail:'Boats return to normal at the following dawn.'};
 const vault=h.resource==='food'&&cells.some(c=>c.kind==='vault');
 const max=cells.some(c=>c.kind==='granary')?h.max/2:h.max;
 const loss=vault?0:Math.max(0,Math.min(max,Math.floor(p[h.resource])-h.floor));
 return {loss,detail:vault?'Your seed vault protects the harvest.':'At current stocks · '+loss+' '+h.resource+' at risk.'};
}
export function impact(event,p,cells){
 const h=hazards[event.kind];
 if(event.prepared)return {message:'Preparations held. No penalty.'};
 const {block,loss}=risk(event,p,cells);
 if(block)return {block,message:BUILDINGS[block.kind].label+' fell in column '+(block.bx+1)+', row '+(block.by+1)+'.'};
 if(loss)return {loss,resource:h.resource,target:Math.floor(p[h.resource]),message:loss+' '+h.resource+' lost.'};
 if(event.kind==='storm')return {rough:true,message:'Fishing yields half. First landings bring 4 fewer supplies today.'};
 return {message:event.kind==='tremor'?'The settlement stood firm.':'Your reserves stayed safe.'};
}
export function watchView(events,day,p,cells){
 if(!events?.length||day>28)return null;
 const entries=events.map(e=>{
   const {title,warning,action,cost}=hazards[e.kind];
   const {block,resource,target}=e.result||{};
   let goal;
   if(block)goal={text:'Rebuild column '+(block.bx+1)+', row '+(block.by+1)+'. Check Settlement for repairs or build on that spot.',go:'settlement',
     done:cells.some(c=>c.bx===block.bx&&c.by===block.by)};
   if(resource)goal={text:'Restock '+resource+' · '+Math.min(target,Math.floor(p[resource]))+' / '+target,go:'gather',done:p[resource]>=target};
   return {...e,title,warning,action,cost,amount:3,goal,
     detail:e.result||e.prepared?null:risk(e,p,cells).detail};
 });
 return {day,entries,rough:stormAt(events,day)};
}
