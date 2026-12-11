// Expeditions: short point-and-click adventures. Tap things to look, take and go; pick an item, then tap
// something to use it there. The rules run here on the server, so rewards can't be faked.
// Starting an expedition costs a move. Once begun it can be finished any day, and each one can be done once.
import { HOUSES } from './world.js';
import { GameError, settle, gameDay, MOVES_PER_DAY } from './game.js';

const fail = (m) => { throw new GameError(m); };

// Where each expedition starts on the island: one entrance in each House's lands, matching the symmetry.
const N = 64;
function sitesFrom([x, y]) {
  const out = {};
  for (const h of HOUSES) { out[h.id] = { x, y }; [x, y] = [N - 1 - y, x]; }
  return out;
}

export const ITEMS = {
  torch: { label: 'Old torch', icon: 'torch' },
  lit: { label: 'Burning torch', icon: 'lit' },
  oil: { label: 'Jar of oil', icon: 'jar' },
  key: { label: 'Star key', icon: 'key' },
  disc: { label: 'Bronze disc', icon: 'disc' },
};

const SIGNS = ['Lion', 'Water-bearer', 'Bull', 'Scorpion'];
const has = (s, item) => s.items.includes(item);
const give = (s, item) => { if (!has(s, item)) s.items.push(item); };
const drop = (s, item) => { s.items = s.items.filter((i) => i !== item); };

