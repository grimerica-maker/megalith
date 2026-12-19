// The map's Next prompt and Today share this plan. Action costs come from
// the same player/world snapshots as the destination controls.
export function planDay(me, world, threat, ready, rehearsed) {
  const list = [];
  const res = me.resources;
  function add(text, go, {move=false, cost={}, note='', done=false, action='Open'}={}) {
    const missing=shortfall(cost,res);
    const short=!!missing;
    const detail = Object.entries(cost).map(([k,n])=>n+' '+(k==='ore'?'orichalcum':k)).join(' · ');
    list.push({text, go, move, done, action, can:!short && (!move || me.movesLeft>0),
      missing,note:[detail,note].filter(Boolean).join(' · '), short});
  }
  const site = k => me.crews.some(c=>c.res===k);
  const crew = k => me.crews.some(c=>c.res===k && c.villagers);
  const deficit = ((me.eats||0)-(me.income.food||0))*24;
  if (me.hungry || (deficit>0 && res.food/deficit<6))
    add(me.hungry?'Restart work by staffing the fields':'Put more villagers on the fields','gather',
      {move:!site('food'),note:me.hungry?'Out of food':Math.floor(res.food/deficit)+' days of food left'});
  if (me.fallen.length) add('Repair fallen buildings','settlement',{cost:{timber:me.repairCost},note:'per building'});
  if (me.idle) add('Assign '+me.idle+' idle '+(me.idle===1?'villager':'villagers'),'gather',
    {move:!me.crews.length,note:me.crews.length?'Add to an existing crew':'Start a crew'});
  else add('All villagers working','gather',{done:true});
  if (!crew('stone')) add(site('stone')?'Return to your quarry':'Start a stone crew','gather',{move:!site('stone')});
  const claims = me.goals.filter(g=>g.done && !g.claimed);
  if (claims.length) add(claims.length===1?'Collect a goal reward':'Collect '+claims.length+' goal rewards','goals');
  if (me.myth) add(me.myth.done?'Myth completed':'Read today’s myth','myth',
    {done:me.myth.done, note:'Earn supplies from the Keeper',action:'Read'});
  if (threat?.spared) add('Your House is safe from this disaster','rehearse',{done:true});
  else if (threat) {
    if (ready===true) add('Sea wall ready for the wave','fortify',{done:true});
    if (ready===false) {
      const remaining=threat.flood && threat.thick && threat.need ?
        Array.from({length:threat.thick},(_,i)=>Math.max(0,threat.need-(me.seaWall?.cols?.[i]||0)))
          .reduce((sum,n)=>sum+n,0):0;
      const note=remaining?'per block · '+remaining+' more to reach '+threat.need+' high × '+threat.thick+' thick':'one block';
      add('Raise the sea wall','fortify',{cost:{stone:me.seawallCost},note,action:'Build'});
      if (res.stone<me.seawallCost && crew('stone')) add('Increase stone production','gather',{note:'Add to your quarry crew'});
    }
    add('Test your defences','rehearse',{done:rehearsed,note:'Practice only · no damage',action:'Test'});
  }
  const has = kind=>me.blocks.some(b=>b.kind===kind);
  if (has('ruin')) add('Clear ruins for stone','build:clear');
  if (!has('home') && me.housing<=me.villagers) add('Build a home','build:home',{cost:world.buildings.home.cost});
  if (me.housing>me.villagers) add('Recruit a villager','recruit',{cost:{food:me.nextRecruitCost},action:'Hire'});
  if (!has('shelter')) add('Shelter your people','build:shelter',{cost:world.buildings.shelter.cost});
  else if (!has('vault')) add('Protect your seed supply','build:vault',{cost:world.buildings.vault.cost});
  if (me.work && me.partyReady) add('Send a work party','haul',{cost:me.partyCost,note:'once a day'});
  const ex = me.expeditions.find(e=>e.status==='active') || me.expeditions.find(e=>e.status==='new');
  if (ex) add((ex.status==='new'?'Explore ':'Continue ')+ex.title,'exp:'+ex.id,{move:ex.status==='new',action:'Find'});
  if (me.work) add('Haul a great stone','haul',{move:true,cost:me.haulCost});
  if (world.plots.some(p=>p.npc && (me.admin || !me.raidedToday.includes(p.id))))
    add(me.admin?'Practice a siege':'Raid the Priesthood','raid',{move:!me.admin,cost:me.admin?{}:me.raidCost,action:'Find'});
  // Once the Flood is next, suggest affordable protection before optional tasks.
  // The map and Today both skip completed and unaffordable entries.
  if (threat?.flood && !threat.spared) {
    const order=['fortify','build:shelter','build:vault','rehearse'];
    const rank=it=>order.includes(it.go)?order.indexOf(it.go):order.length;
    list.sort((a,b)=>rank(a)-rank(b));
  }
  return list;
}

export function countdown(ms) {
  const seconds=Math.ceil(Math.max(0,ms)/1000);
  const digits=n=>String(n).padStart(2,'0');
  return (seconds>=3600 ? digits(Math.floor(seconds/3600))+':' : '')+
    digits(Math.floor(seconds/60)%60)+':'+digits(seconds%60);
}


export function shortfall(cost,stock){
  return Object.entries(cost).filter(([k,n])=>stock[k]<n)
    .map(([k,n])=>Math.ceil(n-stock[k])+' more '+(k==='ore'?'orichalcum':k)).join(' · ');
}
export function guardNote(guard,peaceful){
  if(peaceful)return 'Peaceful mode · You can still storm Priesthood strongholds.';
  if(guard==='opening')return 'Protected through day 2 · Village raids open on day 3.';
  if(guard==='recovering')return 'Raided today · No new raids against you until dawn.';
  return guard==='open'?'Village raids open · Each village can be targeted once per day.':'';
}
