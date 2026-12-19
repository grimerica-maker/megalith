// End-to-end over HTTP: start the real server on a spare port with its own database, and check what a player sees.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from '../server/db.js';
import * as auth from '../server/auth.js';
import * as game from '../server/game.js';

const root = fileURLToPath(new URL('..', import.meta.url));

test('the away report covers everything since you last looked, including raids on you', async () => {
  const dir = mkdtempSync(join(existsSync(tmpdir()) ? tmpdir() : process.cwd(), 'megalith-'));
  const dbFile = join(dir, 'm.db');
  const db = openDb(dbFile);
  const now = Date.now();
  const link = auth.createLoginLink(db, 'away@example.com', 'http://x', now);
  const s = auth.redeemLoginToken(db, new URL(link).searchParams.get('token'), now);
  game.joinHouse(db, s.playerId, 'Away', 'azaes', now);
  db.prepare('UPDATE players SET tutorial_step = 99, last_seen = ? WHERE id = ?').run(now - 10 * 3600000, s.playerId);
  db.prepare('INSERT INTO events (player_id, at, text) VALUES (?, ?, ?)').run(s.playerId, now - 2 * 3600000, 'Someone raided your settlement: 2 buildings lost.');
  db.close();

  const port = 3900 + Math.floor(Math.random() * 500);
  const srv = spawn(process.execPath, ['--no-warnings', 'server/index.js'], { cwd: root, env: { ...process.env, PORT: String(port), DB_FILE: dbFile, DEV: '1' }, stdio: 'ignore' });
  try {
    let me = null;
    for (let i = 0; i < 40 && !me; i++) {
      await new Promise((r) => setTimeout(r, 150));
      try {
        const res = await fetch(`http://localhost:${port}/api/me`, { headers: { cookie: `session=${s.session}` } });
        if (res.ok) me = await res.json();
      } catch {}
    }
    assert.ok(me, 'server answered');
    assert.equal(me.dayClock.nextAt,game.islandDawn(now));
    assert.equal(me.dayClock.floodAt,game.islandDawn(now,me.dragon.floodIn));
    assert.equal(me.dayClock.projected,6);
    assert.equal(me.raidCost.timber,15);
    assert.ok(me.report.some((r) => /raided your settlement/.test(r.text)), 'the raid shows in the report');
    assert.ok(me.away && me.away.hours >= 9, 'time away is reported');
    // Looking again straight away: nothing new.
    const again = await (await fetch(`http://localhost:${port}/api/me`, { headers: { cookie: `session=${s.session}` } })).json();
    assert.ok(!again.report.some((r) => /raided your settlement/.test(r.text)));
    const world = await fetch(`http://localhost:${port}/api/world`);
    assert.equal(world.status, 200);
    assert.equal((await world.json()).rivers.length, 12);
    // Music streams in pieces (Safari asks for byte ranges before it will play).
    const part = await fetch(`http://localhost:${port}/assets/snd-waves.mp3`, { headers: { range: 'bytes=0-1' } });
    assert.equal(part.status, 206);
    assert.equal(part.headers.get('content-type'), 'audio/mpeg');
    assert.equal((await part.arrayBuffer()).byteLength, 2);
  } finally {
    srv.kill();
    rmSync(dir, { recursive: true, force: true });
  }
});