export const EXPEDITIONS = {
  'drowned-temple': {
    id: 'drowned-temple',
    title: 'The Drowned Temple',
    blurb: 'A temple the sea took long ago. At low tide its gate stands clear of the water, and someone has been going in.',
    sites: sitesFrom([8, 21]),
    start: 'gate',
    reward: { stone: 15, timber: 10, food: 15, ore: 5 },
    fragment: {
      title: 'The Star Chamber',
      text: 'The priests set the dial in the drowned temple to the Lion. The Lion rising with the sun, and the great waves beneath it: that was the sky the last time the Dragon came. Half a turn of the heavens later, it comes again.',
    },
    scenes: {
      gate: {
        name: 'The sea gate',
        intro: 'Wet steps lead up from the shore into a stone gate. It is dark inside and smells of salt and smoke.',
        dark: (s) => !has(s, 'lit') && !s.flags.keyTaken,
        props: {
          torch: {
            sprite: 'px:wall_torch', x: 1.5, y: 2.5, w: 1, h: 1,
            show: (s) => !s.flags.torchTaken,
            tap: (s) => { s.flags.torchTaken = true; give(s, 'torch'); return 'You pull an old torch from its bracket. Dry pitch, but no flame.'; },
          },
          brazier: {
            sprite: 'px:brazier', x: 3.5, y: 4.2, w: 1, h: 1.3, light: true,
            tap: () => 'A bronze bowl of coals, still glowing. Someone was here not long ago.',
            use: { torch: (s) => { drop(s, 'torch'); give(s, 'lit'); return 'You hold the torch to the coals. It catches, and light runs up the walls.'; } },
          },
          statue: {
            sprite: (s) => (s.flags.jarTaken ? 'px:statue' : 'px:statue_jar'), x: 7.6, y: 2.2, w: 1.2, h: 3.3,
            tap: (s) => {
              if (s.flags.jarTaken) return 'A stone priest with no head. Its hand is empty now.';
              s.flags.jarTaken = true; give(s, 'oil');
              return 'A stone priest with its head knocked off. In its hand is a sealed clay jar. Lamp oil, by the smell. You take it.';
            },
          },
          alcove: {
            sprite: 'px:alcove', x: 5.5, y: 3, w: 1, h: 1,
            tap: (s) => {
              if (s.flags.keyTaken) return 'An empty alcove.';
              if (!has(s, 'lit')) return 'An alcove in the wall. Too dark to see what is inside.';
              s.flags.keyTaken = true; give(s, 'key');
              return 'In the torchlight something glints at the back of the alcove: a bronze key with a head shaped like a star.';
            },
            use: { torch: () => 'The torch is not lit. It gives no light.' },
          },
          door: {
            sprite: (s) => (s.flags.doorOpen ? 'px:arch' : 'px:door'), x: 9.5, y: 3, w: 1.4, h: 2,
            tap: (s) => {
              if (s.flags.doorOpen) { s.scene = 'hall'; return null; }
              return 'A door bound in bronze. The keyhole is shaped like a star.';
            },
            use: { key: (s) => { s.flags.doorOpen = true; drop(s, 'key'); return 'The star key turns with a heavy clunk. The door swings inward on a hall full of water.'; } },
          },
        },
      },
      hall: {
        name: 'The flooded hall',
        intro: 'A long hall, its floor under black water. Four signs ring the far wall.',
        props: {
          back: {
            sprite: 'px:arch', x: 0.2, y: 3, w: 1.2, h: 2,
            tap: (s) => { s.scene = 'gate'; return null; },
          },
          water: {
            sprite: 'px:water', x: 0, y: 4.6, w: 12, h: 2.4, under: true,
            show: (s) => !s.flags.drained,
            tap: () => 'Cold, still water, deeper than you are tall. Something square sits on the bottom.',
          },
          wheel: {
            sprite: 'px:wheel', x: 2, y: 2.2, w: 1.4, h: 1.4,
            tap: (s) => (s.flags.drained ? 'The wheel turns easily now.' : 'A big bronze wheel for the sluice gates. Rusted solid. It will not move.'),
            use: { oil: (s) => { s.flags.drained = true; drop(s, 'oil'); return 'You pour oil over the axle and heave. The wheel shrieks, then turns, and the water drains away through the floor with a long sigh.'; } },
          },
          carving: {
            sprite: 'px:carving', x: 4.6, y: 0.8, w: 3, h: 2,
            tap: () => 'Four signs are carved around the wall: a lion, a water-bearer, a bull and a scorpion. Under the lion someone carved the sun rising, and great waves. Under the other three there is nothing.',
          },
          chest: {
            sprite: (s) => (s.flags.discTaken ? 'px:chest_open' : 'px:chest'), x: 8, y: 5, w: 1, h: 0.9,
            tap: (s) => {
              if (!s.flags.drained) return 'Something lies on the bottom, under deep water. You can\'t reach it.';
              if (s.flags.discTaken) return 'An empty chest.';
              s.flags.discTaken = true; give(s, 'disc');
              return 'A small chest, green with age. Inside is a bronze disc with four signs around its rim.';
            },
          },
          stairs: {
            sprite: 'px:arch', x: 10.4, y: 4, w: 1.2, h: 1.6,
            tap: (s) => {
              if (!s.flags.drained) return 'Stairs lead down, under the water.';
              s.scene = 'chamber'; return null;
            },
          },
        },
      },
      chamber: {
        name: 'The star chamber',
        intro: 'A small round room under the hall. One wall is a great stone dial.',
        props: {
          up: {
            sprite: 'px:arch', x: 0.2, y: 3.4, w: 1.2, h: 1.6,
            tap: (s) => { s.scene = 'hall'; return null; },
          },
          note: {
            sprite: 'px:scroll', x: 2.3, y: 5.2, w: 0.9, h: 0.6,
            tap: () => 'A scrap of reed paper, dropped by a priest: "Count kept. Chamber sealed. Let no one set the dial."',
          },
          dial: {
            sprite: (s) => (s.flags.discIn ? 'px:dial' : 'px:socket'), x: 4.5, y: 0.7, w: 3, h: 3, dial: true,
            tap: (s) => {
              if (!s.flags.discIn) return 'A great round socket in the wall, empty. Something belongs in it.';
              if (s.flags.opened) return `The dial rests on the ${SIGNS[s.flags.dial]}.`;
              s.flags.dial = (s.flags.dial + 1) % SIGNS.length;
              return `You turn the dial. It grinds round to the ${SIGNS[s.flags.dial]}.`;
            },
            use: { disc: (s) => { s.flags.discIn = true; s.flags.dial = 2; drop(s, 'disc'); return 'The disc fits the socket exactly. It turns with a grinding click and stops on the Bull.'; } },
          },
          lever: {
            sprite: (s) => (s.flags.opened ? 'px:lever_down' : 'px:lever_up'), x: 8.6, y: 3.8, w: 0.8, h: 1.5,
            tap: (s) => {
              if (s.flags.opened) return 'The lever stays down.';
              if (!s.flags.discIn) return 'You pull the lever. It clunks and springs back. Nothing happens.';
              if (s.flags.dial !== 0) return `You pull the lever. The dial shudders on the ${SIGNS[s.flags.dial]}, and the lever springs back up.`;
              s.flags.opened = true;
              return 'You pull the lever. Deep in the wall, stones slide apart, and a niche opens beneath the dial.';
            },
          },
          tablet: {
            sprite: 'px:tablet', x: 5.6, y: 4.3, w: 0.9, h: 1.1, light: true,
            show: (s) => s.flags.opened && !s.done,
            tap: (s) => { s.done = true; return 'Inside the niche is a tablet of green stone, its marks still sharp. The Priesthood sealed this room to keep it hidden. You wrap it and carry it out into the daylight.'; },
          },
        },
      },
    },
  },
};

export function allSites() {
  return Object.values(EXPEDITIONS).flatMap((e) => Object.entries(e.sites).map(([house, s]) => ({ id: e.id, title: e.title, house, ...s })));
}
export const isSite = (x, y) => allSites().some((s) => s.x === x && s.y === y);

