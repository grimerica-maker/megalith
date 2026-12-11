// The Great Works: one megalith per House, raised stone by stone by everyone in that House.
// Each player's hauled stones are kept on their row; a House's total is the sum of its members.
// Every stage finished gives the whole House something lasting.
import { HOUSES } from './world.js';

export const HAUL_COST = { stone: 20, timber: 5 };
// Once a day, a work party can haul a stone without a move, if the stores can feed and equip it.
export const PARTY_COST = { stone: 60, timber: 20, food: 30 };

// Stones needed to finish each stage (running totals), and what it gives every member of the House.
export const STAGES = [
  { at: 8, name: 'The foundation', gives: 'Gathering +5% for everyone in the House.' },
  { at: 20, name: 'The stone ring', gives: 'The sea breaks on it: every wave on your House\'s lands, the Great Flood too, comes in one block lower.' },
  { at: 36, name: 'The pillars', gives: 'Its shadows read the omens: everyone sees where the next disaster will land.' },
  { at: 56, name: 'The lintels', gives: 'Gathering +10% more for everyone in the House.' },
  { at: 80, name: 'The sky stone', gives: 'Aligned to the Dragon\'s return. It will count for the most when the Flood comes.' },
];

// The four sites sit around the middle of the island, one in each House's quarter, matching the island's symmetry.
const N = 64;
const ATLAS_SITE = [27, 27];
export const SITES = {};
{
  let [x, y] = ATLAS_SITE;
  for (const h of HOUSES) { SITES[h.id] = { x, y }; [x, y] = [N - 1 - y, x]; }
}
export const isSite = (x, y) => Object.values(SITES).some((s) => s.x === x && s.y === y);

// Stones hauled by a House's people on one board (0: the island everyone shared). Computer-run players count;
// the Priesthood doesn't.
export function stonesOf(db, house, boardId = 0) {
  return db.prepare('SELECT COALESCE(SUM(hauled), 0) AS n FROM players WHERE house = ? AND npc != 1 AND COALESCE(board_id, 0) = ?').get(house, boardId).n;
}

export function stageOf(stones) {
  let s = 0;
  for (const st of STAGES) if (stones >= st.at) s++;
  return s;
}

// What finished stages give.
export const gatherBonus = (stage) => (stage >= 1 ? 0.05 : 0) + (stage >= 4 ? 0.1 : 0);
export const waveCut = (stage) => (stage >= 2 ? 1 : 0);
export const seesOmens = (stage) => stage >= 3;

export function houseStage(db, house, boardId = 0) { return house ? stageOf(stonesOf(db, house, boardId)) : 0; }

// Everything about one House's work, for the map and the panel.
export function view(db, house, boardId = 0) {
  const stones = stonesOf(db, house, boardId);
  const stage = stageOf(stones);
  const top = db.prepare('SELECT name, hauled FROM players WHERE house = ? AND hauled > 0 AND npc != 1 AND COALESCE(board_id, 0) = ? ORDER BY hauled DESC LIMIT 5').all(house, boardId);
  return { house, ...SITES[house], stones, stage, stages: STAGES, next: STAGES[stage] || null, top };
}

export function allViews(db, boardId = 0) {
  return HOUSES.map((h) => {
    const stones = stonesOf(db, h.id, boardId);
    return { house: h.id, ...SITES[h.id], stones, stage: stageOf(stones) };
  });
}
