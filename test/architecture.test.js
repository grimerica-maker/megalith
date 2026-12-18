import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {cityAsset,styles} from '../public/architecture.js';
import {BUILDINGS} from '../server/settlement.js';
import {openDb} from '../server/db.js';
import {worldView} from '../server/game.js';

test('Each House has five distinct landmarks and art for every build option',()=>{
  const landmarks = new Set();
  for(const house of Object.keys(styles)) for(let stage=1;stage<=5;stage++){
    landmarks.add(cityAsset(house,stage,'landmark'));
    for(const kind of Object.keys(BUILDINGS)){
      const src = cityAsset(house,stage,kind);
      if(src.startsWith('/')) assert.ok(existsSync(new URL('../public'+src,import.meta.url)),src);
      else {
        const svg = decodeURIComponent(src.split(',')[1]);
        assert.match(svg,/^<svg.*<\/svg>$/s);
        assert.doesNotMatch(svg,/undefined|NaN/);
      }
    }
  }
  assert.equal(landmarks.size,20);
});

test('Map applies civilization requirements even before the first visit',t=>{
  const db=openDb(':memory:');
  t.after(()=>db.close());
  const id=db.prepare("INSERT INTO players(email,created_at,settled_at,house,plot_x,plot_y,hauled) VALUES ('test@example.test',1,1,'atlas',12,12,3)").run().lastInsertRowid;
  const place=db.prepare('INSERT INTO plot_blocks(player_id,bx,by,kind) VALUES (?,?,?,?)');
  for(let i=0;i<14;i++)place.run(id,i%7,Math.floor(i/7),i<9?'home':'ruin');
  const plot=()=>worldView(db).plots.find(p=>p.id===id);
  assert.equal(plot().stage,3);
  assert.ok(!('hauled' in plot()));
  db.prepare("UPDATE plot_blocks SET kind='temple' WHERE player_id=? AND bx=0 AND by=0").run(id);
  assert.equal(plot().stage,4);
  db.prepare("UPDATE plot_blocks SET kind='home' WHERE player_id=? AND kind='ruin'").run(id);
  assert.equal(plot().stage,5);
});
