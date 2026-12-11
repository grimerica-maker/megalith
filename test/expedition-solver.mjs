// Solves every expedition by search, following Ena's hints: at each step it looks for the shortest run of actions that
// moves the hint on to a later step. Proves each expedition can be finished and that the hints lead the right way.
import { openDb } from '../server/db.js';
import * as game from '../server/game.js';
import * as auth from '../server/auth.js';
import * as ex from '../server/expeditions.js';

const db = openDb(':memory:');
const now = Date.parse('2026-12-08T15:00:00Z');
const link = auth.createLoginLink(db, 'solver@example.com', 'http://x', now);
const pid = auth.redeemLoginToken(db, new URL(link).searchParams.get('token'), now).playerId;
game.joinHouse(db, pid, 'Solver', 'atlas', now);
const get = (id) => db.prepare('SELECT state FROM expedition_runs WHERE player_id = ? AND exp_id = ?').get(pid, id).state;
const put = (id, st) => db.prepare('UPDATE expedition_runs SET state = ? WHERE player_id = ? AND exp_id = ?').run(st, pid, id);

function actions(id, st) {
  const s = JSON.parse(st), exp = ex.EXPEDITIONS[id], sc = exp.scenes[s.scene];
  const out = [];
  for (const prop of Object.keys(sc.props)) {
    out.push([prop, null]);
    for (const item of s.items) out.push([prop, item]);
  }
  for (const a of s.items) for (const b of s.items) if (a !== b) out.push([`bag:${b}`, a]);
  return out;
}

let ok = true;
for (const id of Object.keys(ex.EXPEDITIONS)) {
  game.playerView(db, pid, now);
  db.prepare('UPDATE players SET moves_used = 0 WHERE id = ?').run(pid);
  ex.open(db, pid, id, now);
  const hints = [];
  let steps = 0;
  while (!JSON.parse(get(id)).done && steps < 40) {
    const { hint: hintNow, step: stepNow } = ex.hint(db, pid, id);
    hints.push(hintNow);
    // Breadth-first search, up to 14 actions deep, for any state with a different hint (or finished).
    const start = get(id);
    const seen = new Set([start]);
    let frontier = [[start, []]], found = null;
    for (let depth = 0; depth < 14 && !found && frontier.length; depth++) {
      const next = [];
      for (const [st, path] of frontier) {
        for (const [prop, item] of actions(id, st)) {
          put(id, st);
          try { ex.act(db, pid, id, prop, item, now); } catch { continue; }
          const after = get(id);
          if (seen.has(after)) continue;
          seen.add(after);
          const done = JSON.parse(after).done;
          if (done || ex.hint(db, pid, id).step > stepNow) { found = [after, [...path, [prop, item]]]; break; }
          next.push([after, [...path, [prop, item]]]);
        }
        if (found) break;
      }
      frontier = next;
    }
    if (!found) { console.log(`${id}: STUCK after hint "${hintNow}"`); ok = false; break; }
    put(id, found[0]);
    console.log(`  ${id} · ${found[1].length} actions: ${found[1].map(([p, i]) => (i ? `${i}→${p}` : p)).join(', ')}`);
    steps++;
  }
  console.log(`${id}: ${JSON.parse(get(id)).done ? 'SOLVED' : 'NOT SOLVED'} in ${steps} hint steps`);
  if (!JSON.parse(get(id)).done) ok = false;
}
process.exit(ok ? 0 : 1);
