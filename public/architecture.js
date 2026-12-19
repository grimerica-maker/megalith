// Original front elevations shared by the settlement, street and island views.
// Stage landmarks are decorative. They never occupy a cell in the physics level.
export const styles={
 atlas:{name:'Atlas',shade:'#724025',roof:'#cf662e',highlight:'#ffbf59',wall:'#ffe3a7',base:'#bc8151',cloth:'#a53921'},
 gadeirus:{name:'Gadeirus',shade:'#123d5b',roof:'#1589a4',highlight:'#8bebea',wall:'#fff8d7',base:'#97afae',cloth:'#125e85'},
 mneseus:{name:'Mneseus',shade:'#452548',roof:'#85365a',highlight:'#fd9468',wall:'#e8ad81',base:'#8b5041',cloth:'#632849'},
 azaes:{name:'Azaes',shade:'#284936',roof:'#679044',highlight:'#d1d76e',wall:'#ffe6b0',base:'#ab8950',cloth:'#316951'}
};
export const numerals=['','I','II','III','IV','V'];
const repeat=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
const line='#432f24',gold='#f9bd54',ivory='#ffecc1';
const rect=(x,y,w,h,c)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+c+'"/>';
const circle=(x,y,r,c)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'"/>';
const path=(d,c)=>'<path d="'+d+'" fill="'+c+'"/>';
const group=(x,y,k,s)=>'<g transform="translate('+x+' '+y+') scale('+k+')">'+s+'</g>';
const gradient=(id,a,b)=>'<linearGradient id="'+id+'" x1="0" x2=".25" y2="1"><stop stop-color="'+a+'"/><stop offset="1" stop-color="'+b+'"/></linearGradient>';
const wall='url(#wall)',roof='url(#roof)',metal='url(#metal)',shadow='url(#shadow)';
const cache=new Map(),sprites=new Map();
function illustration(house,stage,kind){
 const s=styles[house];
 const trim=stage>=4?metal:s.wall;
 const crest=({atlas:'M0 -7L7 0L0 7L-7 0Z',gadeirus:'M-8 0Q-1 5 8 -2Q4 11 -8 0M-1 -1V-9L6 -2Z',mneseus:'M0 -9L2 -2L8 0L2 2L0 9L-2 2L-8 0L-2 -2Z',azaes:'M0 7Q-12 -2 0 -9Q12 -2 0 7'})[house];
 const sign=group(0,0,1,circle(0,0,10,s.shade)+path(crest,metal));
 const stairs=repeat(5,i=>rect(12-i*2,83+i*3,76+i*4,3,wall)+rect(35-i*2,83+i*3,30+i*4,2,ivory));
 const door=path('M37 84V62A13 13 0 0 1 63 62V84Z',s.base)+path('M40 84V62A10 10 0 0 1 60 62V84Z','#291f25')+rect(44,63,12,20,s.shade)+rect(49,63,1,20,gold)+circle(53,73,1.5,gold);
 const column=x=>rect(x,39,8,44,wall)+repeat(3,i=>rect(x+1+i*2.4,44,1,33,i===2?s.base:ivory))+rect(x-2,74,12,3,trim)+rect(x-2,39,12,5,trim)+rect(x-1,77,10,6,wall);
 const ledge=rect(6,33,88,6,trim)+rect(10,39,80,3,s.shade)+repeat(11,i=>rect(9+i*7.6,34,3,3,s.cloth));
 const crowns={
  atlas:()=>repeat(4,i=>rect(7+9*i,27-i*6,86-18*i,7,roof)+rect(5+9*i,26-i*6,90-18*i,2,trim))+rect(41,4,18,6,metal),
  gadeirus:()=>path('M8 34Q21 2 50 7Q82 2 92 34Z',roof)+path('M24 34Q33 5 50 7Q37 14 35 34Z',s.highlight)+path('M50 7Q70 18 71 34H63Q62 19 50 7',s.shade)+circle(50,5,4,metal)+repeat(2,i=>rect(10+i*76,19,4,16,wall)+path('M'+(8+i*76)+' 19l4 -9l4 9Z',roof)),
  mneseus:()=>path('M7 34L26 23Q42 17 50 4Q58 17 74 23L93 34Z',roof)+path('M14 33L50 7L33 32Z',s.highlight)+path('M50 4L61 33H82Z',s.shade)+circle(50,5,4,metal)+repeat(2,i=>path('M'+(6+77*i)+' 34l5 -23l6 23Z',metal)),
  azaes:()=>path('M1 32Q22 28 35 10H65Q78 28 99 32L90 36H10Z',roof)+repeat(9,i=>path('M'+(6+i*10)+' 32l'+(27-i*6.7)+' -20l'+(-24+i*6.7)+' 20Z',s.highlight))+rect(32,8,36,4,trim)+path('M27 11L50 1L73 11Z',roof)
 };
 const crown=crowns[house]()+ledge+group(50,26,.73,sign);
 const hall=rect(11,40,78,44,wall)+rect(16,44,68,38,shadow)+door+[14,27,65,78].map(column).join('')+crown;
 const windows=repeat(2,i=>rect(19+i*50,54,12,17,s.shade)+rect(21+i*50,56,8,11,'#ffc869')+rect(24+i*50,56,2,12,line));
 const shutters=repeat(2,i=>group(15+i*50,50,1,rect(0,0,20,4,s.cloth)+rect(0,21,20,4,trim)+repeat(4,j=>circle(3+j*4,23,2,j%2?s.roof:'#598335'))));
 const dwelling=rect(12,39,76,45,wall)+path('M12 41H88V83H82V51L12 45Z',s.base)+door+windows+(stage>=3?shutters:'')+rect(11,77,22,6,s.base)+rect(67,77,22,6,s.base)+crown;
 const tower=rect(19,26,62,60,wall)+repeat(5,i=>rect(19,32+10*i,62,1,s.base))+door+rect(10,18,80,14,wall)+repeat(5,i=>rect(10+17*i,7,12,13,wall)+rect(9+17*i,5,14,4,trim))+rect(12,22,76,6,s.cloth)+repeat(2,i=>rect(27+41*i,39,5,20,line))+group(50,30,.9,sign);
 const tent=path('M2 89L41 26L70 30L98 89Z',s.cloth)+path('M7 88L41 26L78 88Z',wall)+path('M26 89L41 45L56 89Z',line)+rect(40,8,2,22,metal)+path('M42 7L67 13L42 21Z',s.roof);
 const spire=path('M2 87L5 16L11 4L17 16L20 87Z',wall)+path('M11 4L17 16L20 87H12Z',s.base)+path('M5 16L11 3L17 16Z',metal)+rect(4,21,14,5,s.cloth)+rect(10,29,2,44,metal);
 // Staggered joints and angled shoulders on the cut stones.
 const course=(y,cuts)=>cuts.slice(1).map((end,i)=>{
   const w=end-cuts[i];
   return group(cuts[i],y,1,path('M0 24V5L5 0H'+(w-4)+'L'+w+' 5V24L'+(w-5)+' 29H5Z',i%2?wall:'url(#ashlar)')+
    path('M1 23V5L5 1H'+(w-5)+'L'+(w-9)+' 5H7Z',ivory)+path('M5 28L9 24H'+(w-5)+'L'+(w-1)+' 9V24L'+(w-5)+' 28Z',s.base));
 }).join('');
 const masonry=rect(1,13,98,85,s.shade)+course(12,[0,29,73,100])+course(41,[0,50,100])+course(70,[0,35,67,100]);
 const rubble=path('M2 94V52L18 39L28 57L41 52L55 82L76 61L85 72L98 65V95Z',shadow)+
 path('M5 53L18 41L23 53L13 67L20 80L8 76Z',wall)+
 repeat(7,i=>'<g transform="translate('+(11+i*13)+' '+(86-(i*17%23))+') rotate('+(i*37%70-35)+')">'+rect(-10,-6,20,13,i%3?wall:roof)+rect(-10,-6,19,3,trim)+'</g>');
 let art;
 switch(kind){
  case 'landmark':
   art=[null,tent,group(4,18,.84,dwelling)+group(64,56,.38,tent),
    group(22,31,.65,dwelling)+group(-3,13,.51,tower)+group(53,13,.51,tower)+stairs,
    hall+stairs,
    group(6,2,.93,spire)+group(74,2,.93,spire)+group(13,12,.74,hall)+stairs+group(50,9,.83,sign)][stage];break;
  case 'home':art=stage===1?tent:dwelling+stairs+(stage===5?group(0,42,.53,spire)+group(88,42,.53,spire):'');break;
  case 'wall_stone':art=masonry+rect(0,7,100,7,trim)+repeat(4,i=>rect(4+i*25,1,17,8,wall));break;
  case 'seawall':art=masonry+rect(0,4,100,12,s.shade)+rect(0,3,100,4,trim)+repeat(4,i=>group(i*25,10,1,path('M0 0Q7 -6 13 0T25 0V4Q17 9 13 4T0 4Z','#91dbda')))+group(50,50,1.6,sign);break;
  case 'wall_timber':art=repeat(6,i=>group(i*16+2,i%2*5,1,path('M0 92V15L8 0L16 15V92Z','url(#cedar)')+path('M1 16L8 2L6 16Z',ivory)+rect(3,21,2,60,'#d68d47')))+[30,72].map(y=>rect(0,y,100,11,s.shade)+repeat(6,i=>circle(i*16+9,y+5,3,metal))).join('');break;
  case 'ruin':art=group(5,7,.92,spire)+rubble;break;
  case 'rubble':art=rubble;break;
  case 'temple':art=hall+stairs;break;
  case 'tower':art=tower+stairs;break;
  case 'observatory':art=group(11,23,.78,hall)+stairs+circle(50,29,23,metal)+circle(50,29,19,'#152e4b')+path('M50 10L54 24L69 29L54 33L50 48L46 33L31 29L46 24Z',metal)+circle(50,29,5,s.roof);break;
  case 'granary':art=dwelling+stairs+rect(35,43,30,40,'#95532d')+repeat(3,i=>group(41+i*9,48+(i%2)*4,.78,rect(-1,7,2,29,ivory)+repeat(3,j=>path('M0 '+(8+j*7)+'l-6 -7v7l6 6l6 -6v-7Z',gold))));break;
  case 'workshop':art=group(0,10,.94,dwelling)+rect(65,7,17,50,wall)+rect(62,5,23,7,s.base)+stairs+path('M29 80V66A20 20 0 0 1 69 66V80Z',line)+path('M47 79Q29 69 49 54Q45 63 56 68L58 59Q70 81 47 79','#fa8131')+circle(49,74,6,gold);break;
  case 'shelter':art=stairs+path('M2 85L13 49L26 46L32 31L70 31L89 49L98 85Z',shadow)+group(10,4,.8,crown)+door+column(22)+column(70);break;
  case 'vault':art=dwelling+stairs+circle(50,64,24,metal)+circle(50,64,20,s.shade)+group(50,64,1.4,sign);break;
  case 'banner':art=stairs+rect(48,6,4,78,metal)+path('M24 13H76V53L50 68L24 53Z',s.cloth)+rect(21,10,58,5,metal)+group(50,36,1.7,sign);break;
  default:return null;
 }
 const defs=gradient('cedar','#f3b863','#60361e')+gradient('ashlar',ivory,s.base)+gradient('wall',s.wall,s.base)+gradient('roof',s.highlight,s.roof)+gradient('metal','#fff5af','#c77a21')+gradient('shadow',s.base,'#443029');
 return '<svg xmlns="http://www.w3.org/2000/svg" width="192" height="192" viewBox="0 0 100 100"><defs>'+defs+'</defs><g stroke="'+line+'" stroke-width="1.15" stroke-linejoin="round">'+art+'</g></svg>';
}
export function cityAsset(house,stage,kind){
 const key=house+':'+stage+':'+kind;
 if(!cache.has(key)){
  const svg=Object.hasOwn(styles,house)?illustration(house,stage,kind):null;
  cache.set(key,svg?'data:image/svg+xml,'+encodeURIComponent(svg):'/assets/city/'+kind+'.svg');
 }
 return cache.get(key);
}
export function cityImage(house,stage,kind){
 const key=house+':'+stage+':'+kind;
 if(!sprites.has(key)){
  const image=new Image();image.src=cityAsset(house,stage,kind);sprites.set(key,image);
 }
 return sprites.get(key);
}
export function citySprite(g,house,stage,kind,x,y,size){
 const image=cityImage(house,stage,kind);
 if(image.naturalWidth)g.drawImage(image,x-size/2,y-size,size,size);
}

// Keep the street layout independent of the combat grid.
export function streetLots(m){
 const positions=[[301,300],[737,300],[360,151],[681,151],[223,151],[832,151],[388,461],[612,461],[239,460],[782,455],[99,147],[947,157],[406,277],[645,277],[843,286]];
 const losses=(m.fallen||[]).filter(f=>!m.blocks.some(b=>b.bx===f.bx&&b.by===f.by)).map(f=>({...f,fallen:true}));
 const sites=[...m.blocks,...losses].filter(b=>!['banner','seawall','wall_timber','wall_stone'].includes(b.kind)).sort((a,b)=>a.by-b.by||a.bx-b.bx);
 return positions.map(([x,y],i)=>({x,y,size:i>11?70:94,...sites[i]}));
}
export function newCells(before,after){
 return after.filter(b=>!before.some(a=>a.bx===b.bx&&a.by===b.by&&a.kind===b.kind)).map(b=>b.bx+','+b.by);
}
