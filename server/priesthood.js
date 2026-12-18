// The Priesthood: four computer-run strongholds, one in each House's lands, that anyone can raid.
// They are rebuilt and restocked every dawn, and grow stronger as the season goes on.
// Toppling a stronghold's banner uncovers one of the secrets they keep.
import { island, gameDay, getPlayer, calOf } from './game.js';
import { HOUSES } from './world.js';
import { ISLAND } from './season.js';
import { isSite } from './works.js';
import { isSite as isExpeditionSite } from './expeditions.js';

export const STRONGHOLD_NAMES = {
  atlas: 'Priesthood of the Sealed Gate',
  gadeirus: 'Priesthood of the Silent Tower',
  mneseus: 'Priesthood of the Hidden Star',
  azaes: 'Priesthood of the Drowned Altar',
};

// Secrets, in the order raiders uncover them.
export const SECRETS = [
  { title: 'The sealed count', text: 'Keep the count of the years, and tell it to no one. People who know the number stop building our temples.' },
  { title: 'The chisel order', text: 'Where the old builders carved the star of fire on a wall, chisel it out and carve a king in its place.' },
  { title: 'The high chambers', text: 'The chambers in the mountain are for the priests and the kings. Let the rest believe the temple walls will hold.' },
  { title: 'The burned record', text: 'After the last turning the sun rose where it used to set. We wrote it down, and then we burned what we wrote.' },
  { title: 'The ledger of places', text: 'On the ships there is room for few. The list is kept in the inner room. No name is added without gold.' },
  { title: 'The Dragon\'s road', text: 'It comes out of the dark between the stars, and its tail points at the waters. Each night it is a little brighter.' },
  { title: 'Why we hide it', text: 'If the people knew, they would build walls for themselves and climb the hills, and no one would carry stone for us.' },
  { title: 'The last page', text: 'When the star of fire stands at the gate of the moon, close the doors of the high chambers. Open them to no one.' },
];

// Three layouts, stronger as the weeks pass. [bx, by, kind]; by 0 is the ground. The banner sits at (10, 0).
export const LAYOUTS_FOR_TEST = [
  [
    [2, 0, 'wall_timber'], [3, 0, 'wall_stone'], [4, 0, 'granary'], [5, 0, 'temple'], [6, 0, 'home'], [7, 0, 'wall_stone'], [8, 0, 'tower'],
    [3, 1, 'wall_timber'], [4, 1, 'home'], [5, 1, 'wall_stone'], [6, 1, 'wall_timber'], [7, 1, 'tower'],
    [5, 2, 'observatory'],
  ],
  [
    [1, 0, 'wall_stone'], [2, 0, 'tower'], [3, 0, 'wall_stone'], [4, 0, 'granary'], [5, 0, 'temple'], [6, 0, 'workshop'], [7, 0, 'wall_stone'], [8, 0, 'tower'], [9, 0, 'wall_stone'],
    [2, 1, 'wall_timber'], [3, 1, 'home'], [4, 1, 'wall_stone'], [5, 1, 'wall_stone'], [6, 1, 'home'], [7, 1, 'wall_timber'], [8, 1, 'tower'],
    [4, 2, 'tower'], [5, 2, 'observatory'], [6, 2, 'wall_timber'],
    [5, 3, 'wall_stone'],
  ],
  [
    [0, 0, 'wall_stone'], [1, 0, 'tower'], [2, 0, 'wall_stone'], [3, 0, 'wall_stone'], [4, 0, 'granary'], [5, 0, 'temple'], [6, 0, 'workshop'], [7, 0, 'wall_stone'], [8, 0, 'wall_stone'], [9, 0, 'tower'],
    [1, 1, 'tower'], [2, 1, 'wall_stone'], [3, 1, 'home'], [4, 1, 'wall_stone'], [5, 1, 'wall_stone'], [6, 1, 'home'], [7, 1, 'wall_stone'], [8, 1, 'tower'], [9, 1, 'wall_stone'],
    [2, 2, 'wall_stone'], [4, 2, 'tower'], [5, 2, 'observatory'], [6, 2, 'wall_stone'],
    [2, 3, 'tower'], [5, 3, 'tower'], [9, 2, 'wall_stone'],
  ],
];

// How far into its season a stronghold's board is, from 0 to 1, and the week (for restocking).
function progress(now, cal) { return (cal.dayInSeason(cal.seasonDay(gameDay(now))) - 1) / cal.days; }
function week(now, cal) { return Math.max(1, Math.ceil(cal.dayInSeason(cal.seasonDay(gameDay(now))) / 7)); }
// The three layouts in turn, a third of the season each.
export function layoutFor(now, cal = ISLAND) { return LAYOUTS_FOR_TEST[Math.min(LAYOUTS_FOR_TEST.length - 1, Math.floor(progress(now, cal) * 3))]; }

