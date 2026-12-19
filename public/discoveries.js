// These six squares are open in every existing sea chart. None replaces an
// encounter, changes a command or alters an old saved course.
export const islands={
 atlas:{sky:'#74bad2',sea:'#137f89',rock:'#385c65',sun:'#ffe2a3',type:'stairs',
  tale:'At low tide the stair descends another seven steps. The compass points down the drowned road.',
  sites:[[3,3,'Tide gate','Shells line the lintel where a harbour once stood.'],[11,5,'Flood marks','The highest notch is a full mast above the old quay.']]},
 gadeirus:{sky:'#d69069',sea:'#226c80',rock:'#574452',sun:'#ffedbd',type:'jetty',
  tale:'The shipwrights carved each reef into the rudder. The last cut marks a channel through the rocks.',
  sites:[[8,5,'Hull ribs','The ribs were joined with pegs of black cedar.'],[11,3,'Bell buoy','A bronze bell still rings above the sunken channel.']]},
 mneseus:{sky:'#a56983',sea:'#374979',rock:'#412c4a',sun:'#ffba6e',type:'shrine',
  tale:'The lens turns the setting sun into a narrow red line. It falls exactly across the altar.',
  sites:[[3,3,'Glass reef','The sea cooled a river of lava into black glass.'],[8,5,'Star altar','Seven cups cut into the rock mirror the winter sky.']]},
 azaes:{sky:'#9ccfab',sea:'#167c79',rock:'#2f624d',sun:'#fff2ac',type:'garden',
  tale:'Inside the amber, a single grain holds the imprint of a harvest older than the island.',
  sites:[[8,3,'Rain jars','Clay vessels catch fresh rain beneath the palms.'],[11,5,'Seed boats','Tiny reed boats carry seed from shore to shore.']]}
};
export function discoveries(key,trail){
 return islands[key].sites.flatMap(([a,b],i)=>trail.some(([x,y])=>x===a&&y===b)?[i]:[]);
}
export function voyageLog(key,trip,previous){
 const found=discoveries(key,trip.trail);
 return {found:[...new Set([...(previous?.found||[]),...found])].sort(),
   hull:trip.hp,corsairs:trip.victories,steps:trip.trail.length-1};
}

// The same coast is used on the atlas and at landfall.
export function panorama(key){
 const {type,sky,sea,rock,sun}=islands[key];
 const repeat=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
 const palm=(x,y,k)=>`<g transform="translate(${x} ${y}) scale(${k})"><path d="M0 0Q-16 -40 1 -78" stroke="#693e2a" stroke-width="8" fill="none"/>${repeat(7,i=>`<path transform="translate(0 -78) rotate(${i*47})" d="M0 0Q23 -28 49 5Q31 -4 18 4L20 -1L10 4Z" fill="${i%2?'#8eaa48':'#275847'}"/>`)}</g>`;
 const temple=`<path fill="#2c2125" d="M315 198V131H470V198Z"/>${repeat(6,i=>`<path d="M${316+i*28} 194v-64h15v64" fill="#efc78a" stroke="#865535" stroke-width="3"/>`)}<path d="M293 129L392 80L492 129Z" fill="#a44530" stroke="#ffd997" stroke-width="7"/><circle cx="392" cy="111" r="9" fill="#ffc150"/>`;
 const front={
  stairs:temple+repeat(11,i=>`<rect x="${310-i*8}" y="${190+8*i}" width="${166+i*16}" height="8" fill="#e5c9a2" stroke="#795642" stroke-width="2"/>`),
  jetty:repeat(8,i=>`<path d="M${218+i*45} ${185+i*4}v60m-12 -46h40" stroke="#482b28" stroke-width="12"/>`)+
  '<path d="M340 180L340 45L351 45L351 180ZM349 55Q439 98 437 160L354 143ZM334 79L267 150L333 134Z" fill="#ffedc9"/><path d="M249 162Q375 189 477 148L446 197H279Z" fill="#652d22" stroke="#d98e49" stroke-width="6"/>',
  shrine:temple+'<path d="M330 197L269 233L389 210L345 244L471 203L438 194Z" fill="#ff8d37"/>'+repeat(18,i=>`<circle cx="${290+(i*41)%204}" cy="${20+(i*31)%95}" r="2" fill="#ffd579"/>`),
  garden:repeat(5,i=>`<path d="M${303-i*20} ${130+i*19}h${155+i*40}l23 19H${277-i*20}Z" fill="#a9ba42" stroke="#56652c" stroke-width="4"/>`)+palm(301,140,.85)+palm(448,158,1.12)+palm(501,194,.7)
 }[type];
 return `<svg preserveAspectRatio="xMidYMid slice" viewBox="0 0 720 288" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><rect width="720" height="288" fill="${sky}"/><circle cx="165" cy="104" r="68" fill="${sun}" opacity=".28"/><circle cx="165" cy="104" r="48" fill="${sun}"/><path d="M0 116L80 63L218 159L290 96L371 153L565 46L590 56L720 164V198H0Z" fill="${rock}" opacity=".54"/><path d="M0 170L82 121L172 167L292 131L381 168L528 106L720 165V190H0Z" fill="${rock}" opacity=".81"/><rect y="179" width="720" height="109" fill="${sea}"/>
 ${repeat(60,i=>`<path stroke="${i%3?'#b2f8f0':sun}" opacity=".5" stroke-width="2" d="M${i*61%720} ${187+i*17%99}h${i%25+10}"/>`)}
 <path d="M110 224L215 187L258 162L315 178L490 150L535 179L625 215L552 231L218 241Z" fill="${rock}" stroke="#f7db94" stroke-width="6"/>${front}
 ${palm(588,211,.81)}${palm(633,219,.56)}<path d="M3 257L85 232L174 288H0ZM720 224L568 288H720Z" fill="#143e40"/>${palm(66,254,1.16)}
 <path d="M224 53q12 -4 18 7q4 -13 19 -13M269 36q10 -2 15 6q7 -11 15 -9" fill="none" stroke="#213d44" stroke-width="4"/></svg>`;
}
