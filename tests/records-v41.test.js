import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import * as W from '../dist/world.js?v=46';
import * as O from '../dist/offseason.js?v=46';
import * as R from '../dist/records.js?v=46';
import {resolveEvent, advanceSeason, contractAsk, makeSeason} from '../dist/engine.js?v=46';
import {achievements} from '../dist/career.js?v=46';

const raw = id => JSON.parse(fs.readFileSync(new URL(`../dist/data/roster_${id.toLowerCase()}.json`, import.meta.url), 'utf8'));
const bases = Object.fromEntries(W.LEAGUE_ORDER.map(id => [id, W.toWorldScale(id, raw(id))]));
const step = w => { const u = W.userSeason(w); if (u.event) resolveEvent(u, W.worldDatas(w, bases)[w.userLeague], u.event.choices.length - 1); return W.worldNextDay(w, W.worldDatas(w, bases)); };
function playRegular(w) { for (let i = 0; i < 200 && W.userSeason(w).phase === 'regular'; i++) step(w); return w; }

// One shared world season (NPB user, so MLB and NPB both split their awards by league).
const world = playRegular(W.makeWorld(bases, 'NPB', 'npb:t', 4141));
const atRegularEnd = structuredClone(world);

test('the regular season is recorded once, at its end, for every league', () => {
  const rec = world.records, year = world.year;
  assert.equal(rec.since, 2027);
  for (const lg of W.LEAGUE_ORDER) assert.ok(rec.awards[lg]?.[year], `${lg} awards`);
  const count = Object.values(rec.players).reduce((n, p) => n + p.seasons.length, 0);
  // Closing again (reload, same day rerun) changes nothing.
  for (const lg of W.LEAGUE_ORDER) assert.equal(R.closeRegularSeason(world, lg, W.worldDatas(world, bases)), null);
  const again = W.restoreWorld(JSON.parse(W.packWorld(world, bases)), bases);
  for (const lg of W.LEAGUE_ORDER) R.observeDay(again, lg, {phase: 'regular'}, W.worldDatas(again, bases));
  assert.equal(Object.values(again.records.players).reduce((n, p) => n + p.seasons.length, 0), count);
  assert.equal(Object.values(rec.players).reduce((n, p) => n + p.seasons.length, 0), count);
  // A row per player-season, stats stored as arrays in BAT_KEYS / PIT_KEYS order.
  const s = world.leagues.NPB, [pid, b] = Object.entries(s.batting).find(([, x]) => x.pa >= 100);
  const row = rec.players[pid].seasons.find(r => r.y === year);
  assert.deepEqual(row.b, R.BAT_KEYS.map(k => b[k] || 0));
});

test('postseason games never reach the records', () => {
  const w = structuredClone(atRegularEnd), before = JSON.stringify(w.records.players);
  for (let i = 0; i < 60 && W.userSeason(w).phase !== 'finished'; i++) step(w);
  W.finishWorld(w, W.worldDatas(w, bases));
  assert.equal(JSON.stringify(w.records.players), before);
  // Someone did play in October, so the season tables moved on without the records.
  const s = w.leagues.NPB, played = Object.entries(s.batting).find(([id, x]) => x.pa > (atRegularEnd.leagues.NPB.batting[id]?.pa || 0));
  assert.ok(played, 'postseason stats exist');
  assert.ok(w.records.champions.NPB[w.year], 'champion recorded');
});

