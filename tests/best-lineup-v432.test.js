import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as W from '../dist/world.js?v=50';
import {rosterFor, hasBat, positionsOf, batValue, autoLineup, assignFielding, FIELD_POSITIONS} from '../dist/engine.js?v=50';
import {bestLineup, spotValue} from '../dist/gm.js?v=50';

const raw = id => JSON.parse(fs.readFileSync(new URL(`../dist/data/roster_${id.toLowerCase()}.json`, import.meta.url), 'utf8'));
const bases = Object.fromEntries(W.LEAGUE_ORDER.map(id => [id, W.toWorldScale(id, raw(id))]));
const world = W.makeWorld(bases, 'MLB', 'mlb:113', 77);
const datas = W.worldDatas(world, bases);
const FIELD = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];

test('v4.3.2: best lineup never benches a clearly better player at a spot he can play', () => {
  for (const lg of W.LEAGUE_ORDER) {
    const s = world.leagues[lg], d = datas[lg];
    for (const t of d.teams) {
      const b = bestLineup(s, d, t.id), used = new Set(b.spots.map(x => x.id));
      const healthy = rosterFor(s, d, t.id).filter(p => hasBat(p) && !s.condition[p.id]?.injury);
      for (const x of b.spots.filter(x => FIELD.includes(x.key))) {
        const better = healthy.find(p => !used.has(p.id) && positionsOf(p).includes(x.key) && spotValue(p, x.key) > x.value + 1);
        assert.ok(!better, `${lg} ${t.id} ${x.key}: bench ${better?.name} beats the listed starter`);
      }
    }
  }
});

test('v4.3.2: auto lineup keeps the best hitters and covers all nine positions legally', () => {
  for (const lg of W.LEAGUE_ORDER) {
    const s = world.leagues[lg], d = datas[lg];
    for (const t of d.teams) {
      const roster = rosterFor(s, d, t.id), ids = autoLineup(roster, s.condition);
      assert.equal(new Set(ids).size, 9, `${t.id} lineup has nine different players`);
      const at = assignFielding(ids, d);
      assert.deepEqual(Object.values(at).sort(), [...FIELD_POSITIONS].sort(), `${t.id} covers every position`);
      // Out of position only where nobody healthy on the roster lists that spot (e.g. a club with no centre fielder).
      const healthy = roster.filter(p => hasBat(p) && !s.condition[p.id]?.injury);
      for (const id of ids) {
        const pos = at[id];
        assert.ok(positionsOf(d.players.find(p => p.id === id)).includes(pos) || !healthy.some(p => positionsOf(p).includes(pos)), `${t.id} ${id} plays ${pos} without need`);
      }
    }
  }
  // The case that exposed the bug: a 53 hitter sat while a 45 hitter started at first base.
  const s = world.leagues.MLB, d = datas.MLB, roster = rosterFor(s, d, 'mlb:109').filter(hasBat);
  const ids = new Set(autoLineup(roster, s.condition)), best = [...roster].sort((a, b) => batValue(b) - batValue(a));
  assert.ok(best.slice(0, 5).every(p => ids.has(p.id)), 'the five best hitters all start');
});

test('v4.3.2: a better player traded in replaces the weak starter in the best lineup', () => {
  const s = structuredClone(world.leagues.MLB), d = datas.MLB, me = 'mlb:113';
  const before = bestLineup(s, d, me), weakest = before.spots.filter(x => FIELD.includes(x.key)).sort((a, b) => a.value - b.value)[0];
  const star = d.players.filter(p => hasBat(p) && positionsOf(p).includes(weakest.key) && !s.condition[p.id]?.injury
    && !rosterFor(s, d, me).some(q => q.id === p.id)).sort((a, b) => spotValue(b, weakest.key) - spotValue(a, weakest.key))[0];
  assert.ok(spotValue(star, weakest.key) > weakest.value + 5);
  s.ownership[star.id] = me; s.tradeLog.unshift({day: s.day, fromTeam: me, targetTeam: 'mlb:109', give: [], get: [star.id], cash: 0});
  const after = bestLineup(s, d, me);
  assert.ok(after.spots.some(x => x.id === star.id), `${star.name} is in the best lineup after the trade`);
});
