// Expeditions: short point-and-click adventures. Tap things to look, take and go; pick an item, then tap
// something to use it there. The rules run here on the server, so rewards can't be faked.
// Starting an expedition costs a move. Once begun it can be finished any day, and each one can be done once.
import { HOUSES } from './world.js';
import { GameError, settle, gameDay, useMove } from './game.js';

// What the pointer names when it rests on a thing (desktop), for ids that don't read well on their own.
const PROP_LABELS = { back: 'the way back', up: 'the way up', down: 'the way down', view: 'the view', sight: 'the sighting stone',
  spring: 'the spring', ceiling: 'the ceiling', crack: 'the crack', dial: 'the dial', stand: 'the stand', note: 'the note' };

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
  rope: { label: 'Coil of rope', icon: 'rope' },
  hook: { label: 'Bronze hook', icon: 'hook' },
  grapnel: { label: 'Rope and hook', icon: 'grapnel' },
  mirror: { label: 'Bronze mirror', icon: 'mirror' },
  stick: { label: 'Digging stick', icon: 'stick' },
  jar3: { label: 'Small jar (3)', icon: 'jar3' },
  jar5: { label: 'Big jar (5)', icon: 'jar5' },
};

const SIGNS = ['Lion', 'Water-bearer', 'Bull', 'Scorpion'];
const has = (s, item) => s.items.includes(item);
const give = (s, item) => { if (!has(s, item)) s.items.push(item); };
const drop = (s, item) => { s.items = s.items.filter((i) => i !== item); };

// The five stars on the cave door, as offsets in the door; the ceiling shows the same shape with the order.
const STAR_POS = [[0.2, 0.3], [1.5, 0.1], [2.1, 1.1], [1.0, 1.6], [0.4, 2.4]];
const STAR_ORDER = [3, 0, 4, 1, 2]; // press these star numbers, in this order
function pressStar(s, i) {
  const seq = s.flags.seq || [];
  if (seq.includes(i)) return 'That star is already pressed in.';
  if (STAR_ORDER[seq.length] !== i) { s.flags.seq = []; return 'The star sinks in, then every star pops back out with a grinding sound. Wrong order.'; }
  s.flags.seq = [...seq, i];
  if (s.flags.seq.length === STAR_ORDER.length) { s.flags.doorOpen = true; return 'The last star sinks in. Something heavy shifts inside the rock, and the door rolls aside.'; }
  return 'The star sinks into the stone with a click, and stays.';
}
export const STAR_LAYOUT = { pos: STAR_POS, order: STAR_ORDER };

