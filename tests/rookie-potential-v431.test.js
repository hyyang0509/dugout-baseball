import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as W from '../dist/world.js?v=49';
import * as O from '../dist/offseason.js?v=49';
import * as D from '../dist/draft.js?v=49';
import {rookieFutureValue, potential, g100, overall, resolveEvent} from '../dist/engine.js?v=49';

const raw = id => JSON.parse(fs.readFileSync(new URL(`../dist/data/roster_${id.toLowerCase()}.json`, import.meta.url), 'utf8'));
const bases = Object.fromEntries(W.LEAGUE_ORDER.map(id => [id, W.toWorldScale(id, raw(id))]));
const step = w => { const u = W.userSeason(w); if (u.event) resolveEvent(u, W.worldDatas(w, bases)[w.userLeague], u.event.choices.length - 1); return W.worldNextDay(w, W.worldDatas(w, bases)); };
function playAll(w) { for (let i = 0; i < 400 && W.userSeason(w).phase !== 'finished'; i++) step(w); return w; }

const finished = playAll(W.makeWorld(bases, 'MLB', 'mlb:113', 77));
const opened = O.startOffseason(finished, bases);
const next = O.completeOffseason(structuredClone(opened), bases, {autoRelease: true});
const generated = w => Object.values(w.leagues).flatMap(l => (l.playerPool || []).filter(p => /^(sim|draft):/.test(p.id)));
const shown = (w, p) => g100(potential(p, w.leagues[p.league]));

test('replacement rookie future values follow a real draft-class shape', () => {
  const fvs = [];
  for (let i = 0; i < 100; i++) for (let j = 0; j < 100; j++) fvs.push(rookieFutureValue((i + .5) / 100, (j + .5) / 100));
  const share = f => fvs.filter(f).length / fvs.length;
  assert.ok(share(v => v <= 46) >= .7, 'most rookies top out as depth or bench players');
  assert.ok(share(v => v >= 50) > .05 && share(v => v >= 50) < .15, 'about one in ten projects as an average regular or better');
  assert.ok(share(v => v >= 57) <= .025, 'all-star ceilings are rare');
});

test('draft classes: displayed potential is mostly modest and 100 is rare', () => {
  const pool = opened.offseason.draft.leagues.MLB.pool, s = opened.leagues.MLB;
  const pots = pool.map(p => g100(potential(p, s)));
  const avg = pots.reduce((a, b) => a + b, 0) / pots.length;
  assert.ok(avg < 75, `average MLB prospect potential ${avg}`);
  assert.ok(pots.filter(v => v >= 100).length / pots.length < .05, 'potential 100 is rare');
  assert.ok(pots.filter(v => v < 70).length / pots.length > .4, 'many prospects project below an average regular');
  const grades = pool.map(p => D.gradeOf(p.draftPot));
  assert.ok(grades.filter(g => g === 'A').length / grades.length < .08);
  assert.ok(grades.filter(g => g === 'D').length / grades.length > .3);
});

test('generated players carry a trailing * and realistic ceilings into the next season', () => {
  const players = generated(next);
  assert.ok(players.length > 50, `${players.length} generated players`);
  for (const p of players) assert.ok(p.name.endsWith('*') && !p.name.includes('（'), p.name);
  const mlb = players.filter(p => p.league === 'MLB').map(p => shown(next, p));
  assert.ok(mlb.filter(v => v >= 95).length / mlb.length < .06, 'few generated MLB players show 95+');
  assert.ok(!JSON.stringify(next).includes('（虛構新人）'));
});

test('old saves: tags become * and inflated potentials are recalibrated once', () => {
  const legacy = w => {
    const save = JSON.parse(JSON.stringify(w));
    for (const p of generated(save)) {
      p.name = p.name.replace(/\*$/, p.id.startsWith('depth:') ? '（補強球員）' : '（虛構新人）'); delete p.ceilingModel;
      if (p.id.startsWith('sim:')) p.developmentPotential = 75;
      if (p.id.startsWith('draft:')) p.developmentPotential += 10;
    }
    for (const L of Object.values(save.offseason?.draft?.leagues || {})) for (const p of L.pool) {
      p.name = p.name.replace(/\*$/, '（虛構新人）'); delete p.ceilingModel; p.draftPot += 10; p.developmentPotential += 10;
    }
    return save;
  };
  // A season save with drafted and replacement rookies.
  const save = legacy(next), before = Object.fromEntries(generated(save).map(p => [p.id, p.developmentPotential]));
  const restored = W.restoreWorld(save, bases);
  assert.ok(!JSON.stringify(restored).includes('（虛構新人）') && !JSON.stringify(restored).includes('（補強球員）'));
  const back = generated(restored);
  for (const p of back) {
    assert.ok(p.name.endsWith('*'), p.name);
    assert.equal(p.ceilingModel, 2);
    assert.ok(p.developmentPotential >= Math.round(overall(p)) || p.developmentPotential >= before[p.id] - 10, 'never below current ability');
  }
  const sims = back.filter(p => p.id.startsWith('sim:'));
  // v4.2+ worlds fill rosters through the draft; replacement rookies only exist in older saves.
  if (sims.length) assert.ok(sims.filter(p => p.developmentPotential >= 69).length / sims.length < .1, 'replacement rookies are redrawn');
  for (const p of back.filter(p => p.id.startsWith('draft:'))) assert.ok(p.developmentPotential <= before[p.id], 'draftees move down');
  const again = W.restoreWorld(JSON.parse(JSON.stringify(restored)), bases);
  assert.deepEqual(generated(again).map(p => p.developmentPotential), back.map(p => p.developmentPotential), 'applied once');
  // An offseason save with the draft still open.
  const open = legacy(opened), wasPot = open.offseason.draft.leagues.MLB.pool.map(p => p.draftPot);
  const reopened = W.restoreWorld(open, bases);
  assert.deepEqual(reopened.offseason.draft.leagues.MLB.pool.map(p => p.draftPot), wasPot.map(v => v - 10));
  assert.ok(reopened.offseason.draft.leagues.MLB.pool.every(p => p.name.endsWith('*')));
});
