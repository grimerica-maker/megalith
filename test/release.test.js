// Exercise the release over loopback with a private database and no email provider.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { WebSocket } from 'ws';

const root = new URL('../', import.meta.url);
const { version } = JSON.parse(await readFile(new URL('package.json', root), 'utf8'));

async function start(dbFile) {
  const server = spawn(process.execPath, ['--no-warnings', 'server/index.js'], {
    cwd: root,
    env: { ...process.env, DB_FILE: dbFile, PORT: '0', BASE_URL: '', DEV: '1',
      MEGALITH_PRODUCTION: '1', RESEND_API_KEY: '', ADMIN_EMAILS: '' },
    stdio: ['ignore', 'pipe', 'inherit']
  });
  const stopped = once(server, 'exit');
  const stop = async () => {
    server.kill();
    await stopped;
  };
  try {
    const line = await Promise.race([
      once(server.stdout, 'data', { signal: AbortSignal.timeout(15000) }).then(([s]) => String(s)),
      stopped.then(() => { throw new Error('Server stopped during startup'); })
    ]);
    const url = line.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
    assert.ok(url, 'missing loopback URL');
    const api = async (path, cookie = '', data, status = 200) => {
      const res = await fetch(url + '/api/' + path, {
        headers: {cookie, 'content-type': 'application/json'},
        method: data === undefined ? 'GET' : 'POST', body: JSON.stringify(data),
        signal: AbortSignal.timeout(10000)
      });
      assert.equal(res.status, status, path);
      if (path === 'guest') {
        const session = res.headers.get('set-cookie').split(';')[0];
        await res.json();
        return session;
      }
      return res.json();
    };
    return { stop, url, api };
  } catch (err) {
    await stop();
    throw err;
  }
}

test('release version, production guest play, private multiplayer, socket and restart', {timeout: 60000}, async t => {
  const folder = await mkdtemp(join(existsSync(tmpdir()) ? tmpdir() : process.cwd(), 'megalith-release-'));
  const dbFile = join(folder, 'game.db');
  let server;
  t.after(async () => {
    await server?.stop();
    await rm(folder, {recursive: true, force: true});
  });
  server = await start(dbFile);
  const {url, api} = server;
  // The installer checks the health body and guest entry point before confirming an upgrade.
  assert.equal(await (await fetch(url + '/health')).text(), JSON.stringify({ok:true, version}));
  assert.match(await (await fetch(url + '/')).text(), /id="guest"/);
  for (const path of ['/app.js', '/flood.js', '/naval.js', '/assets/dragon.webp']) {
    const page = await fetch(url + path);
    assert.equal(page.status, 200, path);
    assert.ok((await page.arrayBuffer()).byteLength > 0);
  }
  const host = await api('guest', '', {});
  const guest = await api('guest', '', {});
  const claim = await api('claim', host, {email:'test@example.test'}, 400);
  assert.match(claim.error, /Email is unavailable/);
  assert.equal(claim.devLink, undefined);
  const {board} = await api('board/create', host, {private:true, kind:'quick', house:'atlas', name:'Ena'});
  assert.ok(board.code);
  assert.equal((await api('lobby',guest)).open.some(b => b.id===board.id), false);
  const seat = {id:board.id, house:'atlas', name:'Tala'};
  await api('board/join', guest, seat, 400);
  await api('board/join', guest, {...seat,code:board.code});
  assert.equal((await api('board/start',host,{})).board.players.length,8);
  assert.equal((await api('me',guest)).board.status,'live');
  const socket = new WebSocket(url.replace('http:', 'ws:') + '/ws', {headers:{cookie:guest}});
  try {
    const [message] = await once(socket, 'message', {signal:AbortSignal.timeout(8000)});
    assert.equal(JSON.parse(message.toString()).type,'presence');
  } finally {
    socket.terminate();
  }
  await api('wall-plan', host, {count:100}, 400);
  const built = await api('wall-plan', host, {count:1});
  assert.equal(built.seaWall.height,1);
  await api('admin/stats', host, undefined, 403);
  await server.stop();
  server = await start(dbFile);
  const saved = await server.api('me', host);
  assert.equal(saved.board.id, board.id);
  assert.equal(saved.seaWall.height, 1);
  assert.equal((await server.api('me', guest)).board.id, board.id);
});

test('Quick Adventure starts immediately with seven computer players and resumes on reload', async () => {
  const folder = await mkdtemp(join(existsSync(tmpdir()) ? tmpdir() : process.cwd(), 'megalith-solo-'));
  let server;
  try {
    server = await start(join(folder, 'game.db'));
    const guest = await server.api('guest', '', {});
    const {board} = await server.api('board/create',guest,{
      kind:'quick',private:true,solo:true,house:'atlas',name:'Mira'
    });
    assert.equal(board.status,'live');
    assert.equal(board.players.filter(p=>p.bot).length,7);
    assert.equal(board.daySecs,36);
    assert.equal((await server.api('me',guest)).board.id,board.id);
  } finally {
    await server?.stop();
    await rm(folder,{recursive:true,force:true});
  }
});

