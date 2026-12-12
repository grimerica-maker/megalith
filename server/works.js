// The Great Works: one megalith per House, raised stone by stone by everyone in that House.
// Each player's hauled stones are kept on their row; a House's total is the sum of its members.
// Every stage finished gives the whole House something lasting.
import { HOUSES } from './world.js';

export const HAUL_COST = { stone: 10, timber: 10, food: 10 };
// Once a day, a work party can haul a stone without a move, if the stores can feed and equip it.
export const PARTY_COST = { stone: 25, timber: 25, food: 25 };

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

// On a board the megalith is sized to the House: every member adds their share of stones to each stage, so a
// House of one can finish it, and a full House has to work as hard. The island everyone shares keeps the old sizes.
export const SHARE_PER_MEMBER = Number(process.env.MEGALITH_SHARE || 0.5);
export function needScale(db, house, boardId = 0) {
  if (!boardId || !house) return 1;
  const n = db.prepare('SELECT COUNT(*) AS n FROM players WHERE house = ? AND npc = 0 AND board_id = ?').get(house, boardId).n;
  return Math.max(1, n) * SHARE_PER_MEMBER;
}
export const stagesFor = (scale = 1) => STAGES.map((st) => ({ ...st, at: Math.max(1, Math.round(st.at * scale)) }));

export function stageOf(stones, scale = 1) {
  let s = 0;
  for (const st of stagesFor(scale)) if (stones >= st.at) s++;
  return s;
}

// What finished stages give.
export const gatherBonus = (stage) => (stage >= 1 ? 0.05 : 0) + (stage >= 4 ? 0.1 : 0);
export const waveCut = (stage) => (stage >= 2 ? 1 : 0);
export const seesOmens = (stage) => stage >= 3;

export function houseStage(db, house, boardId = 0) { return house ? stageOf(stonesOf(db, house, boardId), needScale(db, house, boardId)) : 0; }

// Everything about one House's work, for the map and the panel.
export function view(db, house, boardId = 0) {
  const stones = stonesOf(db, house, boardId);
  const scale = needScale(db, house, boardId);
  const stage = stageOf(stones, scale);
  const stages = stagesFor(scale);
  const top = db.prepare('SELECT name, hauled FROM players WHERE house = ? AND hauled > 0 AND npc != 1 AND COALESCE(board_id, 0) = ? ORDER BY hauled DESC LIMIT 5').all(house, boardId);
  return { house, ...SITES[house], stones, stage, stages, next: stages[stage] || null, top };
}

export function allViews(db, boardId = 0) {
  return HOUSES.map((h) => {
    const stones = stonesOf(db, h.id, boardId);
    const scale = needScale(db, h.id, boardId);
    return { house: h.id, ...SITES[h.id], stones, stage: stageOf(stones, scale), need: stagesFor(scale).at(-1).at };
  });
}