test('awards are reproducible and follow the qualifiers; MLB and NPB split by league', () => {
  const rec = atRegularEnd.records, year = atRegularEnd.year, datas = W.worldDatas(atRegularEnd, bases);
  for (const lg of W.LEAGUE_ORDER) {
    const s = atRegularEnd.leagues[lg];
    const fresh = R.chooseAwards(rec, s, datas[lg], lg, year);
    const stored = {...rec.awards[lg][year]}; delete stored.core;
    assert.deepEqual(fresh, stored, `${lg} same seed, same awards`);
    // Batting title: needs 3.1 PA per team game.
    for (const t of fresh.titles.avg) {
      const b = s.batting[t.pid], g = s.teams[t.tm].w + s.teams[t.tm].l;
      assert.ok(b.pa >= Math.ceil(3.1 * g), 'qualified batting champion');
      for (const [id, x] of Object.entries(s.batting)) {
        const p = datas[lg].players.find(q => q.id === id), tm = p && (s.ownership?.[id] || p.team_id);
        if (!p || R.subOf(lg, tm) !== t.sub || !x.ab || x.h / x.ab <= b.h / b.ab) continue;
        assert.ok(x.pa < Math.ceil(3.1 * (s.teams[tm].w + s.teams[tm].l)), `${id} has a higher average only without enough PA`);
      }
    }
    for (const t of fresh.titles.era) assert.ok(s.pitching[t.pid].outs >= 3 * (s.teams[t.tm].w + s.teams[t.tm].l));
  }
  const mlb = rec.awards.MLB[year], npb = rec.awards.NPB[year];
  assert.deepEqual(mlb.mvp.map(x => x.sub).sort(), ['AL', 'NL']);
  assert.deepEqual(mlb.pitcher.map(x => x.sub).sort(), ['AL', 'NL']);
  assert.deepEqual(npb.mvp.map(x => x.sub).sort(), ['CL', 'PL']);
  assert.ok(npb.pitcher.length <= 1 && (npb.pitcher.length === 1) !== npb.pitcherVacant, 'one Sawamura Award or vacant');
  assert.equal(rec.awards.KBO[year].mvp.length, 1);
  assert.equal(rec.awards.KBO[year].pitcher.length, 0);
  // Central League best nine has no DH; Pacific League and the others do.
  const slots = lg => npb.best.find(b => b.sub === lg).slots.map(x => x.slot);
  assert.ok(!slots('CL').includes('DH') && slots('PL').includes('DH'));
  assert.equal(rec.awards.CPBL[year].best[0].slots.length, 10);
  // Award news for the user's league, a one-line MVP summary for the others.
  const news = atRegularEnd.leagues.NPB.news;
  assert.ok(news.some(n => n.title === `${year} 年度頒獎（遊戲模擬）` && n.lines?.length));
  assert.ok(news.some(n => n.title === `美國職棒 ${year} 年度 MVP`));
  assert.deepEqual(rec.notices.map(n => n.type), ['awards']);
  // Every winner carries the award on his record.
  for (const a of R.awardList(mlb)) assert.ok(rec.players[a.pid].awards.some(x => x.id === a.id && x.y === year));
});

test('the Sawamura Award can go unclaimed', () => {
  const s = structuredClone(atRegularEnd.leagues.NPB), data = W.worldDatas(atRegularEnd, bases).NPB;
  for (const q of Object.values(s.pitching)) q.w = Math.min(q.w, R.SAWAMURA.w - 1);
  const a = R.chooseAwards(atRegularEnd.records, s, data, 'NPB', s.year);
  assert.equal(a.pitcherVacant, true);
  assert.deepEqual(a.pitcher, []);
});

test('rookie of the year eligibility: generated rookies two years, real players by age and prior work', () => {
  const rec = R.emptyRecords(2027);
  assert.equal(R.rookieEligible(rec, {id: 'sim:1', simulated: true, rookieYear: 2030}, 2031), true);
  assert.equal(R.rookieEligible(rec, {id: 'sim:1', simulated: true, rookieYear: 2029}, 2031), false);
  assert.equal(R.rookieEligible(rec, {id: 'r', birth_date: '2004-05-01'}, 2027), true); // 23 in 2027
  assert.equal(R.rookieEligible(rec, {id: 'r', birth_date: '2003-05-01'}, 2027), false); // 24 in 2027
  const row = (ab, outs) => ({y: 2027, lg: 'MLB', tm: 'x', b: R.BAT_KEYS.map(k => k === 'ab' ? ab : 0), p: R.PIT_KEYS.map(k => k === 'outs' ? outs : 0), war: 0});
  rec.players.r = {seasons: [row(129, 0)], awards: []};
  assert.equal(R.rookieEligible(rec, {id: 'r', birth_date: '2005-01-01'}, 2028), true);
  rec.players.r.seasons = [row(130, 0)];
  assert.equal(R.rookieEligible(rec, {id: 'r', birth_date: '2005-01-01'}, 2028), false);
  rec.players.r.seasons = [row(0, 150)];
  assert.equal(R.rookieEligible(rec, {id: 'r', birth_date: '2005-01-01'}, 2028), false, '50 innings');
  rec.players.r.seasons = [row(0, 149)];
  assert.equal(R.rookieEligible(rec, {id: 'r', birth_date: '2005-01-01'}, 2028), true);
});

