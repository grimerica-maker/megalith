// The admin dashboard: who plays, how far they get, what they do, and chat moderation.
// Only for the email addresses in ADMIN_EMAILS (comma-separated).
import { gameDay, GameError } from './game.js';
import { HOUSES } from './world.js';
import * as works from './works.js';
import { STEPS } from './tutorial.js';

export function isAdmin(db, playerId) {
  if (!playerId) return false;
  const list = (process.env.ADMIN_EMAILS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  const p = db.prepare('SELECT email FROM players WHERE id = ?').get(playerId);
  return !!p && list.includes(String(p.email).toLowerCase());
}

const DAY = 86400000;

export function stats(db, now = Date.now()) {
  const q = (sql, ...a) => db.prepare(sql).get(...a);
  const all = (sql, ...a) => db.prepare(sql).all(...a);
  const todayUTC = Math.floor(now/DAY);
  const retention = [1,7,28].map(offset => {
    const row = q(`SELECT count(*) eligible,count(v.pid) returned FROM starts s LEFT JOIN visits v
      ON v.pid=s.pid AND v.day=s.day+? WHERE s.day BETWEEN ? AND ?`,offset,todayUTC-offset-30,todayUTC-offset-1);
    return {offset,...row};
  });
  const real = 'npc = 0 AND bot = 0';

  // The last 14 game days: sign-ups and players who did something.
  const days = [];
  for (let i = 13; i >= 0; i--) {
    const day = gameDay(now - i * DAY);
    days.push({ day, signups: 0, active: new Set(), actions: 0 });
  }
  const byDay = new Map(days.map((d) => [d.day, d]));
  for (const p of all(`SELECT created_at FROM players WHERE ${real} AND created_at > ?`, now - 15 * DAY)) {
    const d = byDay.get(gameDay(p.created_at)); if (d) d.signups++;
  }
  for (const e of all('SELECT player_id, at FROM events WHERE at > ?', now - 15 * DAY)) {
    const d = byDay.get(gameDay(e.at)); if (d) { d.active.add(e.player_id); d.actions++; }
  }

  const players = all(`SELECT p.id, p.name, p.email, p.house, p.created_at, COALESCE(p.last_seen, p.settled_at) AS settled_at, p.tutorial_step, p.reminders, p.villagers, p.fortify, p.hauled,
      p.chat_banned, p.food, p.stone, p.timber, p.ore,
      (SELECT COUNT(*) FROM lore l WHERE l.player_id = p.id) AS lore,
      (SELECT COUNT(*) FROM raids r WHERE r.attacker_id = p.id) AS raids,
      (SELECT COUNT(*) FROM myth_days m WHERE m.player_id = p.id AND m.solved = 1) AS myths
    FROM players p WHERE ${real} ORDER BY COALESCE(p.last_seen, p.settled_at) DESC`);

  const islandLearners = players.filter(p=>p.tutorial_step<100);
  const liveLearners = players.filter(p=>p.tutorial_step>=100);
  const fastTutorial = {started:liveLearners.length,finished:liveLearners.filter(p=>p.tutorial_step>=103).length};
  const funnel = STEPS.map((s, i) => ({ step: s.id, reached: islandLearners.filter((p) => p.tutorial_step >= i).length }));
  funnel.push({ step: 'finished', reached: islandLearners.filter((p) => p.tutorial_step >= STEPS.length).length });

  const crews = all(`SELECT c.x, c.y, c.villagers FROM crews c JOIN players p ON p.id = c.player_id WHERE p.${real}`);

  return {
    now,
    fastTutorial, retention, guests: q("SELECT count(*) n FROM starts WHERE guest=1").n,
    savedGuests: q("SELECT count(*) n FROM starts s JOIN players p ON p.id=s.pid WHERE s.guest=1 AND p.email NOT GLOB 'guest:*'").n,
    totals: {
      players: players.length,
      joined: players.filter((p) => p.house).length,
      activeToday: days[days.length - 1].active.size,
      active7: new Set(all('SELECT DISTINCT player_id FROM events WHERE at > ?', now - 7 * DAY).map((r) => r.player_id)).size,
      villagersWorking: crews.reduce((a, c) => a + c.villagers, 0),
      reminders: players.filter((p) => p.reminders).length,
    },
    days: days.map((d) => ({ day: d.day, signups: d.signups, active: d.active.size, actions: d.actions })),
    funnel,
    houses: HOUSES.map((h) => ({
      id: h.id, name: h.name,
      players: players.filter((p) => p.house === h.id).length,
      stones: works.stonesOf(db, h.id), stage: works.houseStage(db, h.id),
    })),
    raids: {
      total: q('SELECT COUNT(*) AS n FROM raids').n,
      week: q('SELECT COUNT(*) AS n FROM raids WHERE created_at > ?', now - 7 * DAY).n,
      priesthood: q('SELECT COUNT(*) AS n FROM raids r JOIN players d ON d.id = r.defender_id WHERE d.npc = 1').n,
    },
    myths: {
      today: q('SELECT COUNT(*) AS n FROM myth_days WHERE day = ? AND solved = 1', gameDay(now)).n,
      triedToday: q('SELECT COUNT(*) AS n FROM myth_days WHERE day = ?', gameDay(now)).n,
      total: q('SELECT COUNT(*) AS n FROM myth_days WHERE solved = 1').n,
    },
    expeditions: all(`SELECT exp_id AS id, COUNT(*) AS started, SUM(CASE WHEN state LIKE '%"done":true%' THEN 1 ELSE 0 END) AS done
                      FROM expedition_runs GROUP BY exp_id`),
    chat: {
      week: q('SELECT COUNT(*) AS n FROM chat WHERE at > ?', now - 7 * DAY).n,
      reported: all(`SELECT m.id, m.text, m.hidden, m.at, p.name, p.id AS pid, COUNT(r.player_id) AS reports
                     FROM chat m JOIN chat_reports r ON r.message_id = m.id JOIN players p ON p.id = m.player_id
                     GROUP BY m.id ORDER BY m.id DESC LIMIT 30`),
    },
    players: players.map((p) => ({ ...p, food: Math.floor(p.food), stone: Math.floor(p.stone), timber: Math.floor(p.timber), ore: Math.floor(p.ore) })),
  };
}

export function hideMessage(db, id, hidden = true) {
  db.prepare('UPDATE chat SET hidden = ? WHERE id = ?').run(hidden ? 1 : 0, Number(id));
  return { ok: true };
}

export function banChat(db, playerId, banned = true) {
  const p = db.prepare('SELECT id FROM players WHERE id = ? AND npc = 0').get(Number(playerId));
  if (!p) throw new GameError('No such player.');
  db.prepare('UPDATE players SET chat_banned = ? WHERE id = ?').run(banned ? 1 : 0, p.id);
  return { ok: true };
}
