// One game day at today's staffing. Balances are rounded in the player view.
export function outlook({resources,income,eats,storeCap}) {
  const net=(income.food||0)-eats;
  const fed=net<0?Math.min(24,resources.food/-net):24;
  const stocks=['food','stone','timber','ore'].map(key=>{
    const have=resources[key];
    const gain=key==='food'?net*24:(income[key]||0)*fed;
    const end=Math.max(0,Math.min(Math.max(have,storeCap),have+gain));
    return {key,have,end,full:end>=storeCap && gain>0};
  });
  return {stocks,short:fed<24};
}

export function research(me,key) {
  const {stage,tech,tree}=me.civ;
  const [rank,parent,stone,timber,ore]=tree[key];
  const items=Object.entries({stone,timber,ore}).filter(([,n])=>n);
  const price=items.map(([k,n])=>n+' '+k).join(' · ');
  const missing=items.filter(([k,n])=>n>me.resources[k]).map(([k,n])=>(n-me.resources[k])+' '+k);
  const reason=tech.includes(key)?'Learned':stage<rank?'Reach '+me.civ.stages[rank-1]:
    parent&&!tech.includes(parent)?'Learn '+tree[parent][5]+' first':missing.length?'Need '+missing.join(' + ')+' more':'';
  return {price,reason};
}
