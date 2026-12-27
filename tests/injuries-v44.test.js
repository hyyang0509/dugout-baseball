// v4.4: season length (full or half) and injuries from playing.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as W from '../dist/world.js?v=52';
import * as E from '../dist/engine.js?v=52';
import {sawamuraLine, careerTotals, hofScore, emptyRecords} from '../dist/records.js?v=52';

const raw = id => JSON.parse(fs.readFileSync(new URL(`../dist/data/roster_${id.toLowerCase()}.json`, import.meta.url), 'utf8'));
const bases = Object.fromEntries(W.LEAGUE_ORDER.map(id => [id, W.toWorldScale(id, raw(id))]));

test('full schedules have the real length, one game a day and balanced home games', () => {
  for (const lg of W.LEAGUE_ORDER) {
    const ids = bases[lg].teams.map(t => t.id), days = E.gamesFor(lg, 'full'), sch = E.makeSchedule(ids, days), home = {}, pairs = {};
    assert.equal(days, {MLB: 162, NPB: 143, KBO: 144, CPBL: 120}[lg]);
    assert.equal(sch.length, days);
    for (const day of sch) {
      assert.equal(new Set(day.flat()).size, ids.length);
      for (const [a, h] of day) { home[h] = (home[h] || 0) + 1; const k = [a, h].sort().join(); pairs[k] = (pairs[k] || 0) + 1; }
    }
    for (const id of ids) assert.ok(Math.abs(home[id] - days / 2) <= .5, `${lg} ${id}: ${home[id]} home games`);
    assert.equal(Object.keys(pairs).length, ids.length * (ids.length - 1) / 2);
    assert.ok(Math.max(...Object.values(pairs)) - Math.min(...Object.values(pairs)) <= 1);
  }
});

for (const mode of ['full', 'half']) test(`${mode} season: 8-12 injuries per club, weeks as designed, legal clubs, gate income on the same scale`, () => {
  let total = 0, clubs = 0; const grades = {minor: 0, moderate: 0, season: 0};
  for (const lg of ['CPBL', 'KBO', 'NPB']) {
    const data = bases[lg], s = E.makeSeason(data, data.teams[0].id, 404, E.gamesFor(lg, mode)), wk = E.weekGames(s), prev = {};
    while (s.phase === 'regular') {
      s.event = null; E.nextDay(s, data);
      for (const p of data.players) {
        const c = s.condition[p.id], n = c.injury || 0;
        if (n > (prev[p.id] || 0) && c.injuryName) {
          total++; const w = n / wk;
          if (E.isSeasonEnding(c)) { grades.season++; assert.equal(E.injuryText(s, c), '整季報銷'); }
          else if (w < 3) { grades.minor++; assert.ok(w > .8 && w < 2.3, `minor ${w}`); }
          else { grades.moderate++; assert.ok(w > 3.7 && w < 8.3, `moderate ${w}`); }
        }
        prev[p.id] = n;
      }
    }
    for (const t of data.teams) { const c = s.teams[t.id]; assert.equal(c.w + c.l, E.gamesFor(lg, mode)); assert.equal(new Set(Object.values(c.fielding)).size, 9); }
    clubs += data.teams.length;
  }
  const per = total / clubs;
  assert.ok(per >= 8 && per <= 12, `${per.toFixed(1)} injuries per club`);
  assert.ok(grades.minor > grades.moderate && grades.moderate > grades.season && grades.season > 0, JSON.stringify(grades));
});

test('gate income over a season does not depend on its length', () => {
  const data = bases.CPBL, sum = mode => {
    const s = E.makeSeason(data, null, 9, E.gamesFor('CPBL', mode)); s.aiOnly = true;
    while (s.phase === 'regular') { s.event = null; E.nextDay(s, data); }
    return Object.values(s.finance).reduce((a, f) => a + f.income - f.operatingCost, 0);
  };
  const ratio = sum('full') / sum('half'); assert.ok(ratio > .93 && ratio < 1.07, `ratio ${ratio}`);
});

test('risk grows with age, fatigue, workload and catching', () => {
  const data = bases.MLB, s = E.makeSeason(data, null, 3), p = data.players.find(x => E.hasBat(x) && E.playerAge(s, x) === 28);
  const base = E.injuryRisk(s, p, {pos: '1B'});
  assert.ok(E.injuryRisk(s, p, {pos: 'C'}) > base); assert.ok(E.injuryRisk(s, p, {pos: 'DH'}) < base);
  s.condition[p.id].energy = 20; assert.ok(E.injuryRisk(s, p, {pos: '1B'}) > base); s.condition[p.id].energy = 100;
  assert.ok(E.injuryRisk(s, {...p, birth_date: '1988-01-01'}, {pos: '1B'}) > base);
  assert.ok(E.injuryRisk(s, p, {pitches: 110, starter: true}) > E.injuryRisk(s, p, {pitches: 70, starter: true}));
});

test('a serious injury to the user club stops the day once and resolves', () => {
  const data = bases.CPBL, s = E.makeSeason(data, data.teams[0].id, 12, 120); let seen = 0;
  while (s.phase === 'regular') {
    E.nextDay(s, data);
    if (s.event?.type === 'injury' && s.event.grade) { seen++; const id = s.event.player, left = s.condition[id].injury; assert.ok(left > 0); assert.match(s.event.text, /遊戲模擬/); E.resolveEvent(s, data, 0); assert.equal(s.condition[id].injury, left); assert.equal(s.event, null); }
    else s.event = null;
  }
  assert.ok(seen > 0);
});

test('worlds keep the chosen length across a new season; older saves finish this season first', () => {
  const w = W.makeWorld(bases, 'CPBL', 'cpbl:ACN', 5, {seasonMode: 'full'});
  for (const lg of W.LEAGUE_ORDER) assert.equal(w.leagues[lg].schedule.length, E.REAL_GAMES[lg]);
  const old = W.makeWorld(bases, 'CPBL', 'cpbl:ACN', 5); delete old.seasonMode;
  const back = W.restoreWorld(JSON.parse(W.packWorld(old, bases)), bases);
  assert.equal(back.seasonMode, 'full'); assert.equal(back.leagues.CPBL.schedule.length, 81);
  assert.ok(back.leagues.CPBL.news.some(n => n.title === '下一季起改打完整球季'));
  const again = W.restoreWorld(JSON.parse(W.packWorld(back, bases)), bases);
  assert.equal(again.leagues.CPBL.news.filter(n => n.title === '下一季起改打完整球季').length, 1);
});

test('award and Hall of Fame lines follow the season length', () => {
  const s = n => ({schedule: Array(n).fill([])});
  assert.deepEqual(sawamuraLine(s(81)), {gs: 12, w: 5, era: 2.8});
  assert.deepEqual(sawamuraLine(s(143)), {gs: 22, w: 9, era: 2.8});
  const rec = emptyRecords(2027, 'x'), row = {y: 2027, lg: 'MLB', tm: 'mlb:119'};
  rec.players.a = {seasons: [{...row, war: 4}], awards: []}; rec.players.b = {seasons: [{...row, war: 8, sg: 162}], awards: []};
  assert.equal(careerTotals(rec, 'b').war, 8); assert.equal(hofScore(rec, 'a'), hofScore(rec, 'b'));
});