test('milestones post once, add up across seasons and follow players between leagues', () => {
  const w = structuredClone(atRegularEnd), rec = w.records, s = w.leagues.NPB, data = W.worldDatas(w, bases).NPB;
  s.phase = 'regular'; s.year = w.year + 1;
  const p = data.players.find(x => s.batting[x.id]?.hr >= 5), hr = s.batting[p.id].hr;
  // Earlier seasons in another league count toward the same career.
  rec.players[p.id].seasons.push({y: 2020, lg: 'MLB', tm: 'mlb:119', b: R.BAT_KEYS.map(k => k === 'hr' ? 100 - hr : 0), war: 0});
  s.batting = {[p.id]: {...s.batting[p.id]}}; s.pitching = {};
  const game = [{batters: [{id: p.id}], pitchers: []}], before = s.news.length;
  R.dailyRecords(w, s, data, game);
  const fresh = s.news.slice(0, s.news.length - before);
  assert.equal(fresh.filter(n => n.title.includes('第 100 轟')).length, 1);
  assert.match(fresh.find(n => n.title.includes('第 100 轟')).text, /2027 年起累計/);
  R.dailyRecords(w, s, data, game);
  assert.equal(s.news.filter(n => n.title.includes('第 100 轟')).length, 1, 'only once');
  assert.ok(rec.milestonesSent[p.id].includes('hr100'));
  assert.deepEqual(R.careerTotals(rec, p.id).bat.hr, 100);
});

test('team and league records: AVG and ERA need the qualifier', () => {
  const rec = R.emptyRecords(2027), bat = (pa, ab, h, hr) => R.BAT_KEYS.map(k => ({pa, ab, h, hr})[k] || 0);
  rec.players.a = {name: 'A', seasons: [{y: 2027, lg: 'CPBL', tm: 't1', b: bat(300, 270, 100, 30), qb: 1, war: 4}], awards: []};
  rec.players.b = {name: 'B', seasons: [{y: 2027, lg: 'CPBL', tm: 't1', b: bat(40, 36, 20, 2), war: 1}], awards: []};
  rec.players.c = {name: 'C', seasons: [{y: 2028, lg: 'CPBL', tm: 't2', b: bat(320, 290, 95, 40), qb: 1, war: 5}], awards: []};
  const avg = R.leaderboard(rec, {lg: 'CPBL', tm: 't1', kind: 'bat', stat: 'avg'});
  assert.deepEqual(avg.map(r => r.pid), ['a'], 'B hit .556 without enough PA');
  assert.deepEqual(R.leaderboard(rec, {lg: 'CPBL', kind: 'bat', stat: 'hr'}).map(r => r.pid), ['c', 'a', 'b']);
  assert.deepEqual(R.leaderboard(rec, {lg: 'CPBL', tm: 't1', kind: 'bat', stat: 'hr', scope: 'career'}).map(r => r.v), [30, 2]);
  const pit = (outs, er) => R.PIT_KEYS.map(k => ({outs, er, g: 10})[k] || 0);
  rec.players.d = {name: 'D', seasons: [{y: 2027, lg: 'CPBL', tm: 't1', p: pit(30, 0), pw: 1, war: 1}], awards: []};
  rec.players.e = {name: 'E', seasons: [{y: 2027, lg: 'CPBL', tm: 't1', p: pit(250, 60), qp: 1, pw: 2, war: 2}], awards: []};
  assert.deepEqual(R.leaderboard(rec, {lg: 'CPBL', kind: 'pit', stat: 'era'}).map(r => r.pid), ['e']);
  assert.equal(R.leaderboard(rec, {lg: 'CPBL', kind: 'pit', stat: 'era', scope: 'career'}).length, 0, 'career ERA needs 243 IP');
});

