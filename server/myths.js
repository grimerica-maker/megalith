// The daily myth: one puzzle a day, the same for everyone, new at 6 AM Mountain.
// Two kinds: glyph tablets (read the marks with the Keeper's list) and riddles (read a passage, answer a question).
// Every answer can be worked out from what is on screen. Solving one adds its fragment to your Codex.
import { GameError } from './game.js';

// Marks of the old script, shared by every tablet so players learn them over time.
export const GLYPHS = {
  '✶': 'the star', '↺': 'return', '≈': 'the waters', '▲': 'the mountain', '◠': 'the sky',
  '◉': 'the seed', '⌂': 'the house', '✕': 'fire', '☾': 'the moon', '⊕': 'the earth',
  '⇅': 'turns over', '∴': 'many years', '☼': 'the sun', '⋔': 'the people', '⊓': 'the gate',
};
const word = (g) => GLYPHS[g];

// Fragments are written "Title: text"; the title is shown separately, so keep only the text.
const clean = (f) => f.replace(/^[^:"]{3,40}: /, '').replace(/^[a-z]/, (c) => c.toUpperCase());

function tablet(id, title, glyphs, decoys, fragment) {
  const shown = [...new Set([...glyphs, ...decoys])].sort();
  return {
    id, kind: 'glyphs', title, glyphs,
    lexicon: shown.map((g) => ({ glyph: g, word: word(g) })),
    answer: glyphs.map(word), fragment: clean(fragment),
  };
}

function riddle(id, title, source, passage, question, options, answer, fragment) {
  return { id, kind: 'riddle', title, source, passage, question, options, answer, fragment: clean(fragment) };
}

export const MYTHS = [
  riddle('egypt-priest', 'The priest of Sais', 'From the story an old priest told a Greek visitor',
    'You count one flood and think it the only one. But there have been many ruins of men, and there will be more. The greatest come by fire and by water. A bright thing that moves through the heavens turns from its path, and what is on the earth burns. Then the waters come for those who live low. Those who live in the high hills are spared, but they cannot write, so each time the world forgets.',
    'According to the priest, who survives, and why does the world forget?',
    ['Sailors survive, because they are at sea', 'Hill people survive, but they cannot write it down', 'Priests survive, because they keep the temples', 'Nobody survives'],
    1, 'The priest of Sais: the great ruins come again and again, by fire and by water. Only the hill people live, and they forget.'),

  tablet('dragon-returns', 'The comet tablet', ['✶', '✕', '↺', '∴'], ['☾', '◠', '≈'],
    'The comet tablet: "The star of fire returns after many years."'),

  riddle('enoch', 'The scribe who walked with heaven', 'From the book of a man taken up before the flood',
    'He was shown the paths of the lights of heaven and wrote down their courses, the gates they rise from and the gates they set in. He was told that in the last days the moon would change its order and the stars would wander from their paths, and that the waters would be loosed. He wrote it all in books and gave them to his son, to keep for those who would come after.',
    'What did the scribe do with what he was shown?',
    ['He built a ship', 'He hid it in a cave', 'He wrote it in books for those to come', 'He told the king, who ignored him'],
    2, 'The scribe\'s books: he watched the gates of heaven, saw the stars leave their paths, and wrote it down for us.'),

  tablet('high-ground', 'The mountain tablet', ['≈', '↺', '⋔', '▲'], ['⌂', '◉', '⊕'],
    'The mountain tablet: "The waters return; the people go to the mountain."'),

  riddle('ark-measures', 'The measured ship', 'From the story of the man told to build a ship',
    'He was told: make it of wood that does not rot, and seal it inside and out with pitch. Make it three hundred cubits long, fifty wide and thirty high. Make three decks, and a door in its side, and a window under the roof. Bring seed of every kind, so that life may be kept alive on the face of the earth.',
    'The ship is three hundred cubits long. How many times longer is it than it is high?',
    ['Six times', 'Ten times', 'Fifteen times', 'Thirty times'],
    1, 'The measured ship: three hundred long, fifty wide, thirty high. Ten to one. Keep the seed of every kind.'),

  tablet('seed', 'The seed tablet', ['◉', '⌂', '▲', '≈'], ['☼', '⊓', '✕'],
    'The seed tablet: "The seed in the house on the mountain, above the waters."'),

  riddle('fish', 'The little fish', 'From a story told far to the east',
    'A wise man washing his hands found a tiny fish in the water. "Keep me alive," it said, "and I will save you." He kept it in a jar, then a pond, then a lake, then the sea, for it kept growing. One day it said: "In such a year the flood will come. Build a ship and tie it to my horn." When the waters rose, the great fish pulled the ship north, over the mountains, to the highest peak.',
    'Where did the ship come to rest?',
    ['On the open sea', 'In the lake where the fish grew', 'On the highest northern mountain', 'Back at the wise man\'s home'],
    2, 'The little fish: it grew in every jar it was put in, then warned of the year of the flood and pulled the ship to the highest peak.'),

  tablet('earth-turns', 'The turning tablet', ['✶', '✕', '⊕', '⇅'], ['☼', '☾', '≈'],
    'The turning tablet: "The star of fire; the earth turns over."'),

  riddle('sun-rose-west', 'The sun from the wrong side', 'From a traveller\'s record of what Egyptian priests told him',
    'The priests counted their kings, generation after generation, back eleven thousand years and more. In all that time, they said, the sun had four times risen from where it now sets, twice rising where it now goes down and twice setting where it now comes up. Yet the river and the fields did not change.',
    'What does the priests\' story say happened to the sky?',
    ['The sun went out', 'East and west changed places more than once', 'The moon was lost', 'Nothing ever changed'],
    1, 'The sun from the wrong side: in their long count, east and west traded places. The sky did not move. The ground did.'),

  tablet('gate', 'The gate tablet', ['⋔', '⊓', '☾', '↺'], ['⌂', '◠', '∴'],
    'The gate tablet: "The people at the gate when the moon returns."'),

  riddle('ice-pillar', 'The carved pillar', 'A carving on a stone pillar on a hilltop',
    'On the pillar a vulture holds a round thing over its wing. Beside it, a scorpion and other beasts stand in a row. Below them all, a man without a head. The builders buried the whole hilltop on purpose when they left it, as if to keep it for someone.',
    'If the beasts on the pillar are star-groups, what might the round thing above the vulture\'s wing be?',
    ['A sun or a falling star in a certain part of the sky', 'A nest of eggs', 'A shield', 'A coin'],
    0, 'The carved pillar: beasts for star-groups, a round light above them, a headless man below, and the hill buried to keep the message.'),

  tablet('build-high', 'The builders\' tablet', ['⋔', '⌂', '▲', '☼'], ['≈', '◉', '⊓'],
    'The builders\' tablet: "The people build the house on the mountain of the sun."'),

  riddle('the-boat-of-reeds', 'The reed house', 'From the oldest flood story yet found, on clay',
    'A god whispered through the wall of a reed house: "Reed house, reed house! Wall, wall! Tear down your house and build a boat. Give up riches, save life. Bring the seed of all living things into the boat." The man did as he was told. When the storm came it lasted six days and seven nights, and on the seventh day the sea grew calm.',
    'Who did the god speak to, so as not to break his oath of silence?',
    ['The king', 'The wall of the reed house', 'The sea', 'The man\'s son'],
    1, 'The reed house: the god spoke to the wall, not the man, to keep his oath. Give up riches, save life, keep the seed.'),

  tablet('last-tablet', 'The warning tablet', ['◠', '✕', '≈', '↺', '⋔', '▲'], ['☾', '⊕', '◉'],
    'The warning tablet: "The sky burns, the waters return, the people go to the mountain."'),
  // ---------- more myths: days 15 to 34 ----------
  riddle('two-pillars', 'The two pillars', 'From an old historian, about the children of the first men',
    'They were the first to study the order of the heavens. They had been told the world would be destroyed twice: once by the force of fire, and once by a great deal of water. So they made two pillars, one of brick and one of stone, and carved all they had learned on both.',
    'Why make one pillar of brick and one of stone?',
    ['To show how rich they were', 'So that one would survive, whichever came: fire or water', 'Because they ran out of stone', 'One for each of their two kings'],
    1, 'The two pillars: brick lasts through fire, stone lasts through water. Write it down twice, in both.'),

  tablet('sun-turns', 'The turning sun tablet', ['☼', '⇅', '⊕', '≈'], ['☾', '✶', '▲'],
    'The turning sun tablet: "The sun; it turns over; the earth; the waters."'),

  riddle('buried-writings', 'The buried writings', 'From a Babylonian priest\'s account of the ten kings before the flood',
    'Before the flood, a god came to the king in a dream and told him to take every writing, the beginnings and the middles and the ends, and bury them in the City of the Sun. Then he was to build a ship. When the waters went down, the few who lived went back to that city and dug the writings up again.',
    'What did the survivors go back for, once the waters had gone?',
    ['Their cattle', 'The writings buried in the City of the Sun', 'The king\'s gold', 'The ship\'s timbers'],
    1, 'The buried writings: before the flood, bury what you know in the City of the Sun. Afterwards, dig it up.'),

  riddle('broken-pillar', 'The broken pillar', 'An old story from far in the east',
    'A giant in a rage threw himself against the mountain that held up the sky. The mountain broke. The sky tilted toward the northwest, and the sun, moon and stars slid that way and have moved that way ever since. The earth sank at the southeast, and all the great rivers have run to the southeast ever since.',
    'According to the story, what moved when the pillar broke?',
    ['Only the rivers', 'The sky and the earth both tipped', 'Only the giant', 'Nothing at all'],
    1, 'The broken pillar: the sky tipped one way and the land tipped the other. The stars slid; the rivers changed course.'),

  tablet('seed-years', 'The seed-store tablet', ['◉', '⌂', '∴', '↺'], ['≈', '✕', '⊓'],
    'The seed-store tablet: "The seed in the house for many years; it returns."'),

  riddle('mending-sky', 'Mending the sky', 'From the same eastern tradition',
    'After the pillar broke, fire burned without stopping and water flooded without end. A goddess melted stones of five colours and patched the hole in the sky. Then she cut the four legs from a great sea turtle and set them at the four corners of the earth, to hold the sky up again.',
    'What did she use to hold up the four corners?',
    ['The stones of five colours', 'The legs of a great sea turtle', 'Four mountains', 'Her own arms'],
    1, 'Mending the sky: a hole had to be patched and the corners propped. Something had knocked the heavens loose.'),

  riddle('five-suns', 'The five suns', 'From a people of the southern highlands',
    'They counted the ages of the world as suns. The first sun ended when jaguars devoured the people. The second ended in a great wind. The third ended in a rain of fire. The fourth ended in a flood, and the people became fish. We live under the fifth sun, and it too will end.',
    'How many times has the world ended before the age we live in?',
    ['Once', 'Twice', 'Four times', 'Never'],
    2, 'The five suns: four worlds already ended, by beasts, wind, fire rain and flood. The fifth will end too.'),

  tablet('gate-fire', 'The sky-gate tablet', ['⊓', '◠', '✶', '✕'], ['⋔', '◉', '▲'],
    'The sky-gate tablet: "The gate of the sky; the star; fire."'),

  riddle('wooden-people', 'The wooden people', 'From a book of the makers, written far to the south',
    'The makers first carved people out of wood. They talked and multiplied, but they had no hearts and no memory, and they forgot who had made them. So a flood was sent: a black rain fell by day and by night, and even their own pots and grinding stones rose up against them.',
    'Why were the wooden people destroyed?',
    ['They were too strong', 'They forgot who made them', 'Their wood rotted', 'They went to war'],
    1, 'The wooden people: a people with no memory was washed away. Forgetting is how a world ends unready.'),

  riddle('changed-star', 'The star that changed', 'From a Roman writer quoting older records',
    'In the time of King Ogyges, the bright star that shines at evening changed its colour, its size, its shape and its course. Nothing like it had been seen before, and nothing like it since. And in that same king\'s time, the great flood came.',
    'What did people see in the sky in Ogyges\' time?',
    ['A star changed its colour, size, shape and path', 'The moon disappeared', 'The sun stood still for a day', 'Nothing unusual'],
    0, 'The star that changed: a light in the sky changed its course, and in the same reign the flood came.'),

  tablet('people-forget', 'The forgetting tablet', ['⋔', '∴', '↺', '≈'], ['⌂', '☼', '⊓'],
    'The forgetting tablet: "The people; many years; it returns; the waters."'),

  riddle('long-winter', 'The long winter', 'From the songs of the far north',
    'Before the end come three winters with no summer between them. Snow drives from every side and the sun gives no warmth. Then the wolf swallows the sun, the stars fall out of the sky, the mountains shake, and the sea rushes up over the land.',
    'How many winters come with no summer between?',
    ['One', 'Two', 'Three', 'Seven'],
    2, 'The long winter: three winters with no summer, then the stars fall and the sea comes over the land.'),

  riddle('races-of-men', 'The races of men', 'From an old Greek poet',
    'The gods made a race of gold, who lived like gods and passed away as if falling asleep. Then a race of silver, lesser, who would not honour the gods and were put away. Then a race of bronze, fierce and strong, who destroyed each other. Then a race of heroes. Last came the race of iron, who work and suffer by day and night. That is the race the poet lived among.',
    'Which race did the poet say he lived among?',
    ['Gold', 'Silver', 'Bronze', 'Iron'],
    3, 'The races of men: one people after another, each ended and replaced. We are not the first.'),

  tablet('moon-count', 'The moon-count tablet', ['☾', '∴', '✶', '↺'], ['◠', '⊕', '⌂'],
    'The moon-count tablet: "The moon; many years; the star; it returns."'),

  riddle('one-survivor', 'The one who lived', 'From an old island chronicle in the far west',
    'Before the flood, a woman sailed west with her people to find a land the waters would not reach. They found the island, and the flood found them. Of all of them, one man lived: he hid in a cave high on a mountain, and he lived on for thousands of years, so that someone would remember.',
    'Where did the one survivor hide?',
    ['On a ship', 'In a cave high on a mountain', 'At the bottom of a lake', 'In a stone tower'],
    1, 'The one who lived: they sailed to escape and were caught anyway. The one who climbed survived to remember.'),

  riddle('three-birds', 'The three birds', 'From the clay tablets of the man who survived the flood',
    'When the boat came to rest on the mountain, he waited seven days. Then he sent out a dove. It flew off, found no place to land, and came back. He sent out a swallow; it came back too. Then he sent out a raven. The raven saw the waters going down. It ate, it circled, and it did not come back.',
    'Which bird showed him the waters had gone down?',
    ['The dove', 'The swallow', 'The raven', 'None of them'],
    2, 'The three birds: the bird that did not come back was the one that found dry land.'),

  tablet('fire-mountain', 'The fire-mountain tablet', ['✕', '▲', '⋔', '⌂'], ['◉', '≈', '☾'],
    'The fire-mountain tablet: "Fire on the mountain; the people; the house."'),

  riddle('muddy-sea', 'The sea of mud', 'From the Greek story of the island kingdom',
    'In a single day and night of misfortune, the island kingdom sank beneath the sea and was gone. And so the sea in those parts could not be crossed or explored, because of the shallow mud the island left behind as it settled.',
    'Why could ships not cross that sea afterwards?',
    ['Sea monsters guarded it', 'Shallow mud, left where the island sank', 'It froze over', 'The gods forbade it'],
    1, 'The sea of mud: an island kingdom gone in a day and a night, leaving shoals no ship could cross.'),

  tablet('earth-flip', 'The earth-flip tablet', ['⊕', '⇅', '≈', '▲', '⋔'], ['✶', '☼', '⊓'],
    'The earth-flip tablet: "The earth turns over; the waters to the mountain; the people."'),

  tablet('great-warning', 'The great warning', ['✶', '↺', '⊕', '⇅', '≈', '▲'], ['☾', '◉', '⌂'],
    'The great warning: "The star returns; the earth turns over; the waters reach the mountain."'),

  // Added Dec 2026 so a season of 84 days rarely repeats a myth.
  riddle('stones-thrown', 'The stones of the mother', 'From a Greek story of the flood that only two survived',
    'When the waters went down, a man and his wife came down from the mountain alone. They asked the oracle how the world could have people again. The answer: throw the bones of your great mother behind you. The wife was afraid to wrong the dead. The man understood: the earth is the mother of all, and her bones are the stones. They threw stones over their shoulders without looking back, and where they fell, people rose.',
    'What were "the bones of the great mother"?',
    ['The bones of their own mothers', 'Stones, the bones of the earth', 'The bones of the animals drowned', 'Seeds from the old fields'],
    1, 'The stones of the mother: after the flood, two survivors threw stones behind them, and the stones became people.'),

  tablet('moon-waters', 'The tide tablet', ['☾', '≈', '↺', '▲'], ['✕', '◉', '⊓'],
    'The tide tablet: "The moon, the waters return to the mountain."'),

  riddle('channels', 'The father\'s walls and the son\'s channels', 'From an old story far in the east',
    'The waters rose and would not go down. A great man was sent to stop them, and for nine years he built walls and dams. The waters only rose higher behind them and broke through. His son was sent after him. He did not build walls. He dug channels and cleared the rivers so the water could run to the sea. In thirteen years the land was dry.',
    'Why did the son succeed where his father failed?',
    ['He built higher and stronger walls', 'He led the water away to the sea instead of holding it back', 'He prayed for the rain to stop', 'He moved the people to the mountains'],
    1, 'The father\'s walls and the son\'s channels: you cannot hold back the waters. You can only give them a road to the sea.'),

  tablet('sun-fire-sky', 'The burning-sky tablet', ['☼', '✕', '◠', '⋔'], ['☾', '≈', '⌂'],
    'The burning-sky tablet: "The sun, fire in the sky, the people."'),

  riddle('hollow-mill', 'The one who climbed into the mill', 'From the old songs of the far north',
    'When the first giant was slain, so much blood ran from him that it drowned all his kin, every one but one. That one and his wife climbed into a hollow wooden thing, a mill-box some say, others a boat, and so they floated while the rest went under. From those two came all the frost giants after.',
    'How did the last giant and his wife survive?',
    ['They climbed the tallest mountain', 'They floated in a hollow wooden thing', 'They hid in a cave under the ice', 'They swam until the blood dried'],
    1, 'The one who climbed into the mill: even the giants had a flood, and only those who floated lived.'),

  tablet('seed-gate', 'The vault-gate tablet', ['◉', '⊓', '⌂', '∴'], ['✶', '≈', '▲'],
    'The vault-gate tablet: "The seed behind the gate of the house for many years."'),

  riddle('lost-academies', 'The land of the first poets', 'From a southern tradition of lands lost to the sea',
    'Before the sea came, the old poets say, there was a land far to the south, with rivers and mountains and many cities. There the first two gatherings of poets met, each lasting thousands of years, and all their songs were written down. Twice the sea rose and took the land. The books went with it, and only a third gathering, on the new shore, kept anything at all.',
    'What do the poets say was lost with the southern land?',
    ['Its gold and its kings', 'The first two gatherings of poets and their books', 'The first ships ever built', 'Nothing; the people carried everything away'],
    1, 'The land of the first poets: twice the sea took the land of the first poets, and their books with it.'),

  tablet('earth-sky-turn', 'The tilted-sky tablet', ['◠', '⇅', '⊕', '✶'], ['◉', '⌂', '⋔'],
    'The tilted-sky tablet: "The sky turns over the earth, the star."'),

  riddle('winter-enclosure', 'The enclosure against the winter', 'From an old Persian book of the first king',
    'The god warned the good king: a winter is coming, fierce and deadly, with snow on the highest mountains and floods when it melts. Build an enclosure as long as a riding-ground on every side. Bring into it the seed of the best men and women, of every kind of beast, of every plant and every food. Make streets and a door and a window that shines by itself.',
    'What was the enclosure built to protect?',
    ['The king\'s treasure', 'The seed of the best people, animals and plants', 'The temple fire', 'The horses of the army'],
    1, 'The enclosure against the winter: when the great cold came, the king walled away the seed of every good thing.'),

  tablet('people-gate-house', 'The shelter tablet', ['⋔', '⊓', '⌂', '▲'], ['✕', '☼', '≈'],
    'The shelter tablet: "The people at the gate of the house on the mountain."'),

  riddle('nutshell', 'The nutshell boat', 'From an old Baltic tale',
    'The highest god looked out of his window and saw only wickedness. He sent two giants, Water and Wind, and for twenty days and nights they wrecked the earth. Only a few people and animals were left, clinging to the top of the highest mountain. The god was eating nuts. He dropped a shell, and it fell on the peak, and the people climbed in and floated until the waters fell.',
    'What became the boat that saved the last people?',
    ['A hollowed tree', 'A shell the god dropped while eating nuts', 'The roof of a temple', 'A great fish'],
    1, 'The nutshell boat: the last people floated away in a nutshell dropped from heaven.'),

  tablet('fire-waters-earth', 'The two ruins tablet', ['✕', '≈', '⊕', '↺'], ['☾', '⊓', '◉'],
    'The two ruins tablet: "Fire, the waters, the earth: they return."'),

  riddle('monster-lake', 'The monster in the lake', 'From a Welsh legend',
    'In a lake lived a monster, and when it thrashed, the lake burst its banks and drowned the land. At last a great flood came that drowned everyone but two, a man and a woman, who escaped in a ship without sails. Afterward the strongest oxen were brought, and they dragged the monster out of the lake and far into the hills, so that the waters would never rise again.',
    'How did the people stop the lake from flooding again?',
    ['They drained the lake into the sea', 'Oxen dragged the monster out and away', 'They built a wall around the lake', 'They gave the monster gold'],
    1, 'The monster in the lake: the floods stopped only when the beast in the deep was dragged out into the hills.'),

  tablet('moon-many-years', 'The long-count tablet', ['☾', '☼', '∴', '↺'], ['▲', '⋔', '✕'],
    'The long-count tablet: "The moon and the sun, many years, return."'),

  riddle('floating-skin', 'The man on the floating skin', 'From an old Greek story of the founder of Troy',
    'When the great flood came to his island, he did not build a ship. He took a skin, sewed it tight, filled it with air and tied himself to it. The sea carried him far across the water, and he came ashore on a strange coast where he founded a new city, which later grew into a famous one.',
    'What did he use to survive the flood?',
    ['A raft of logs', 'A sewn skin filled with air', 'A hollowed log', 'He climbed a tree'],
    1, 'The man on the floating skin: one man rode out the flood on a sewn skin full of air, and founded a city on a far shore.'),

  tablet('star-sky-fire', 'The falling-star tablet', ['✶', '◠', '✕', '⊕'], ['◉', '⌂', '☾'],
    'The falling-star tablet: "The star from the sky, fire on the earth."'),

  tablet('seed-sun-return', 'The planting tablet', ['◉', '☼', '↺', '⋔'], ['⊓', '≈', '⇅'],
    'The planting tablet: "The seed, the sun returns, the people."'),

  tablet('waters-gate-house', 'The flood-door tablet', ['≈', '⊓', '⌂', '⋔'], ['✶', '☾', '▲'],
    'The flood-door tablet: "The waters at the gate of the house of the people."'),

  tablet('mountain-many-years', 'The patient mountain tablet', ['▲', '∴', '◉', '⌂'], ['✕', '◠', '↺'],
    'The patient mountain tablet: "On the mountain, for many years, the seed in the house."'),

  tablet('sky-moon-turns', 'The wandering-moon tablet', ['◠', '☾', '⇅', '≈'], ['☼', '⊓', '⋔'],
    'The wandering-moon tablet: "In the sky the moon turns over; the waters."'),

  tablet('people-return', 'The homecoming tablet', ['⋔', '↺', '⊕', '◉'], ['✶', '✕', '▲'],
    'The homecoming tablet: "The people return to the earth with the seed."'),

  tablet('gate-star-many', 'The watchers\' tablet', ['⊓', '✶', '∴', '⋔'], ['≈', '⌂', '☼'],
    'The watchers\' tablet: "At the gate, the star, many years, the people watch."'),
];

// Today's myth for a given season day (1-based). The list loops if the season is longer.
export function mythFor(day) {
  const i = ((Math.max(1, day) - 1) % MYTHS.length + MYTHS.length) % MYTHS.length;
  return MYTHS[i];
}

// The marks every apprentice knows from the Keeper's first lesson. The rest are learned by reading tablets.
export const STARTING_GLYPHS = ['≈', '▲', '↺', '✶', '◠'];
const hash = (str) => { let x = 2166136261; for (const ch of str) x = Math.imul(x ^ ch.codePointAt(0), 16777619) >>> 0; return x; };

// What the client sees: never the answer. On a tablet, the Keeper's list holds only the marks this reader knows;
// for up to two marks they don't, the possible words are shown without their marks, to be worked out from the
// tablet's name and the rest of the sentence. (If more are unknown, the Keeper remembers the rest.)
export function publicMyth(m, known = new Set(STARTING_GLYPHS)) {
  if (m.kind !== 'glyphs') return { id: m.id, kind: m.kind, title: m.title, source: m.source, passage: m.passage, question: m.question, options: m.options };
  const onTablet = [...new Set(m.glyphs)];
  const unknown = onTablet.filter((g) => !known.has(g));
  const toWork = unknown.slice(0, 2), remembered = new Set(unknown.slice(2));
  const lexicon = m.lexicon.filter((l) => known.has(l.glyph) || remembered.has(l.glyph));
  const decoys = m.lexicon.filter((l) => !onTablet.includes(l.glyph) && !known.has(l.glyph)).map((l) => l.word).slice(0, 2);
  const unread = [...toWork.map((g) => GLYPHS[g]), ...decoys].sort((a, b) => hash(m.id + a) - hash(m.id + b));
  return { id: m.id, kind: m.kind, title: m.title, glyphs: m.glyphs, lexicon, unread, unknown: toWork };
}

// How many marks of a reading are right, to tell a reader how close they came.
export function marksRight(m, answer) {
  if (m.kind !== 'glyphs' || !Array.isArray(answer)) return null;
  return m.answer.filter((w, i) => String(answer[i]) === w).length;
}

export const REWARD = { stone: 6, timber: 6, food: 10, ore: 1 };
export const MAX_TRIES = 3;

// Check an answer. Rewards shrink with each wrong try; after three, the answer is shown and a little is paid.
export function check(m, answer) {
  if (m.kind === 'glyphs') {
    const given = Array.isArray(answer) ? answer.map(String) : [];
    if (given.length !== m.glyphs.length) throw new GameError('Every mark needs a meaning first.');
    return given.join('|') === m.answer.join('|');
  }
  const n = Number(answer);
  if (!(n >= 0 && n < m.options.length)) throw new GameError('Pick one answer.');
  return n === m.answer;
}

export function rewardFor(triesBefore, solved) {
  const f = solved ? [1, 0.6, 0.35][triesBefore] ?? 0.35 : 0.2;
  return Object.fromEntries(Object.entries(REWARD).map(([k, v]) => [k, Math.max(k === 'ore' ? 0 : 1, Math.floor(v * f))]));
}

export function answerText(m) {
  return m.kind === 'glyphs' ? m.answer.join(' · ') : m.options[m.answer];
}