test('first landfall resumes on restart, rehearses the actual home and awards its goal once', async t => {
  const folder = await mkdtemp(join(existsSync(tmpdir()) ? tmpdir() : process.cwd(), 'megalith-shore-'));
  const db = join(folder,'board.db');
  let server;
  t.after(async () => {
    await server?.stop();
    await rm(folder,{recursive:true,force:true});
  });
  server = await start(db);
  const guest = await server.api('guest','',{});
  const ask = (path,data,status) => server.api(path,guest,data,status);
  await ask('board/create',{kind:'slow',private:true,house:'atlas',name:'Ena'});
  const startView = await ask('board/start',{});
  assert.equal(startView.tutorial.step,'home');
  await ask('tutorial',{step:'home'},400);
  await ask('wall-plan',{lesson:true,count:2},400);
  const built = await ask('block',{kind:'home',bx:5,by:0});
  assert.equal(built.tutorial.step,'hire');
  assert.equal(built.resources.stone,18);
  assert.equal(built.resources.timber,11);
  const hired = await ask('recruit',{});
  assert.equal(hired.tutorial.step,'staff');
  assert.equal(hired.idle,1);
  await server.stop();
  server = await start(db);
  const loaded = await ask('me');
  assert.equal(loaded.tutorial.step,'staff');
  assert.deepEqual(loaded.lore,hired.lore);
  const {x,y,villagers} = loaded.crews.find(c=>c.res==='stone');
  const staffed = await ask('gather',{x,y,villagers:villagers+1});
  assert.equal(staffed.idle,0);
  assert.equal(staffed.tutorial.step,'decode');
  await ask('tutorial',{step:'decode',answer:['bad']},400);
  const decoded = {step:'decode',answer:['the star','return','the waters','return']};
  const warning = await ask('tutorial',decoded);
  assert.equal(warning.tutorial.step,'drill');
  await ask('tutorial',decoded,400);
  await ask('wall-plan',{lesson:true,count:5},400);
  const ready = await ask('wall-plan',{lesson:true,count:2});
  assert.equal(ready.resources.stone,warning.resources.stone-8);
  assert.equal(ready.seaWall.height,2);
  await ask('wall-plan',{lesson:true,count:2},400);
  const wave = await ask('rehearse',{lesson:true});
  assert.equal(wave.event.height,2);
  assert.ok(wave.level.cells.some(c=>c.bx===5 && c.kind==='home'));
  assert.equal(wave.flooded,0);
  assert.ok(wave.record.frames.length);
  const after = await ask('me');
  assert.deepEqual(after.blocks,ready.blocks);
  assert.deepEqual(after.resources,ready.resources);
  assert.equal(after.movesLeft,3);
  const claim = await ask('tutorial',{step:'drill'});
  assert.equal(claim.tutorial.step,'launch');
  const end = await ask('tutorial',{step:'launch'});
  assert.equal(end.tutorial,null);
  assert.equal(end.resources.stone,ready.resources.stone+8);
  assert.equal(end.resources.timber,ready.resources.timber+4);
  assert.ok(end.goals.find(g=>g.id==='home').claimed);
  assert.deepEqual((await ask('tutorial',{step:'launch'})).resources,end.resources);
  await ask('goal',{id:'home'},400);
});

test('a new shared-island player can skip First Landfall without changing the settlement', async t => {
  const folder = await mkdtemp(join(existsSync(tmpdir()) ? tmpdir() : process.cwd(), 'megalith-skip-'));
  const db = join(folder,'island.db');
  let server;
  t.after(async () => {
    await server?.stop();
    await rm(folder,{recursive:true,force:true});
  });
  server = await start(db);
  const guest = await server.api('guest','',{});
  const view = await server.api('join',guest,{house:'azaes',name:'Ila'});
  assert.equal(view.tutorial.step,'home');
  const skip = await server.api('tutorial',guest,{skip:true});
  assert.equal(skip.tutorial,null);
  assert.deepEqual(skip.blocks,view.blocks);
  assert.equal(skip.movesLeft,view.movesLeft);
  await server.stop();
  server = await start(db);
  const again = await server.api('me',guest);
  assert.equal(again.tutorial,null);
  assert.deepEqual(again.lore,view.lore);
  await server.api('wall-plan',guest,{lesson:true,count:2},400);
});

test('Concurrent rival launches accept one attacker and charge only that player',{timeout:60000},async t=>{
  const {DatabaseSync}=await import('node:sqlite');
  const folder=await mkdtemp(join(existsSync(tmpdir())?tmpdir():process.cwd(),'megalith-race-'));
  const dbFile=join(folder,'game.db');
  const server=await start(dbFile),api=server.api;
  t.after(async()=>{await server.stop();await rm(folder,{recursive:true,force:true});});
  const [a,b,c]=await Promise.all([1,2,3].map(()=>api('guest','',{})));
  const {board}=await api('board/create',a,{private:true,kind:'slow',house:'atlas',name:'Ari'});
  await Promise.all([[b,'azaes','Uma'],[c,'mneseus','Tel']].map(([cookie,house,name])=>
    api('board/join',cookie,{id:board.id,code:board.code,house,name})));
  await api('board/start',a,{});
  const target=(await api('me',b)).id;
  assert.match((await api('raid/check',a,{target})).reason,/day 3/);
  await api('raid/start',c,{target},400);
  const db=new DatabaseSync(dbFile);
  try{
    db.prepare('UPDATE boards SET starts_at=? WHERE id=?').run(Date.now()-2*86400000-5000,board.id);
  }finally{db.close();}
  const before=await Promise.all([a,c].map(cookie=>api('me',cookie)));
  const results=await Promise.all([a,c].map(cookie=>fetch(server.url+'/api/raid/start',{
    method:'POST',headers:{cookie,'content-type':'application/json'},body:JSON.stringify({target})})));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,400]);
  const after=await Promise.all([a,c].map(cookie=>api('me',cookie)));
  for(const [i,r] of results.entries()){
    const charged=Number(r.ok),data=await r.json();
    if(!charged)assert.match(data.error,/until dawn/);
    assert.equal(before[i].movesLeft-after[i].movesLeft,charged);
    for(const k of ['timber','food'])assert.equal(before[i].resources[k]-after[i].resources[k],charged*before[i].raidCost[k]);
  }
  assert.equal((await api('me',b)).villageGuard,'recovering');
});
