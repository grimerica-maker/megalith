// Original small heraldic portraits. Only fixed palette and path data go into the SVG.
const portraits={
 atlas:['#b24b28','#ffc05c','#b9673c','M9 35V16L18 20L21 7H43L46 20L55 16V35L46 23H18Z','M17 32L26 40H38L47 32L44 49L32 58L20 49Z'],
 gadeirus:['#12628a','#8fe6eb','#ac6946','M8 39Q4 14 26 13L32 3L38 13Q61 14 56 39L46 29L32 19L18 29Z','M14 26L9 52L21 46L18 27M50 26L55 52L43 46L46 27'],
 mneseus:['#622448','#ffae77','#935332','M6 42L16 10L25 15L32 2L39 15L48 10L58 42L43 29L32 22L21 29Z','M17 33L32 41L47 33L43 50L32 55L21 50Z'],
 azaes:['#246047','#e2d987','#d7895a','M10 35Q0 14 19 12Q12 22 23 20L32 5L41 20Q52 22 45 12Q64 14 54 35L44 27L32 22L20 27Z','M14 19Q0 47 23 55L17 38L20 22M50 19Q64 47 41 55L47 38L44 22']
};
export function crest(house){
 const [robe,gold,skin,crown,veil]=portraits[house];
 return `<svg viewBox="0 0 64 64" aria-hidden="true" class="keeper">
 <circle cx="32" cy="32" r="31" fill="#14222d" stroke="${gold}" stroke-width="2"/>
 <circle cx="32" cy="32" r="26" fill="${robe}" stroke="${gold}" stroke-dasharray="1 3" stroke-width="4"/>
 <path d="M10 53Q32 29 54 53Q32 72 10 53" fill="${robe}" stroke="${gold}"/>
 <path d="M16 22Q32 6 48 22L45 39L32 50L19 39Z" fill="${skin}"/>
 <path d="M32 19L47 23L44 39L32 50L32 40L37 38L32 30Z" fill="#56263a" opacity=".52"/>
 <path d="${veil}" fill="#241b2b" stroke="${gold}"/>
 <path d="M19 29L29 31M45 29L35 31" stroke="#321d23" stroke-width="3"/>
 <path d="M22 32H27M37 32H42" stroke="#fff8ca" stroke-width="2"/>
 <path d="${crown}" fill="${robe}" stroke="${gold}" stroke-width="2"/>
 <path d="M32 11L37 20L32 27L27 20Z" fill="${gold}"/>
 </svg>`;
}