// High ground near the middle of a House's quarter.
function siteFor(db, house, boardId = 0) {
  const taken = new Set(db.prepare('SELECT plot_x, plot_y FROM players WHERE plot_x IS NOT NULL AND COALESCE(board_id, 0) = ?').all(boardId).map((r) => `${r.plot_x},${r.plot_y}`));
  const n = Math.sqrt(island.length);
  const cx = { atlas: n / 4, gadeirus: 3 * n / 4, mneseus: 3 * n / 4, azaes: n / 4 }[house];
  const cy = { atlas: n / 4, gadeirus: n / 4, mneseus: 3 * n / 4, azaes: 3 * n / 4 }[house];
  const spots = island.filter((t) => t.region === house && !taken.has(`${t.x},${t.y}`) && !isSite(t.x, t.y) && !isExpeditionSite(t.x, t.y) && ['peak', 'quarry', 'grass'].includes(t.terrain));
  spots.sort((a, b) => (a.terrain === 'peak' ? 0 : 1) - (b.terrain === 'peak' ? 0 : 1) || Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy));
  return spots[0];
}

// Make sure the four strongholds exist, on the island everyone shared or on one board. Safe to call often.
export function ensureStrongholds(db, now = Date.now(), boardId = 0) {
  for (const h of HOUSES) {
    const email = boardId ? `priesthood-${h.id}-b${boardId}@npc.megalith` : `priesthood-${h.id}@npc.megalith`;
    if (db.prepare('SELECT id FROM players WHERE email = ?').get(email)) continue;
    const site = siteFor(db, h.id, boardId);
    if (!site) continue;
    db.prepare(`INSERT INTO players (email, name, house, plot_x, plot_y, npc, tutorial_step, settled_at, created_at, board_id)
                VALUES (?, ?, 'priesthood', ?, ?, 1, 99, ?, 0, ?)`).run(email, STRONGHOLD_NAMES[h.id], site.x, site.y, now, boardId || null);
  }
}

// Rebuild and restock a stronghold once per game day.
export function restore(db, npcId, now = Date.now()) {
  const p = getPlayer(db, npcId);
  if (!p || !p.npc) return p;
  const today = gameDay(now);
  if (p.npc_day === today) return p;
  const cal = calOf(db, p);
  const w = week(now, cal);
  db.prepare('DELETE FROM plot_blocks WHERE player_id = ?').run(npcId);
  const ins = db.prepare('INSERT INTO plot_blocks (player_id, bx, by, kind) VALUES (?, ?, ?, ?)');
  for (const [bx, by, kind] of fortressFor(keeperHouse(p),layoutFor(now, cal))) ins.run(npcId, bx, by, kind);
  ins.run(npcId, 10, 0, 'banner');
  db.prepare(`UPDATE players SET stone = ?, timber = ?, food = ?, ore = ?, npc_day = ?, settled_at = ? WHERE id = ?`)
    .run(40 + 10 * w, 30 + 8 * w, 30 + 6 * w, 2 + Math.floor(w / 2), today, now, npcId); // what a raider can carry off, in line with a day's gathering
  return getPlayer(db, npcId);
}

export function restoreAll(db, now = Date.now(), boardId = 0) {
  for (const r of db.prepare('SELECT id FROM players WHERE npc = 1 AND COALESCE(board_id, 0) = ?').all(boardId)) restore(db, r.id, now);
}

// Each keeper strengthens a different part of the three seasonal layouts.
export const keepers={
 atlas:['Orun the Mason','wall_stone'],
 gadeirus:['Neria of the Watch','tower'],
 mneseus:['Ishar the Seer','observatory'],
 azaes:['Tala of the Deep','temple']
};
export function keeperHouse(p){
 return Object.keys(STRONGHOLD_NAMES).find(h=>STRONGHOLD_NAMES[h]===p.name);
}
export function keeperFor(p){
 return keepers[keeperHouse(p)];
}

// Front to rear. Keep the same inventory and banner approach for each season tier.
const profiles={
 atlas:   ['321112111','4322122211','5432223221'],
 gadeirus:['141111121','1412111522','1512221525'],
 mneseus: ['111141211','1122522221','1223633222'],
 azaes:   ['121111141','1212122342','1322222552']
};
export function fortressFor(house,layout){
  if(!profiles[house]) return layout;
  const tier=LAYOUTS_FOR_TEST.indexOf(layout);
  const heights=[...profiles[house][tier]].map(Number);
  const kinds=layout.map(b=>b[2]), out=[];
  const signature=keepers[house][1];
  function put(x,y,preferred){
    let i=kinds.indexOf(preferred);
    if(i<0)i=kinds.findIndex(k=>k!==signature && k!=='tower');
    out.push([x,y,kinds.splice(Math.max(i,0),1)[0]]);
  }
  const tallest=heights.indexOf(Math.max(...heights));
  for(let x=0;x<heights.length;x++){
    for(let y=0;y<heights[x];y++){
      const top=y===heights[x]-1;
      const special=house==='atlas'?x===0:x===tallest && top;
      put(x,y,special?signature:top&&heights[x]>=3?'tower':y===0?'wall_stone':'home');
    }
  }
  return out;
}
