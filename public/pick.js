// Which square of the island is under a point, counting each tile's height and the things standing on it.
// World coordinates: iso(x, y) is the top corner of a flat tile; a raised tile is drawn `height` pixels higher.
export const TW = 32, TH = 16;

// The things that stand above a tile (huts, towers, megaliths) and can be tapped as well as the ground.
// Each is a box around the tile's top corner: [left, top, right, bottom], in base pixels.
export const STANDING = { plot: [-11, -16, 13, 13], work: [-12, -26, 12, 10], site: [-11, -14, 11, 10] };

const inDiamond = (px, py, cx, cy) => Math.abs(px - cx) / (TW / 2) + Math.abs(py - (cy + TH / 2)) / (TH / 2) <= 1;

// The tile's whole footprint on screen: its top face, plus the earth below its front edges.
function onTile(px, py, cx, top, h) {
  if (inDiamond(px, py, cx, top)) return true;
  if (h <= 0 || Math.abs(px - cx) > TW / 2) return false;
  const edge = top + TH - (Math.abs(px - cx) / (TW / 2)) * (TH / 2); // the front edge of the top face at this x
  return py >= edge && py <= edge + h;
}

// heightOf(x, y) gives a tile's height; things is a list of { x, y, kind } standing on tiles.
export function pickTile(wx, wy, size, heightOf, things = []) {
  // Things first, front-most first: a tap on a hut's roof means that hut.
  let best = null, bestDepth = -Infinity;
  for (const t of things) {
    const box = STANDING[t.kind];
    if (!box) continue;
    const cx = (t.x - t.y) * TW / 2, top = (t.x + t.y) * TH / 2 - heightOf(t.x, t.y);
    if (wx >= cx + box[0] && wx <= cx + box[2] && wy >= top + box[1] && wy <= top + box[3]) {
      const depth = t.x + t.y;
      if (depth > bestDepth) { best = { x: t.x, y: t.y }; bestDepth = depth; }
    }
  }
  if (best) return best;
  // Then the ground. The flat guess, then every tile near it, keeping the one nearest the viewer.
  const gx = Math.floor((wx / (TW / 2) + (wy - TH / 2) / (TH / 2)) / 2 + 0.5);
  const gy = Math.floor(((wy - TH / 2) / (TH / 2) - wx / (TW / 2)) / 2 + 0.5);
  // A raised tile is drawn higher, so the tile under a point can be up to a few rows nearer the viewer than the flat guess.
  let pick = null, pickDepth = -Infinity;
  for (let x = gx - 1; x <= gx + 4; x++) {
    for (let y = gy - 1; y <= gy + 4; y++) {
      if (x < 0 || y < 0 || x >= size || y >= size) continue;
      const h = heightOf(x, y);
      const cx = (x - y) * TW / 2, top = (x + y) * TH / 2 - h;
      if (onTile(wx, wy, cx, top, h) && x + y > pickDepth) { pick = { x, y }; pickDepth = x + y; }
    }
  }
  if (pick) return pick;
  return gx >= 0 && gy >= 0 && gx < size && gy < size ? { x: gx, y: gy } : null;
}