export const EXPEDITIONS = {
  'drowned-temple': {
    id: 'drowned-temple',
    // Why go: what bringing the prize home tells you, on top of the supplies.
    reveals: 'surge',
    aim: 'It records the day and height of every storm surge still to come.',
    why: 'The priests cut the sea\'s moods into the temple walls. Bring back their tablet and you will know the day and the height of every storm surge still to come this season, so you can raise your sea wall in time.',
    title: 'The Drowned Temple',
    blurb: 'A temple the sea took long ago. At low tide its gate stands clear of the water, and someone has been going in.',
    sites: sitesFrom([8, 21]),
    start: 'gate',
    reward: { stone: 15, timber: 10, food: 15, ore: 5 },
    prize: 'a sealed tablet',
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
  'scribes-cave': {
    id: 'scribes-cave',
    reveals: 'quake+fire',
    aim: 'It records the day and strength of every earthquake and fire rain still to come.',
    why: 'The scribe wrote down when the earth shakes and when fire falls. Bring back his book and you will know the day and strength of every earthquake and fire rain still to come this season.',
    title: 'The Scribe\'s Cave',
    blurb: 'High in a cliff above the plain there is a cave mouth no one can reach. The old songs say a scribe hid his books there, above where the waters could climb.',
    sites: sitesFrom([14, 13]),
    start: 'ledge',
    reward: { stone: 12, timber: 15, food: 15, ore: 5 },
    prize: 'the scribe\'s book',
    fragment: {
      title: 'The Scribe\'s Book',
      text: 'The Watchers taught men the paths of the lights of heaven, and the scribe wrote them down. When the lights leave their paths and the star of fire returns, the waters rise. So he hid his books high in the rock, where the waters could not reach, for whoever would climb to find them.',
    },
    scenes: {
      ledge: {
        name: 'The cliff ledge',
        intro: 'A narrow ledge halfway up a cliff. Far above, a dark cave mouth. A ladder hangs from it, pulled up and tied off out of reach.',
        bg: 'cliff',
        props: {
          ladder: {
            sprite: (s) => (s.flags.ladderDown ? 'px:ladder_down' : 'px:ladder_up'),
            x: 5, y: (s) => (s.flags.ladderDown ? 0.6 : 0.2), w: 1, h: (s) => (s.flags.ladderDown ? 5.2 : 2.2),
            tap: (s) => {
              if (s.flags.ladderDown) { s.scene = 'mouth'; return null; }
              return 'The ladder hangs from the cave mouth, high above your head. Someone pulled it up after them and tied it off.';
            },
            use: {
              rope: () => 'You throw the coil up. It slaps the rock and falls back. Nothing for it to catch on.',
              hook: () => 'The hook alone clatters off the cliff. You would need a line on it.',
              grapnel: (s) => { s.flags.ladderDown = true; drop(s, 'grapnel'); return 'You swing the hook up. It catches a rung on the third throw. You pull, the old knot gives, and the ladder comes rattling down the rock.'; },
            },
          },
          rope: {
            sprite: 'px:rope', x: 1.6, y: 5.3, w: 1, h: 0.7,
            show: (s) => !s.flags.ropeTaken,
            tap: (s) => { s.flags.ropeTaken = true; give(s, 'rope'); return 'A coil of rope, left by whoever came up here before you. Still strong.'; },
          },
          jar: {
            sprite: 'px:shards', x: 8.6, y: 5.4, w: 1.2, h: 0.6,
            tap: (s) => {
              if (s.flags.hookTaken) return 'The shards of a broken water jar.';
              s.flags.hookTaken = true; give(s, 'hook');
              return 'A broken water jar. Among the shards is a bronze hook, the kind used to hang a lamp.';
            },
          },
          view: {
            sprite: 'px:plain', x: 9.8, y: 2.2, w: 2.2, h: 2.6,
            tap: () => 'Below, the plain runs to the sea. From this high, you can see how far the water would have to climb.',
          },
        },
        combine: {
          'hook+rope': (s) => { drop(s, 'hook'); drop(s, 'rope'); give(s, 'grapnel'); return 'You knot the rope to the bronze hook. Something to throw.'; },
        },
      },
      mouth: {
        name: 'The painted cave',
        intro: 'A dry cave. A beam of sun falls through the mouth onto a bare stone stand. Past it, a stone door carved with five stars. The ceiling is lost in shadow.',
        dark: (s) => !s.flags.mirrorSet,
        props: {
          down: {
            sprite: 'px:mouth', x: 0, y: 1.6, w: 1.5, h: 4.4,
            tap: (s) => { s.scene = 'ledge'; return null; },
          },
          beam: {
            sprite: 'px:beam', x: 1.4, y: 0, w: 2.2, h: 5.2, back: true, light: true,
            tap: () => 'A shaft of sunlight from the cave mouth. Dust turns slowly in it.',
          },
          stand: {
            sprite: (s) => (s.flags.mirrorSet ? 'px:stand_mirror' : 'px:stand'), x: 3.1, y: 4.2, w: 0.9, h: 1.6, light: true,
            tap: (s) => {
              if (s.flags.mirrorSet) { s.flags.mirrorSet = false; give(s, 'mirror'); return 'You lift the mirror off its stand. The ceiling sinks back into shadow.'; }
              return 'A bare stone stand in the sunbeam, with a slot cut in the top. Something tall and flat would fit.';
            },
            use: { mirror: (s) => { s.flags.mirrorSet = true; drop(s, 'mirror'); return 'You set the mirror in the slot and tilt it. The sunbeam leaps up onto the ceiling.'; } },
          },
          mirror: {
            sprite: 'px:mirror_floor', x: 6.2, y: 5.5, w: 0.9, h: 0.5,
            show: (s) => !s.flags.mirrorTaken,
            tap: (s) => { s.flags.mirrorTaken = true; give(s, 'mirror'); return 'Half buried in the dust: a round mirror of polished bronze.'; },
          },
          ceiling: {
            sprite: (s) => (s.flags.mirrorSet ? 'px:sky_lit' : 'px:sky_dark'), x: 4.2, y: 0.2, w: 4.4, h: 1.8, light: true,
            tap: (s) => (s.flags.mirrorSet
              ? 'In the reflected light the ceiling shows five stars in the same shape as on the door. Beside each one is a row of dots: one, two, three, four, five.'
              : 'Something is painted up there, but it is too dim to make out.'),
          },
          ...Object.fromEntries(STAR_POS.map(([x, y], i) => [`star${i}`, {
            sprite: (s) => ((s.flags.seq || []).includes(i) ? 'px:star_on' : 'px:star'), x: 8.2 + x, y: 2.4 + y, w: 0.55, h: 0.55,
            show: (s) => !s.flags.doorOpen,
            tap: (s) => pressStar(s, i),
          }])),
          door: {
            sprite: (s) => (s.flags.doorOpen ? 'px:arch' : 'px:stone_door'), x: 8, y: 2.2, w: 3, h: 3.8, back: true,
            tap: (s) => {
              if (s.flags.doorOpen) { s.scene = 'library'; return null; }
              return 'A slab of stone with five stars carved into it. Each star can be pressed in.';
            },
          },
          note: {
            sprite: 'px:scroll', x: 4.6, y: 5.4, w: 0.8, h: 0.55,
            tap: () => 'A priest\'s tally, scratched on reed paper: "Jars broken: 31. One left. The door will not open for us."',
          },
        },
      },
      library: {
        name: 'The scribe\'s room',
        intro: 'A small room of niches cut in the rock. Broken clay jars cover the floor. A thin crack of sunlight comes down from somewhere above.',
        props: {
          back: {
            sprite: 'px:arch', x: 0.2, y: 3, w: 1.4, h: 3,
            tap: (s) => { s.scene = 'mouth'; return null; },
          },
          crack: {
            sprite: 'px:crack', x: 6.3, y: 0, w: 0.8, h: 2.6, light: true,
            tap: () => 'A crack in the rock, high up. A thin line of sunlight comes through it and lands on the far niche.',
          },
          niches: {
            sprite: 'px:niches', x: 2, y: 1.2, w: 3.4, h: 3.4,
            tap: () => 'Niche after niche, all empty. The jars that stood in them lie smashed on the floor. Someone was thorough.',
          },
          shards: {
            sprite: 'px:shards', x: 3, y: 5.4, w: 2.2, h: 0.6,
            tap: () => 'Broken jars. Whatever was written inside them was burned. Ash and black edges.',
          },
          jar: {
            sprite: (s) => (s.flags.sealSoft ? 'px:jar_open' : 'px:jar_sealed'), x: 8.4, y: 3.3, w: 0.9, h: 1.3, light: true,
            show: (s) => !s.done,
            tap: (s) => {
              if (!s.flags.sealSoft) return 'One jar survived, in the highest niche. Its mouth is sealed with black pitch, hard as stone.';
              s.done = true;
              return 'The pitch peels away. Inside, rolled tight and dry, are leaves of writing. The scribe\'s book. You wrap it in your cloak and climb down.';
            },
            use: {
              mirror: (s) => { s.flags.sealSoft = true; return 'You catch the line of sunlight from the crack and hold it on the seal. Slowly the pitch softens and starts to run.'; },
            },
          },
          niche: {
            sprite: 'px:niche', x: 8.1, y: 3.1, w: 1.5, h: 1.7, back: true,
            tap: () => 'The highest niche. The light from the crack lands just below it.',
          },
        },
      },
    },
  },
  'watchers-hill': {
    id: 'watchers-hill',
    reveals: 'houses',
    aim: 'It shows which Houses every disaster this season will strike.',
    why: 'The watchers kept a stone map of where the Dragon\'s blows land. Find it and you will know which Houses every disaster this season will strike, without an observatory.',
    title: 'The Watchers\' Hill',
    blurb: 'A ring of standing stones on a bare hilltop. Shepherds will not sleep there. They say the stones watch the sky, and that something is buried under one of them.',
    sites: sitesFrom([22, 15]),
    start: 'circle',
    prize: 'the star stone',
    reward: { stone: 20, timber: 10, food: 10, ore: 6 },
    fragment: {
      title: 'The Star Stone',
      text: 'The watchers kept a stone map of the sky under their hill. On it, the red star is cut over the third stone of the ring, with a mark beside it for every turn of the heavens since it last came: many, many marks, and room for only one more.',
    },
    // Pouring between the jars, with one jar picked and the other tapped in the bag.
    bagUse: (s, from, to) => {
      const cap = { jar3: 3, jar5: 5 };
      if (!cap[from] || !cap[to]) return null;
      const f = s.flags[from] || 0, t = s.flags[to] || 0;
      if (!f) return `The ${ITEMS[from].label.toLowerCase().replace(/ \(.*/, '')} is empty.`;
      const moved = Math.min(f, cap[to] - t);
      if (!moved) return `The ${ITEMS[to].label.toLowerCase().replace(/ \(.*/, '')} is already full.`;
      s.flags[from] = f - moved; s.flags[to] = t + moved;
      return `You pour ${moved} ${moved === 1 ? 'measure' : 'measures'} across. Small jar: ${s.flags.jar3 || 0} of 3. Big jar: ${s.flags.jar5 || 0} of 5.`;
    },
    scenes: {
      circle: {
        name: 'The ring of stones',
        intro: 'A ring of tall stones on a windswept hilltop. One stone in front has a round hole bored right through it. A cold campfire, and a heap of stones that someone piled up on purpose.',
        bg: 'hill',
        env: (s) => ({ night: !!s.flags.night }),
        props: {
          fire: {
            sprite: (s) => (s.flags.night ? 'px:campfire_lit' : 'px:campfire'), x: 1.4, y: 5, w: 1.1, h: 1, light: true,
            tap: (s) => {
              s.flags.night = !s.flags.night;
              return s.flags.night
                ? 'You light the fire and wait. The sun goes down, and the stars come out over the ring.'
                : 'You sleep by the fire. When you wake the sun is up and the stars are gone.';
            },
          },
          sight: {
            sprite: 'px:holed_stone', x: 3.4, y: 3.4, w: 1.1, h: 2.6,
            tap: (s) => (s.flags.night
              ? 'You put your eye to the hole. Framed in it, low in the sky, is the red star, standing right over the third stone of the ring.'
              : 'You put your eye to the hole. Only empty daytime sky. Whatever it was made to show, it shows at night.'),
          },
          ...Object.fromEntries([1, 2, 3, 4].map((n) => [`stone${n}`, {
            sprite: 'px:standing', x: 4.6 + n * 1.35, y: 1.8, w: 0.8, h: 3.6,
            tap: (s) => {
              if (n === 3 && s.flags.dug) { s.scene = 'well'; return null; }
              return `The ${['first', 'second', 'third', 'fourth'][n - 1]} stone of the ring, taller than three people, worn smooth by the wind.`;
            },
            use: {
              stick: (s) => {
                if (n !== 3) return 'You dig at the foot of the stone. Only earth and roots.';
                s.flags.dug = true;
                return 'You dig at the foot of the third stone. Under a hand of earth: a slab, and under the slab, steps going down.';
              },
            },
          }])),
          steps: {
            sprite: 'px:hole', x: 7.25, y: 5.4, w: 1.1, h: 0.6,
            show: (s) => !!s.flags.dug,
            tap: (s) => { s.scene = 'well'; return null; },
          },
          cairn: {
            sprite: 'px:cairn', x: 10.6, y: 4.7, w: 1.2, h: 1.3,
            tap: (s) => {
              if (s.flags.stickTaken) return 'A heap of stones. Nothing else in it.';
              s.flags.stickTaken = true; give(s, 'stick');
              return 'Wedged between the stones of the heap: a hardwood digging stick, its point blackened in a fire.';
            },
          },
        },
      },
      well: {
        name: 'The well room',
        intro: 'A low room under the hill. A spring trickles out of the wall. In the middle, a stone basin, and beyond it a door with no handle. Two clay jars stand by the spring.',
        props: {
          up: {
            sprite: 'px:arch', x: 0.2, y: 3, w: 1.3, h: 3,
            tap: (s) => { s.scene = 'circle'; return null; },
          },
          jars: {
            sprite: 'px:jars', x: 2, y: 4.9, w: 1.3, h: 1.1,
            show: (s) => !s.flags.jarsTaken,
            tap: (s) => { s.flags.jarsTaken = true; give(s, 'jar3'); give(s, 'jar5'); s.flags.jar3 = 0; s.flags.jar5 = 0; return 'Two clay jars. The small one is marked with three lines, the big one with five. You take both.'; },
          },
          spring: {
            sprite: 'px:spring', x: 3.4, y: 1.6, w: 1, h: 3.4, light: true,
            tap: () => 'Clear water runs out of a crack in the wall and away through a grate in the floor.',
            use: {
              jar3: (s) => { s.flags.jar3 = 3; return 'You fill the small jar. 3 of 3.'; },
              jar5: (s) => { s.flags.jar5 = 5; return 'You fill the big jar. 5 of 5.'; },
            },
          },
          drain: {
            sprite: 'px:grate', x: 4.6, y: 5.6, w: 1.2, h: 0.4,
            tap: () => 'A grate in the floor. The spring drains away through it.',
            use: {
              jar3: (s) => { s.flags.jar3 = 0; return 'You empty the small jar down the drain.'; },
              jar5: (s) => { s.flags.jar5 = 0; return 'You empty the big jar down the drain.'; },
            },
          },
          carving: {
            sprite: 'px:tablet_wall', x: 6.2, y: 1, w: 1.6, h: 1.4,
            tap: () => 'Carved over the basin: four short lines, then a door. Under it, smaller: "Not three. Not five. Four, and the door will know."',
          },
          basin: {
            sprite: (s) => (s.flags.wellOpen ? 'px:basin_full' : s.flags.basin ? 'px:basin_some' : 'px:basin'), x: 6.2, y: 4.3, w: 1.7, h: 1.7,
            tap: (s) => (s.flags.wellOpen ? 'The basin holds exactly four measures.' : `A stone basin with a line cut inside it. It holds ${s.flags.basin || 0} ${s.flags.basin === 1 ? 'measure' : 'measures'} of water.`),
            use: Object.fromEntries(['jar3', 'jar5'].map((j) => [j, (s) => {
              if (s.flags.wellOpen) return 'The basin is full to the line already.';
              const n = s.flags[j] || 0;
              if (!n) return 'The jar is empty.';
              s.flags[j] = 0;
              const b = (s.flags.basin || 0) + n;
              if (b > 4) { s.flags.basin = 0; return `You pour in ${n}. The water rises past the line and the whole basin drains away with a gurgle. Too much.`; }
              s.flags.basin = b;
              if (b === 4) { s.flags.wellOpen = true; return 'You pour, and the water settles exactly on the line. Somewhere a weight shifts, and the door beyond the basin grinds open.'; }
              return `You pour in ${n}. The basin holds ${b} ${b === 1 ? 'measure' : 'measures'} now, still below the line.`;
            }])),
          },
          door: {
            sprite: (s) => (s.flags.wellOpen ? 'px:arch' : 'px:stone_door'), x: 9.2, y: 2.2, w: 2.2, h: 3.8, back: true,
            tap: (s) => {
              if (s.flags.wellOpen) { s.scene = 'vault'; return null; }
              return 'A stone door with no handle and no keyhole. A channel runs to it from the basin.';
            },
          },
        },
      },
      vault: {
        name: 'The star vault',
        intro: 'A small round room. On a low plinth in the middle lies a flat stone, carved all over.',
        props: {
          back: {
            sprite: 'px:arch', x: 0.2, y: 3, w: 1.3, h: 3,
            tap: (s) => { s.scene = 'well'; return null; },
          },
          bones: {
            sprite: 'px:shards', x: 3, y: 5.5, w: 1.6, h: 0.5,
            tap: () => 'Old bones and a broken staff. A watcher who stayed with the stone to the end.',
          },
          star: {
            sprite: 'px:star_stone', x: 5.4, y: 3.8, w: 1.8, h: 1.4, light: true,
            show: (s) => !s.done,
            tap: (s) => { s.done = true; return 'A map of the sky cut in stone. The ring of the hill is carved around its edge, and over the third stone, the red star. Beside it, row after row of small marks. You lift it, carefully, and carry it out into the light.'; },
          },
          plinth: {
            sprite: 'px:plinth', x: 5.2, y: 5.1, w: 2.2, h: 0.9, back: true,
            tap: () => 'A low stone plinth.',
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
    .map(([id, p]) => ({ id, label: p.label || PROP_LABELS[id] || `the ${id.replace(/[_-]/g, ' ')}`, sprite: val(p.sprite, s), x: val(p.x, s), y: val(p.y, s), w: val(p.w, s), h: val(p.h, s), under: !!p.under, back: !!p.back, light: !!p.light, dial: p.dial ? (s.flags.dial ?? null) : undefined }));
  return {
    id: exp.id, title: exp.title, scene: s.scene, sceneName: sc.name, intro: sc.intro, bg: sc.bg || 'wall',
    sceneNo: Object.keys(exp.scenes).indexOf(s.scene) + 1, sceneCount: Object.keys(exp.scenes).length,
    stars: s.scene === 'mouth' && s.flags.mirrorSet ? STAR_LAYOUT : null,
    dark: sc.dark ? sc.dark(s) : false, lit: s.items.includes('lit'),
    env: sc.env ? sc.env(s) : {},
    props, items: s.items.map((i) => ({ id: i, ...ITEMS[i], ...(i === 'jar3' || i === 'jar5' ? { label: `${ITEMS[i].label.replace(/ \(.*/, '')}: ${s.flags[i] || 0} of ${i === 'jar3' ? 3 : 5}`, level: (s.flags[i] || 0) / (i === 'jar3' ? 3 : 5) } : {}) })),
    message, done: s.done, signs: SIGNS,
    fragment: s.done ? exp.fragment : null, reward: exp.reward, aim: exp.aim, prize: exp.prize,
    learned: s.done ? LEARNED[exp.reveals] : null,
  };
}

// What the season's forecast gains when an expedition is done (see the Codex, under The Dragon).
const LEARNED = {
  surge: 'Your forecast now shows the day and height of every storm surge still to come this season.',
  'quake+fire': 'Your forecast now shows the day and strength of every earthquake and fire rain still to come this season.',
  houses: 'Your forecast now shows which Houses every disaster this season will strike.',
};
// The season ahead as one player can see it: each disaster's day, and as much about it as their finds tell.
// The next one's kind is public (the bar at the top shows it); the rest stay hidden until an expedition reads them.
export function forecast(db, playerId, ahead, seesHouses, readings = 0, sight = false, stargazer = false, charted = false) {
  const done = new Set(db.prepare(`SELECT key FROM lore WHERE player_id = ? AND key LIKE 'exp:%'`).all(playerId).map((r) => r.key.slice(4)));
  const knows = (kind) => (kind === 'surge' ? done.has('drowned-temple') : done.has('scribes-cave'));
  const houses = seesHouses || done.has('watchers-hill');
  return ahead.map((d, i) => {
    const kind = charted || i === 0 || (i === 1 && readings >= 1) || (i === 2 && readings >= 6) || knows(d.kind);
    // A cataclysm is no secret: everyone knows it is coming and that it falls on every House. Only its kind is hidden.
    return { inDays: d.inDays, cataclysm: !!d.cataclysm, kind: kind ? d.kind : null, label: kind ? d.label : d.cataclysm ? 'Cataclysm' : null,
      words: kind ? d.words : null, houses: houses || (i === 0 && sight) || (i === 1 && stargazer) || d.cataclysm ? d.houses : null };
  });
}

export function statusFor(db, playerId) {
  return Object.values(EXPEDITIONS).map((e) => {
    const s = load(db, playerId, e.id);
    return { id: e.id, title: e.title, blurb: e.blurb, why: e.why, reveals: e.reveals, prize: e.prize, reward: e.reward, status: !s ? 'new' : s.done ? 'done' : 'active' };
  });
}

export function open(db, playerId, id, now = Date.now()) {
  const exp = EXPEDITIONS[id] || fail('No such expedition.');
  const p = settle(db, playerId, now);
  if (!p.house) fail('Join a House first.');
  let s = load(db, playerId, id);
  if (!s) {
    // Setting out costs a move.
    useMove(db, p, now, 'Setting out takes a move, and you have none left today. New ones come at 6 AM Mountain time.');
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
  let msg;
  const before = s.scene;
  if (String(propId).startsWith('bag:')) {
    // Using one thing you carry on another.
    const other = propId.slice(4);
    if (!itemId || !s.items.includes(itemId) || !s.items.includes(other)) fail('You are not carrying that.');
    const key = [itemId, other].sort().join('+');
    const fn = Object.values(exp.scenes).map((x) => x.combine && x.combine[key]).find(Boolean);
    const custom = !fn && exp.bagUse ? exp.bagUse(s, itemId, other) : null;
    msg = fn ? fn(s) : custom || `The ${ITEMS[itemId].label.toLowerCase()} and the ${ITEMS[other].label.toLowerCase()} don't go together.`;
    save(db, playerId, id, s);
    return view(exp, s, msg);
  }
  const p = sc.props[propId];
  if (!p || (p.show && !p.show(s))) fail('There is nothing like that here.');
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
    db.prepare('INSERT INTO events (player_id, at, text) VALUES (?, ?, ?)').run(playerId, now, `You came back from ${exp.title} with ${exp.prize}, and ${what}. ${LEARNED[exp.reveals]} It is in your Codex under The Dragon.`);
  }
  save(db, playerId, id, s);
  return view(exp, s, msg);
}

// The Keeper's hints, one per step: the first step not yet done gives its hint. Gentle nudges, not answers.
const HINTS = {
  'drowned-temple': [
    [(s) => !s.flags.torchTaken && !has(s, 'lit'), 'The gate room is dark. Look along the walls for something that could give light.'],
    [(s) => !has(s, 'lit') && !s.flags.keyTaken, 'A torch with no flame gives no light. Something in this room is still warm: use the torch on it.'],
    [(s) => !s.flags.keyTaken, 'Now that you have light, look into the alcove.'],
    [(s) => !s.flags.jarTaken, 'The headless priest holds something in his hand. You will want it later.'],
    [(s) => !s.flags.doorOpen, 'The door has a lock shaped like a star. Pick the star key in your bag, then tap the door.'],
    [(s) => !s.flags.drained, 'The hall is flooded. The great wheel works the sluices, but it is rusted solid. Something from the priest\'s hand would loosen it.'],
    [(s) => !s.flags.discTaken, 'With the water gone, look at the bottom of the hall.'],
    [(s) => !s.flags.discIn, 'Take the stairs down. The chamber has a round socket waiting for a round thing.'],
    [(s) => !s.flags.opened, 'The lever only works when the dial rests on the right sign. The carving shows which. Turn the dial to match, then pull the lever.'],
    [() => true, 'Something has opened in the chamber. Go and take it.'],
  ],
  'scribes-cave': [
    [(s) => !s.flags.ropeTaken && !s.flags.ladderDown, 'Someone left something useful on the ledge.'],
    [(s) => !s.flags.hookTaken && !s.flags.ladderDown, 'Broken things can hide useful ones. Look closely at the shards.'],
    [(s) => !s.flags.ladderDown && !has(s, 'grapnel'), 'Put the hook and the rope together: in your bag, tap one, then the other.'],
    [(s) => !s.flags.ladderDown, 'The ladder is tied up out of reach. Pick your rope and hook, then tap the ladder.'],
    [(s) => !s.flags.mirrorTaken, 'In the cave mouth, the dust hides something that shines.'],
    [(s) => !s.flags.doorOpen && !s.flags.mirrorSet, 'There is a stand in the sunbeam with a slot in the top. A mirror would throw the light somewhere.'],
    [(s) => !s.flags.doorOpen, 'The light on the ceiling shows the stars. Press the stars on the slab in the order the ceiling shows them.'],
    [(s) => !s.flags.sealSoft && !has(s, 'mirror'), 'The last jar is sealed with pitch, hard as stone. Heat softens pitch. Take your mirror back off its stand.'],
    [(s) => !s.flags.sealSoft, 'Sunlight comes through a crack in the library. Use the mirror on the sealed jar to bring the light to it.'],
    [() => true, 'The pitch is soft. Open the jar.'],
  ],
  'watchers-hill': [
    [(s) => !s.flags.stickTaken && !s.flags.dug, 'The cairn on the hill has something wedged between its stones.'],
    [(s) => !s.flags.dug && !s.flags.night, 'Some things only show at night. Tap the fire to let the dark come, then look at the ring again.'],
    [(s) => !s.flags.dug, 'At night the red star stands over one stone of the ring. Dig at the foot of that stone with your stick.'],
    [(s) => !s.flags.jarsTaken, 'Down the steps, the well room has two jars. Take them.'],
    [(s) => !s.flags.wellOpen, 'The basin wants exactly 4. You have a 3 and a 5. Fill one, pour it into the other, empty, pour again. Count as you go.'],
    [() => true, 'The door beyond the basin is open. Go through and look at what lies there.'],
  ],
};

export function hint(db, playerId, id) {
  const s = load(db, playerId, id) || fail('Set out on the expedition first.');
  if (s.done) return { hint: 'You have finished this expedition.' };
  const steps = HINTS[id] || [];
  const i = steps.findIndex(([need]) => need(s));
  return { hint: i >= 0 ? steps[i][1] : 'Look closely at everything in the room, and try your things on what you find.', step: i };
}

export function current(db, playerId, id) {
  const exp = EXPEDITIONS[id] || fail('No such expedition.');
  const s = load(db, playerId, id) || fail('Set out on the expedition first.');
  return view(exp, s, null);
}
