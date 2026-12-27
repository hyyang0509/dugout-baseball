// v4.5: historical greats (歷史名將) in the free-agent market, only in worlds that opted in.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as W from '../dist/world.js?v=52';
import * as O from '../dist/offseason.js?v=52';
import {LEGENDS, LEGEND_BY_ID, LEGEND_MAX_ACTIVE, drawLegends, legendAge, legendPlayer} from '../dist/legends.js?v=52';
import {isLegend, overall, hasBat, rosterFor, makeStory, idHash} from '../dist/engine.js?v=52';
import {STORIES} from '../dist/stories.js?v=52';
import {rookieEligible, recordsOf} from '../dist/records.js?v=52';
const raw = id => JSON.parse(fs.readFileSync(new URL(`../dist/data/roster_${id.toLowerCase()}.json`, import.meta.url), 'utf8'));
const bases = Object.fromEntries(W.LEAGUE_ORDER.map(id => [id, W.toWorldScale(id, raw(id))]));
const finished = opts => { let w = W.makeWorld(bases, 'CPBL', 'cpbl:ACN', 5, opts); const datas = W.worldDatas(w, bases); for (let i = 0; i < 300 && W.userSeason(w).phase !== 'finished'; i++) { W.userSeason(w).event = null; W.worldNextDay(w, datas); } W.userSeason(w).event = null; return w; };

test('the list: valid players, no clash with current rosters, every position covered somewhere', () => {
  assert.equal(new Set(LEGENDS.map(l => l.id)).size, LEGENDS.length);
  const current = new Set(W.LEAGUE_ORDER.flatMap(id => bases[id].players.map(p => p.name)));
  for (const id of W.LEAGUE_ORDER) {
    const mine = LEGENDS.filter(l => l.league === id); assert.ok(mine.length >= 15, id);
    const best = Math.max(...bases[id].players.map(overall)), median = bases[id].players.map(overall).sort((a, b) => a - b)[bases[id].players.length >> 1];
    for (const l of mine) {
      const p = legendPlayer(l, 2030), v = overall(p);
      assert.ok(!current.has(l.name), l.name); assert.ok(l.honor && l.url.startsWith('https://'));
      assert.ok(Object.values(p.ratings).every(r => Number.isFinite(r) && r >= 20 && r <= 80), l.name);
      assert.equal(Object.keys(p.ratings).length, hasBat(p) ? 5 : 4);
      assert.ok(v > median + 5 && v < best + 10, `${l.name} ${v} (league best ${best})`);
      assert.equal(2030 - Number(p.birth_date.slice(0, 4)), legendAge(l)); assert.equal(W.isForeign(p, id), false);
    }
  }
});

test('drawing: off unless chosen, repeatable, about one per league every four years, at most two active', () => {
  const datas = Object.fromEntries(W.LEAGUE_ORDER.map(id => [id, bases[id]]));
  assert.deepEqual(drawLegends({year: 2027, records: {seed: 1}}, datas), []);
  assert.deepEqual(drawLegends({year: 2027, legends: false, records: {seed: 1}}, datas), []);
  const count = Object.fromEntries(W.LEAGUE_ORDER.map(id => [id, 0])), years = 2000;
  for (let i = 0; i < years; i++) { const w = {year: 2027 + i % 20, legends: true, records: {seed: 1000 + (i / 20 | 0)}}, a = drawLegends(w, datas); assert.deepEqual(a, drawLegends(w, datas)); for (const x of a) count[x.league]++; }
  for (const id of W.LEAGUE_ORDER) assert.ok(count[id] / years > .2 && count[id] / years < .3, `${id} ${count[id]}`);
  const full = {...datas, NPB: {...bases.NPB, players: [...bases.NPB.players, ...LEGENDS.filter(l => l.league === 'NPB').slice(0, LEGEND_MAX_ACTIVE).map(l => legendPlayer(l, 2027))]}};
  const used = LEGENDS.filter(l => l.league === 'KBO').map(l => l.id);
  for (let i = 0; i < 200; i++) for (const x of drawLegends({year: 2027, legends: true, legendsUsed: used, records: {seed: i}}, full)) assert.ok(!['NPB', 'KBO'].includes(x.league));
});

test('market to roster: a great can be bid on, signs, survives a save and never returns; off worlds stay clean', () => {
  const w = finished({legends: true}), datas = W.worldDatas(w, bases);
  // A world seed that brings a great to the user's league this winter.
  let seed = 1; while (!drawLegends({...w, records: {...w.records, seed}}, datas).some(x => x.league === 'CPBL')) seed++;
  w.records.seed = seed;
  const off = O.startOffseason({...w, legends: false}, bases);
  assert.ok(!off.offseason.freeAgents.some(isLegend));
  const o = O.startOffseason(w, bases), greats = o.offseason.freeAgents.filter(isLegend);
  assert.ok(greats.length >= 1); const g = greats.find(r => r.league === 'CPBL'), od = W.worldDatas(o, bases);
  assert.ok(W.userSeason(o).news.some(n => n.title.includes(g.name) && n.text.includes('遊戲估計')));
  const u = W.userSeason(o); u.finance[o.teamId].cash = 1e9; o.offseason.luxury.CPBL = 1e9;
  assert.deepEqual(O.setBid(o, od, g.id, {bonus: 3e8, years: 4}), {ok: true});
  const back = W.restoreWorld(JSON.parse(W.packWorld(o, bases)), bases);
  assert.equal(back.legends, true); assert.ok(W.worldDatas(back, bases).CPBL.players.some(p => p.id === g.id && p.bats));
  const next = O.completeOffseason(back, bases, {autoRelease: true}), nd = W.worldDatas(next, bases), s = W.userSeason(next);
  const p = rosterFor(s, nd.CPBL, next.teamId).find(p => p.id === g.id); assert.ok(p, 'signed by the user');
  assert.ok(next.legendsUsed.includes(g.id)); assert.ok(Math.abs(overall(p) - g.ovr) < 6);
  for (const id of W.LEAGUE_ORDER) assert.ok(!nd[id].players.some(p => isLegend(p) && next.leagues[id].ownership?.[p.id] === 'FA'), 'nobody is left in limbo');
  assert.equal(rookieEligible(recordsOf(next), {...p, birth_date: '2006-07-01'}, next.year), false);
  // Never cast in stories, not even when he is the only fit.
  const open = STORIES.filter(t => !t.followOnly);
  for (let i = 0; i < 400; i++) { s.rng = idHash('story' + i); const e = makeStory(s, nd.CPBL, open[i % open.length].id); if (e) assert.ok(!(e.participants || []).some(id => LEGEND_BY_ID[id])); }
  const again = W.restoreWorld(JSON.parse(W.packWorld(next, bases)), bases);
  assert.equal(W.worldDatas(again, bases).CPBL.players.find(q => q.id === g.id).name, g.name);
});