function load(db, playerId, id) {
  const r = db.prepare('SELECT state FROM expedition_runs WHERE player_id = ? AND exp_id = ?').get(playerId, id);
  return r ? JSON.parse(r.state) : null;
}
function save(db, playerId, id, s) {
  db.prepare(`INSERT INTO expedition_runs (player_id, exp_id, state) VALUES (?, ?, ?)
              ON CONFLICT(player_id, exp_id) DO UPDATE SET state = excluded.state`).run(playerId, id, JSON.stringify(s));
}

const val = (v, s) => (typeof v === 'function' ? v(s) : v);

// What the client sees: the room as drawn now, what you carry, and the last message. Never the rules.
export function view(exp, s, message = null) {
  const sc = exp.scenes[s.scene];
  const props = Object.entries(sc.props)
    .filter(([, p]) => !p.show || p.show(s))
    .map(([id, p]) => ({ id, sprite: val(p.sprite, s), x: p.x, y: p.y, w: p.w, h: p.h, under: !!p.under, light: !!p.light, dial: p.dial ? (s.flags.dial ?? null) : undefined }));
  return {
    id: exp.id, title: exp.title, scene: s.scene, sceneName: sc.name, intro: sc.intro,
    dark: sc.dark ? sc.dark(s) : false, lit: s.items.includes('lit'),
    props, items: s.items.map((i) => ({ id: i, ...ITEMS[i] })),
    message, done: s.done, signs: SIGNS,
    fragment: s.done ? exp.fragment : null, reward: exp.reward,
  };
}

export function statusFor(db, playerId) {
  return Object.values(EXPEDITIONS).map((e) => {
    const s = load(db, playerId, e.id);
    return { id: e.id, title: e.title, blurb: e.blurb, status: !s ? 'new' : s.done ? 'done' : 'active' };
  });
}

export function open(db, playerId, id, now = Date.now()) {
  const exp = EXPEDITIONS[id] || fail('No such expedition.');
  const p = settle(db, playerId, now);
  if (!p.house) fail('Join a House first.');
  let s = load(db, playerId, id);
  if (!s) {
    // Setting out costs a move.
    const today = gameDay(now);
    const used = p.moves_day === today ? p.moves_used : 0;
    if (used >= MOVES_PER_DAY) fail('Setting out takes a move, and you have none left today. They come back at 6 AM Mountain time.');
    db.prepare('UPDATE players SET moves_day = ?, moves_used = ? WHERE id = ?').run(today, used + 1, playerId);
    s = { scene: exp.start, items: [], flags: {}, done: false };
    save(db, playerId, id, s);
    db.prepare('INSERT INTO events (player_id, at, text) VALUES (?, ?, ?)').run(playerId, now, `You set out for ${exp.title}.`);
  }
  return view(exp, s, s.done ? null : exp.scenes[s.scene].intro);
}

export function act(db, playerId, id, propId, itemId, now = Date.now()) {
  const exp = EXPEDITIONS[id] || fail('No such expedition.');
  const s = load(db, playerId, id) || fail('Set out on the expedition first.');
  if (s.done) return view(exp, s, 'You have already been through here.');
  const sc = exp.scenes[s.scene];
  const p = sc.props[propId];
  if (!p || (p.show && !p.show(s))) fail('There is nothing like that here.');
  let msg;
  const before = s.scene;
  if (itemId) {
    if (!s.items.includes(itemId)) fail('You are not carrying that.');
    const fn = p.use && p.use[itemId];
    msg = fn ? fn(s) : `Nothing happens when you use the ${ITEMS[itemId].label.toLowerCase()} there.`;
  } else {
    msg = p.tap(s);
  }
  if (s.scene !== before && !msg) msg = exp.scenes[s.scene].intro;
  if (s.done) {
    for (const [res, n] of Object.entries(exp.reward)) db.prepare(`UPDATE players SET ${res} = ${res} + ? WHERE id = ?`).run(n, playerId);
    db.prepare('INSERT OR IGNORE INTO lore (player_id, key, at) VALUES (?, ?, ?)').run(playerId, `exp:${exp.id}`, now);
    const what = Object.entries(exp.reward).map(([k, n]) => `${n} ${k === 'ore' ? 'orichalcum' : k}`).join(', ');
    db.prepare('INSERT INTO events (player_id, at, text) VALUES (?, ?, ?)').run(playerId, now, `You came back from ${exp.title} with a sealed tablet, and ${what}. It is in your Codex under Fragments.`);
  }
  save(db, playerId, id, s);
  return view(exp, s, msg);
}

export function current(db, playerId, id) {
  const exp = EXPEDITIONS[id] || fail('No such expedition.');
  const s = load(db, playerId, id) || fail('Set out on the expedition first.');
  return view(exp, s, null);
}