test('a retired number is not given to a new player', () => {
  const data = bases.CPBL, s = makeSeason(data, null, 5);
  s.phase = 'finished'; s.champion = data.teams[0].id;
  // Retire every number from 10 to 88 but one for the first club: its rookies must all get 89.
  const team = data.teams[0].id, numbers = Array.from({length: 79}, (_, i) => String(10 + i));
  const next = advanceSeason(s, data, {retiredNumbers: {[team]: numbers}});
  const fresh = next.offseason.newcomers.filter(n => n.teamId === team).map(n => next.playerPool.find(p => p.id === n.id));
  assert.ok(fresh.length >= 2);
  for (const p of fresh) assert.ok(!numbers.includes(p.jersey_number), p.jersey_number);
  // Without retired numbers the draw is unchanged (same random stream as v4.0).
  const plain = advanceSeason(s, data), again = advanceSeason(s, data, {});
  assert.deepEqual(plain.playerPool.map(p => p.jersey_number), again.playerPool.map(p => p.jersey_number));
});

test('retired-number decisions: the user decides, AI clubs retire on their own', () => {
  const w = structuredClone(atRegularEnd), rec = w.records, user = W.userSeason(w);
  const row = tm => ({y: 0, lg: 'NPB', tm, war: 3});
  const mk = (id, tm) => { rec.players[id] = {name: id, league: 'NPB', teamId: tm, seasons: [2027, 2028, 2029, 2030, 2031, 2032].map(y => ({...row(tm), y})), awards: [], retired: null}; };
  mk('star', w.teamId); mk('ai', 'npb:g'); mk('short', 'npb:g'); rec.players.short.seasons.pop();
  R.recordRetirements(w, 2032, [{id: 'star', name: 'Star', teamId: w.teamId, league: 'NPB', no: '18'}, {id: 'ai', name: 'Ai', teamId: 'npb:g', league: 'NPB', no: '55'}, {id: 'short', name: 'Short', teamId: 'npb:g', league: 'NPB', no: '1'}]);
  assert.equal(rec.players.star.retired, 2032);
  assert.deepEqual(rec.retiredNumbers['npb:g'].map(x => x.no), ['55'], 'five seasons is not enough');
  assert.equal(rec.pendingNumbers[0].pid, 'star');
  const cash = user.finance[w.teamId].cash, fans = user.fans?.sentiment ?? 50;
  const r = R.decideNumber(w, 'star', true, 0.3);
  assert.equal(r.ok, true);
  assert.equal(user.finance[w.teamId].cash, cash - r.cost);
  assert.equal(user.fans.sentiment, Math.min(100, fans + 4));
  assert.deepEqual(R.retiredNumbersOf(w, w.teamId), ['18']);
  assert.equal(rec.pendingNumbers.length, 0);
});

test('Hall of Fame: eligibility, 75% line, 5% drop, ten years on the ballot, three a year', () => {
  const w = {userLeague: 'KBO', leagues: {}, records: R.emptyRecords(2027, 'hof-test')}, rec = w.records;
  const mk = (id, war, retired, seasons = 8, awards = []) => { rec.players[id] = {name: id, league: 'KBO', teamId: 'kbo:LG', seasons: Array.from({length: seasons}, (_, i) => ({y: 2027 + i, lg: 'KBO', tm: 'kbo:LG', war: war / seasons})), awards, retired}; };
  for (let i = 0; i < 5; i++) mk('legend' + i, 70, 2034);
  mk('fresh', 70, 2035); mk('short', 70, 2033, 5); mk('scrub', 0, 2034); mk('borderline', 34, 2034);
  assert.equal(R.hofEligible(rec, 'fresh', 2035), false, 'must sit out one season');
  assert.equal(R.hofEligible(rec, 'short', 2035), false, 'needs six seasons');
  R.hallOfFameVote(w, 2035);
  const inducted = Object.entries(rec.players).filter(([, p]) => p.hof?.year === 2035).map(([id]) => id);
  assert.equal(inducted.length, 3, 'at most three a year');
  assert.ok(inducted.every(id => id.startsWith('legend')));
  assert.ok(rec.players.scrub.hofDropped, 'under 5% drops off');
  assert.equal(R.hallOfFameVote(w, 2035), null, 'one vote a year');
  for (let y = 2036; y < 2050; y++) R.hallOfFameVote(w, y);
  assert.equal(R.hofMembers(rec, 'KBO').filter(m => m.pid.startsWith('legend')).length, 5);
  const b = rec.players.borderline;
  assert.ok(b.hof || b.hofDropped, 'resolved within ten years');
  if (!b.hof) assert.ok(b.hofDropped <= 2044);
  assert.ok(!rec.hofBallot.KBO.some(x => x.years > R.HOF_MAX_YEARS));
});

