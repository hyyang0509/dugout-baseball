// v4.4: a full-length world plays to the end, rolls over and can switch back to half seasons.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as W from '../dist/world.js?v=51';
import * as O from '../dist/offseason.js?v=51';
import {REAL_GAMES} from '../dist/engine.js?v=51';
const raw = id => JSON.parse(fs.readFileSync(new URL(`../dist/data/roster_${id.toLowerCase()}.json`, import.meta.url), 'utf8'));
const bases = Object.fromEntries(W.LEAGUE_ORDER.map(id => [id, W.toWorldScale(id, raw(id))]));

test('full world: every league finishes its own length, then the next season uses the chosen one', () => {
  let w = W.makeWorld(bases, 'CPBL', 'cpbl:ACN', 21, {seasonMode: 'full'}); const datas = W.worldDatas(w, bases);
  for (let i = 0; i < 400 && W.userSeason(w).phase !== 'finished'; i++) { W.userSeason(w).event = null; W.worldNextDay(w, datas); }
  W.userSeason(w).event = null;
  w = O.startOffseason(w, bases);
  for (const lg of W.LEAGUE_ORDER) { assert.equal(w.leagues[lg].phase, 'finished'); for (const t of Object.values(w.leagues[lg].teams)) assert.equal(t.w + t.l, REAL_GAMES[lg]); assert.ok(w.records.awards[lg][2027]); }
  assert.ok(Object.values(w.records.players).some(p => p.seasons.some(r => r.sg === 120)));
  const size = W.packWorld(w, bases).length; assert.ok(size < 6e6, `save ${size}`);
  w.seasonMode = 'half';
  const next = O.completeOffseason(w, bases, {autoRelease: true});
  assert.equal(next.seasonMode, 'half');
  for (const lg of W.LEAGUE_ORDER) { const s = next.leagues[lg]; assert.equal(s.schedule.length, 81); assert.ok(Object.values(s.condition).every(c => !c.injury), 'everyone starts the new season healthy'); }
});
