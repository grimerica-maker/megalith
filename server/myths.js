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
];

// Today's myth for a given season day (1-based). The list loops if the season is longer.
export function mythFor(day) {
  const i = ((Math.max(1, day) - 1) % MYTHS.length + MYTHS.length) % MYTHS.length;
  return MYTHS[i];
}

// What the client sees: never the answer.
export function publicMyth(m) {
  if (m.kind === 'glyphs') return { id: m.id, kind: m.kind, title: m.title, glyphs: m.glyphs, lexicon: m.lexicon };
  return { id: m.id, kind: m.kind, title: m.title, source: m.source, passage: m.passage, question: m.question, options: m.options };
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