test('award bonus on contract asks, honors synced; homegrown MVP unlocks 培養 MVP', () => {
  const w = structuredClone(atRegularEnd), s = W.userSeason(w), data = W.worldDatas(w, bases).NPB;
  const mvp = w.records.awards.NPB[w.year].mvp[0].pid, p = data.players.find(x => x.id === mvp);
  assert.ok(s.honors[mvp]?.some(a => a.id === 'mvp'));
  const withAward = contractAsk(s, p, 'NPB').ask; delete s.honors[mvp];
  const plain = contractAsk(s, p, 'NPB').ask;
  assert.ok(withAward > plain && withAward <= Math.round(plain * 1.1 / 10000) * 10000 + 10000);
  const gm = {seasons: [{year: 2027, league: 'NPB', w: 50, l: 31, awards: [{id: 'mvp', homegrown: false}]}, {year: 2028, league: 'NPB', w: 50, l: 31, awards: [{id: 'mvp', homegrown: true}]}]};
  assert.equal(achievements(gm).find(a => a.id === 'developedMvp')?.year, 2028);
});

test('older saves get empty records from the next data point; export and import keep them', () => {
  const old = JSON.parse(W.packWorld(atRegularEnd, bases)); delete old.records;
  const restored = W.restoreWorld(old, bases);
  assert.equal(restored.records.since, restored.year + 1, 'season already past the regular season');
  assert.deepEqual(restored.records.players, {});
  const mid = W.makeWorld(bases, 'CPBL', 'cpbl:AAA', 3); for (let i = 0; i < 3; i++) step(mid);
  const oldMid = JSON.parse(W.packWorld(mid, bases)); delete oldMid.records;
  assert.equal(W.restoreWorld(oldMid, bases).records.since, mid.year);
  const round = W.restoreWorld(JSON.parse(W.packWorld(atRegularEnd, bases)), bases);
  assert.deepEqual(round.records, atRegularEnd.records);
});

test('offseason: Hall of Fame vote, retirements recorded, and ten seasons of records stay under 1.5 MB compressed', () => {
  const w = structuredClone(atRegularEnd);
  W.finishWorld(w, W.worldDatas(w, bases));
  const off = O.startOffseason(w, bases);
  assert.ok(off.records.hofYears.includes(w.year));
  const next = O.completeOffseason(off, bases, {autoRelease: true});
  const retired = Object.values(next.records.players).filter(p => p.retired === w.year);
  assert.ok(retired.length > 0, 'retirements recorded');
  assert.ok(next.records.awards.NPB[w.year]);
  // Size: this season's records repeated as ten years (players turning over each year) on top of a finished season.
  const big = structuredClone(w), rec = big.records, base = Object.entries(rec.players);
  for (let k = 1; k < 10; k++) for (const [pid, pr] of base) {
    const id = k % 3 === 0 ? `${pid}#${k}` : pid, target = rec.players[id] ??= {...pr, seasons: [], awards: []};
    target.seasons.push(...pr.seasons.map(r => ({...r, y: r.y + k})));
  }
  for (const lg of W.LEAGUE_ORDER) for (let k = 1; k < 10; k++) rec.awards[lg][w.year + k] = rec.awards[lg][w.year];
  const gz = zlib.gzipSync(W.packWorld(big, bases)).length;
  assert.ok(gz < 1.5 * 1024 * 1024, `${Math.round(gz / 1024)} KB`);
});
