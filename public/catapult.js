// A small pixel-art catapult, drawn from text grids so it needs no image files.
// The frame stays still; the throwing arm turns about the top of the A-frame.

const PAL = {
  B: '#24160c', // outline
  D: '#4a2f18', // dark wood
  W: '#7a5230', // wood
  L: '#a8794a', // light wood
  I: '#5c5a58', // iron
  i: '#8c8a86', // iron highlight
  R: '#cdb487', // rope
  S: '#6e6a64', // stone in the counterweight
};

// 24 x 15. The arm pivots at column 12, row 2.
const FRAME = [
  '...........BBB..........',
  '..........BRRRB.........',
  '..........BLRLB.........',
  '.........BWB.BWB........',
  '.........BWB.BWB........',
  '........BWB...BWB.......',
  '........BWB...BWB.......',
  '.......BWB.....BWB......',
  '..BBBBBBBBBBBBBBBBBBBB..',
  '.BLLLLLLLLLLLLLLLLLLLLB.',
  '.BWWDWWWWWWWWWWWWWWDWWB.',
  '..BBBBBBBBBBBBBBBBBBBB..',
  '..BiIIB..........BiIIB..',
  '..BIDIB..........BIDIB..',
  '...BBB............BBB...',
];

// 26 x 7, drawn pointing right. The pivot is column 7, row 3.
// Left end: the stone counterweight. Right end: the sling cup.
const ARM = [
  'BBBBB.....................',
  'BSSSB................BBBB.',
  'BSiSBBBBBBBBBBBBBBBBBBRRB.',
  'BSSSBLLLLLLLLLLLLLLLLBRRRB',
  'BSSSBBBBBBBBBBBBBBBBBBRRB.',
  'BSSSB................BBBB.',
  'BBBBB.....................',
];
const ARM_PIVOT = [7, 3];
const FRAME_PIVOT = [12, 2];

function paint(grid) {
  const c = document.createElement('canvas');
  c.width = Math.max(...grid.map((r) => r.length));
  c.height = grid.length;
  const g = c.getContext('2d');
  grid.forEach((row, y) => [...row].forEach((ch, x) => {
    if (PAL[ch]) { g.fillStyle = PAL[ch]; g.fillRect(x, y, 1, 1); }
  }));
  return c;
}

let frameImg = null, armImg = null;

// cx, cy: screen point on the ground under the catapult's middle.
// px: screen size of one art pixel. armAngle: radians, 0 = pointing forward, y up.
export function drawCatapult(g, cx, cy, px, armAngle, hurt = false) {
  if (!frameImg) { frameImg = paint(FRAME); armImg = paint(ARM); }
  const left = cx - (frameImg.width / 2) * px;
  const top = cy - frameImg.height * px;
  g.save();
  g.imageSmoothingEnabled = false;
  if (hurt) g.filter = 'brightness(0.75) sepia(0.4)';
  // Arm behind the frame's front post looks odd, so draw it first, then the frame.
  const pivX = left + (FRAME_PIVOT[0] + 0.5) * px, pivY = top + (FRAME_PIVOT[1] + 0.5) * px;
  g.save();
  g.translate(pivX, pivY);
  g.rotate(-armAngle);
  g.drawImage(armImg, -(ARM_PIVOT[0] + 0.5) * px, -(ARM_PIVOT[1] + 0.5) * px, armImg.width * px, armImg.height * px);
  g.restore();
  g.drawImage(frameImg, left, top, frameImg.width * px, frameImg.height * px);
  // Axle pin over the arm.
  g.fillStyle = PAL.i;
  g.fillRect(pivX - px / 2, pivY - px / 2, px, px);
  g.restore();
}

// How wide the catapult is, in art pixels.
export const CATAPULT_ART_WIDTH = FRAME[0].length;
