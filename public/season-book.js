import {signs} from './omens.js';
import {cityAsset} from './architecture.js';
import {seasonGuide} from './season-guide.js';

// All goals are read from the currently settled player. Previewing a week
// only changes this dialog's selection. It never sets a game date.
const el=id=>document.getElementById(id);
const book=el('season-book'), chip=el('week-chip'), summary=el('week-summary');
const local=new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
const tabs=[...book.querySelectorAll('nav button')];
let selected=0, guide=null, navigate, boardId;
const status=w=>w.done===w.goals.length?'All three ready':w.done+' of '+w.goals.length+' ready';

function showWeek(index) {
  selected=index;
  const {active,day,weeks}=guide;
  const w=weeks[index];
  book.dataset.week=index+1;
  const current=index===active;
  el('book-week').textContent=current?'This week · Day '+(day-w.start+1)+' of 7':
    (index<active?'Past week · Check again':'Coming up · Plan ahead');
  el('book-title').textContent=w.title;
  el('book-purpose').textContent=signs[index]+' '+w.purpose;
  el('book-status').textContent=status(w);
  el('book-art').src=guide.art[index];
  for(const [i,button] of tabs.entries()) {
    button.setAttribute('aria-pressed',String(i===index));
    if(i===active)button.setAttribute('aria-current','step');
    else button.removeAttribute('aria-current');
    button.querySelector('small').textContent='Week '+(i+1)+(i===active?' •':'');
    button.querySelector('b').textContent=weeks[i].label;
    button.querySelector('span').textContent=weeks[i].start+'–'+weeks[i].end;
  }
  const oldIndex=document.activeElement?.dataset.goal;
  const list=el('book-list');
  list.replaceChildren();
  for(const [j,g] of w.goals.entries()){
    const row=document.createElement('li');
    row.classList.toggle('ready',g.done);
    const count=document.createElement('span');
    count.textContent=g.done?'✓':g.value+'/'+g.target;
    count.setAttribute('aria-label',g.done?'Ready':g.value+' of '+g.target);
    const title=document.createElement('div');
    title.textContent=g.title;
    row.append(count,title);
    if(!g.done) {
      const detail=document.createElement('small');
      detail.textContent=g.detail;
      title.append(detail);
      if(g.go) {
        const button=document.createElement('button');
        button.type='button';
        button.dataset.goal=j;
        button.textContent=g.action;
        button.setAttribute('aria-label',g.action+' — '+g.title+', '+g.detail);
        button.onclick=()=>{book.close();navigate(g.go);};
        row.append(button);
      }
    }
    list.append(row);
  }
  if(oldIndex!=null) (list.querySelector('[data-goal="'+oldIndex+'"]')||tabs[index]).focus({preventScroll:true});
  const last=index===3;
  const boundary=day=>local.format(guide.floodAt-(28-day)*86400000);
  el('book-end').textContent=index>active ? 'Week '+(index+1)+' begins\n'+boundary(w.start-1) :
    last || index<active ? 'The Flood arrives\n'+local.format(guide.floodAt) :
    'Week '+(index+2)+' begins\n'+boundary(w.end);
  const advance=el('book-advance');
  advance.textContent=!current?'This week':last?'Test the Flood':'Preview week '+(index+2);
  advance.onclick=()=>{
    if(!current) showWeek(active);
    else if(last) {book.close();navigate('flood-test');}
    else showWeek(index+1);
  };
  el('book-note').textContent=last?'Wall targets are estimates. A rehearsal costs no moves and causes no damage.':
    'You can work ahead or catch up. Damage can change which objectives are ready.';
}

function openBook(){
  if(!guide)return;
  showWeek(guide.active);
  book.showModal();
  book.scrollTop=0;
}
chip.onclick=summary.onclick=openBook;
el('book-close').onclick=()=>book.close();
tabs.forEach((t,i)=>{t.onclick=()=>showWeek(i);});

export function updateBook(me,world,go){
  const next=seasonGuide(me,world);
  chip.hidden=summary.hidden=!next;
  if(!next) {
    guide=null;
    if(book.open)book.close();
    return;
  }
  const changed=boardId!==me.boardId || guide?.active!==next.active;
  navigate=go;
  boardId=me.boardId;
  guide=next;
  guide.floodAt=me.dayClock.floodAt;
  const asset=key=>cityAsset(me.house,me.civ.stage,key);
  guide.art=[asset('home'),'/assets/sunship.svg',asset('tower'),asset('vault')];
  const {active,current:w}=guide;
  el('book-day').textContent='Week '+(active+1)+' · Day '+guide.day+' of 28';
  const heading='Week '+(active+1)+' · '+w.label;
  chip.querySelector('b').textContent=heading;
  chip.querySelector('span').textContent=w.done+'/3 ready';
  chip.setAttribute('aria-label',heading+', '+status(w)+'. View season chapters');
  summary.querySelector('b').textContent=heading+' · '+w.done+'/3';
  const first=w.goals.find(g=>!g.done && g.go) || w.goals.find(g=>!g.done);
  summary.querySelector('small').textContent=first?first.title:active===3?'Ready to rehearse the Flood':'All ready. Preview next week.';
  if(book.open) showWeek(changed?active:selected);
}
