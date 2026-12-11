// Who is on the island right now, and where they are looking: the BrowserQuest idea of seeing other players live,
// scaled down to a map you tap rather than walk. Kept in memory only; nothing here is saved.
import { SIZE } from './world.js';

export const STALE_MS = 60_000;

export function createPresence() {
  const here = new Map(); // pid -> { x, y, at, name, house }
  return {
    // A player's view moved: remember the tile at its centre. Returns true if anything changed.
    look(pid, info, x, y, now = Date.now()) {
      if (!pid || !info || !info.house) return false;
      x = Math.floor(Number(x)); y = Math.floor(Number(y));
      if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x >= SIZE || y >= SIZE) return false;
      const was = here.get(pid);
      here.set(pid, { x, y, at: now, name: info.name, house: info.house });
      return !was || was.x !== x || was.y !== y;
    },
    drop(pid) { return here.delete(pid); },
    // Everyone seen in the last minute.
    list(now = Date.now()) {
      for (const [pid, p] of here) if (now - p.at > STALE_MS) here.delete(pid);
      return [...here].map(([pid, p]) => ({ pid, x: p.x, y: p.y, name: p.name, house: p.house }));
    },
  };
}

// What to show everyone when a player does something on the map, or null if it isn't shown.
export function actEvent(key, player, body, workSite) {
  if (!player || !player.house) return null;
  const at = (x, y, kind) => (x == null ? null : { type: 'act', pid: player.id, name: player.name, house: player.house, x, y, kind });
  switch (key) {
    case 'POST /api/gather': return body && Number(body.villagers) > 0 ? at(Math.floor(body.x), Math.floor(body.y), 'gather') : null;
    case 'POST /api/fortify': return at(player.plot_x, player.plot_y, 'wall');
    case 'POST /api/haul': case 'POST /api/haul/party': return workSite ? at(workSite.x, workSite.y, 'haul') : null;
    case 'POST /api/recruit': return at(player.plot_x, player.plot_y, 'recruit');
    case 'POST /api/block': return at(player.plot_x, player.plot_y, 'build');
    default: return null;
  }
}
