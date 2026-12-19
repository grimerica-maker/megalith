// Opening milestones use the same snapshot as Today. Only the checklist is local.
export function openingKey(m){
 return m?.house && m.dayClock && m.civ && !m.tutorial && m.board?.status!=='done'
   ? ['landfall',m.id,m.boardId||0,m.dragon.season].join('/') : null;
}
export function milestones(m,world){
 const build=k=>world.buildings[k].cost;
 const [rank,,stone,timber]=m.civ.tree.sail;
 const space=m.housing>m.villagers, ready=m.civ.stage>=rank;
 function task(id,title,why,done,go,cost,step){
   const price=Object.entries(cost).filter(([,n])=>n);
   const short=price.filter(([key,n])=>m.resources[key]<n);
   const text=short.length?'Need '+short.map(([key,n])=>(n-m.resources[key])+' '+key).join(' + ')+' more':
     step+' · '+price.map(([key,n])=>n+' '+key).join(' + ');
   return {id,title,why,done,go:short.length?'gather':go,text};
 }
 return [
  task('people','Welcome a fifth villager','Add another worker to a crew.',m.villagers>=5,
    space?'recruit':'build:home',space?{food:m.nextRecruitCost}:build('home'),space?'Recruit':'Build a home first'),
  task('refuge','Build a shelter','Give your people refuge in the Flood.',m.blocks.some(b=>b.kind==='shelter'),
    'build:shelter',build('shelter'),'Choose a ground tile'),
  task('sea','Learn Sailing','Unlock fishing and offshore voyages.',m.civ.tech.includes('sail'),
    ready?'research':'settlement',ready?{stone,timber}:build('home'),ready?'Learn in Council':'Reach stage II · add a home')
 ];
}
