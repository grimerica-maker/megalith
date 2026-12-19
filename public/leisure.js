// Personal challenges use the board's game day, never the device calendar.
export function challenge(me){
 const key=['harbour',me.id,me.boardId||0,me.dragon.season,me.dayClock.day].join('/');
 let seed=19;
 for(const c of key)seed=(seed*31+c.charCodeAt(0))%1000003;
 return {key,seed};
}
export function deck(seed){
 const cards=Array.from({length:12},(_,i)=>i%6);
 for(let i=11;i>0;i--){
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  const j=seed%(i+1);
  [cards[i],cards[j]]=[cards[j],cards[i]];
 }
 return cards;
}
export function matchGame(seed){
 const cards=deck(seed),found=new Set();
 let first=null,turns=0;
 return {cards,found,flip(i){
  if(!Number.isInteger(i)||i<0||i>=12||found.has(i)||first===i)return null;
  if(first===null){first=i;return {single:true};}
  const other=first;first=null;turns++;
  const match=cards[i]===cards[other];
  if(match){found.add(i);found.add(other);}
  return {other,turns,match,won:found.size===12};
 }};
}
export function best(key,score){
 try{
  const old=Number(localStorage.getItem(key));
  const record=old>0?Math.min(old,score||old):score;
  if(record)localStorage.setItem(key,String(record));
  return record;
 }catch{return score;}
}
export function playPairs(day){
 const modal=document.getElementById('pairs'),grid=modal.querySelector('article');
 const names=['home','tower','temple','vault','granary','observatory'];
 let timer;
 function start(){
  clearTimeout(timer);timer=null;
  const game=matchGame(day.seed);
  const status=modal.querySelector('output');
  function update(turns,won){
   const record=best(day.key,won?turns:null);
   status.textContent=(won?'All pairs found':game.found.size/2+' / 6 pairs')+' · '+turns+' turns'+(record?' · Best '+record:'');
  }
  update(0,false);grid.replaceChildren();
  game.cards.forEach((face,i)=>{
   const b=document.createElement('button');
   function cover(btn){btn.textContent='✦';btn.setAttribute('aria-label','Hidden tile '+(Number(btn.dataset.i)+1));}
   b.dataset.i=i;cover(b);grid.append(b);
   b.onclick=()=>{
    if(timer)return;
    const result=game.flip(i);if(!result)return;
    b.removeAttribute('aria-label');
    b.innerHTML='<img src="/assets/city/'+names[face]+'.svg" alt="'+names[face]+'">';
    if(result.single)return;
    const prev=grid.children[result.other];
    if(result.match)for(const tile of [prev,b]){tile.disabled=true;tile.className='paired';}
    else timer=setTimeout(()=>{cover(b);cover(prev);timer=null;},950);
    update(result.turns,result.won);
   };
  });
 }
 modal.querySelector('footer button').onclick=start;
 modal.onclose=()=>clearTimeout(timer);
 start();modal.showModal();
}
