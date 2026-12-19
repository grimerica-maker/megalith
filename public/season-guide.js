// Read-only season guidance. A week is a slice of the settled game day,
// never a new timer, quest ledger, or condition for advancing the board.
const chapters = [
  ['Settle','First hearths','Give your people homes and keep the quarries, forests and fields staffed.'],
  ['Explore','Beyond the bay','Learn to sail, make landfall and recover the stories of the old world.'],
  ['Fortify','Stone and shield','Protect the town from raids and build the stone ring with your House.'],
  ['Survive','The last tide','Protect people and seed, then test your coast against the Great Flood.']
];

export const thickFor = height => height >= 6 ? 3 : height >= 4 ? 2 : 1;
const supplies = cost => Object.entries(cost).filter(([,n])=>n)
  .map(([k,n])=>n+' '+(k==='ore'?'orichalcum':k)).join(' · ');

export function seasonGuide(me,world) {
  const clock=me?.dayClock;
  if (me?.board?.kind!=='slow' || me.board.status!=='live' || !clock || clock.days!==28 ||
      !Number.isInteger(clock.day) || clock.day<1 || clock.day>28 || !me.house || me.tutorial) return null;
  const active=Math.floor((clock.day-1)/7);
  const weeks=chapters.map(([label,title,purpose],i)=>({
    label,title,purpose,start:i*7+1,end:(i+1)*7,goals:[],done:0
  }));
  const has=kind=>me.blocks.some(b=>b.kind===kind);
  const affordable=cost=>Object.entries(cost).every(([k,n])=>me.resources[k]>=n);
  function goal(i,title,actual,target,detail,go,action) {
    const done=actual>=target;
    if (done) weeks[i].done++;
    weeks[i].goals.push({title,value:Math.min(actual,target),target,done,detail,go,action});
  }
  function build(i,kind,title) {
    const cost=world.buildings[kind].cost;
    const short=!affordable(cost);
    const fallen=me.fallen.some(b=>b.kind===kind);
    goal(i,title,Number(has(kind)),1,fallen?'Check repairs in Settlement':supplies(cost),
      fallen?'settlement':short?'gather':'build:'+kind,fallen?'Repair':short?'Gather':'Plan');
  }
  function wall(i,height) {
    const width=thickFor(height);
    const count=me.seaWall.cols.slice(0,width).reduce((sum,h)=>sum+Math.min(height,h),0);
    const short=me.resources.stone<me.seawallCost;
    goal(i,'Sea wall '+height+' high × '+width+' thick',count,width*height,
      (me.dragon.side==='right'?'Right':'Left')+' shore · '+me.seawallCost+' stone per block',
      short?'gather':'build:seawall',short?'Gather':'Plan');
  }
  build(0,'home','Build a home');
  const full=me.villagers>=me.housing, hungry=me.resources.food<me.nextRecruitCost;
  goal(0,'Grow to five villagers',me.villagers,5,full?'Build a home for more space':me.nextRecruitCost+' food for the next recruit',
    full?'build:home':hungry?'gather':'recruit',full?'Plan':hungry?'Gather':'Hire');
  const missing=['food','timber','stone'].filter(k=>!me.crews.some(c=>c.res===k && c.villagers>0));
  goal(0,'Staff all three trades',3-missing.length,3,'Needs '+missing.join(', '),'gather','Assign');

  const noMoves=clock.final?'No moves left before the Flood':'Needs 1 move · more at dawn';
  const sailing=me.civ.tech.includes('sail');
  const [stage,,stone,timber,ore]=me.civ.tree.sail;
  const cost={stone,timber,ore};
  const early=me.civ.stage<stage;
  goal(1,'Learn Sailing',Number(sailing),1,early?'Reach stage II with two blocks':supplies(cost),
    early?'settlement':affordable(cost)?'research':'gather',early?'Build':affordable(cost)?'Council':'Gather');
  goal(1,'Land on an offshore island',me.civ.visited.length,1,
    !sailing?'Learn Sailing first':me.movesLeft?'1 move on landing':noMoves,
    sailing && me.movesLeft?'voyages':null,'Voyages');
  const exp=me.expeditions.find(e=>e.status==='active') || me.expeditions.find(e=>e.status==='new');
  const myth=me.myth && !me.myth.done;
  const canExplore=exp && (exp.status==='active' || me.movesLeft>0);
  goal(1,'Collect three lore fragments',me.lore.length,3,
    myth?'Solve today’s myth':exp?(exp.status==='active'?'Finish an expedition':canExplore?'Start an expedition · 1 move':noMoves):
    clock.final?'Look for Priesthood secrets':'Try the next myth at dawn',
    myth?'myth':canExplore?'exp:'+exp.id:null,myth?'Read':exp?'Find':null);

  build(2,'tower','Raise a watchtower');
  const party=me.partyReady && affordable(me.partyCost);
  const canHaul=me.movesLeft && affordable(me.haulCost);
  goal(2,'Haul three great stones',me.hauled,3,party?'Work party · no move · '+supplies(me.partyCost):
    me.movesLeft?'1 move · '+supplies(me.haulCost):me.partyReady?'Work party · '+supplies(me.partyCost):noMoves,
    party||canHaul?'haul':me.movesLeft||me.partyReady?'gather':null,
    party||canHaul?'Find':'Gather');
  wall(2,4);
  build(3,'shelter','Build a shelter');
  build(3,'vault','Store seed in a vault');
  wall(3,Math.max(1,me.dragon.floodHeight-me.waveCut));
  return {active,day:clock.day,weeks,current:weeks[active]};
}
