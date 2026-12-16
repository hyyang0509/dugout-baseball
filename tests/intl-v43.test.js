import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as W from '../dist/world.js?v=50';
import * as O from '../dist/offseason.js?v=50';
import * as I from '../dist/intl.js?v=50';
import {resolveEvent, simulateGame} from '../dist/engine.js?v=50';
import {achievements, careerOf} from '../dist/career.js?v=50';

const raw = id => JSON.parse(fs.readFileSync(new URL(`../dist/data/roster_${id.toLowerCase()}.json`, import.meta.url), 'utf8'));
const bases = Object.fromEntries(W.LEAGUE_ORDER.map(id => [id, W.toWorldScale(id, raw(id))]));
const step = w => { const u = W.userSeason(w); if (u.event) resolveEvent(u, W.worldDatas(w, bases)[w.userLeague], u.event.choices.length - 1); return W.worldNextDay(w, W.worldDatas(w, bases)); };
function playAll(w) { for (let i = 0; i < 400 && W.userSeason(w).phase !== 'finished'; i++) step(w); return w; }

// One finished season with an NPB club.
const finished = playAll(W.makeWorld(bases, 'NPB', 'npb:t', 4343));
const opened = O.startOffseason(finished, bases);
const done = O.completeOffseason(opened, bases, {autoRelease: true});
// Everything a game could touch in the real leagues (news, fans and the GM log aside).
const realState = w => JSON.stringify(W.LEAGUE_ORDER.map(id => { const s = w.leagues[id]; return [s.teams, s.condition, s.batting, s.pitching, s.ownership, s.finance, s.history, s.playoffs, s.champion, s.rng]; }));

test('sandbox games never touch the real leagues, and every club fields a legal nine with DH', () => {
  const w = structuredClone(finished), datas = W.worldDatas(w, bases), before = realState(w);
  for (const [a, b] of [[{lg: 'MLB', id: 'mlb:119'}, {lg: 'CPBL', id: 'cpbl:ACN'}], [{lg: 'NPB', id: 'npb:t'}, {lg: 'KBO', id: 'kbo:HT'}]]) {
    const sb = I.makeSandbox(w, datas, [a, b], 77);
    const g = simulateGame(sb.s, sb.data, a.id, b.id, {postseason: true});
    for (const [side, id] of [[0, a.id], [1, b.id]]) {
      assert.equal(new Set(g.lineups[side]).size, 9);
      const pos = Object.values(sb.s.teams[id].fielding).sort();
      assert.deepEqual(pos, ['1B', '2B', '3B', 'C', 'CF', 'DH', 'LF', 'RF', 'SS'], `${id} covers every position`);
    }
  }
  assert.equal(realState(w), before);
  // The whole Asia Series as well.
  const x = structuredClone(finished); delete x.records?.intl;
  const before2 = realState(x);
  I.playAsiaSeries(x, W.worldDatas(x, bases));
  assert.equal(realState(x), before2);
});

test('Asia Series: the three Asian champions, a round robin, a final between the top two, host rotation', () => {
  const a = I.intlOf(opened).asia.at(-1);
  assert.equal(a.y, finished.year);
  assert.deepEqual(a.teams.map(t => t.lg), ['NPB', 'KBO', 'CPBL']);
  for (const t of a.teams) assert.equal(t.id, opened.leagues[t.lg].champion);
  assert.equal(a.host, I.asiaHost(a.y));
  assert.deepEqual([I.asiaHost(2027), I.asiaHost(2028), I.asiaHost(2029)].sort(), ['CPBL', 'KBO', 'NPB']);
  const round = a.games.filter(g => g.stage === 'round'), final = a.games.filter(g => g.stage === 'final');
  assert.equal(round.length, 3); assert.equal(final.length, 1);
  const pairs = round.map(g => [g.away, g.home].sort().join('|'));
  assert.equal(new Set(pairs).size, 3, 'every pairing once');
  const hostId = a.teams.find(t => t.lg === a.host).id;
  for (const g of round) if (g.away === hostId || g.home === hostId) assert.equal(g.home, hostId, 'the host is at home');
  assert.equal(a.table.reduce((n, r) => n + r.w, 0), 3); assert.equal(a.table.reduce((n, r) => n + r.l, 0), 3);
  assert.deepEqual([final[0].away, final[0].home].sort(), [a.table[0].id, a.table[1].id].sort());
  assert.equal(final[0].home, a.table[0].id);
  assert.equal(a.champion, final[0].winner);
  assert.equal(new Set([a.champion, a.runnerUp, a.third]).size, 3);
  if (a.mvp) assert.equal(a.mvp.tm, a.champion);
  assert.ok(W.userSeason(opened).news.some(n => n.title.includes('亞洲職棒大賽') && n.title.includes('遊戲模擬')));
});

test('Asia Series and exhibitions are reproducible and played once a year', () => {
  const x = structuredClone(finished), y = structuredClone(finished);
  delete x.records?.intl; delete y.records?.intl;
  const a = I.playAsiaSeries(x, W.worldDatas(x, bases)), b = I.playAsiaSeries(y, W.worldDatas(y, bases));
  assert.deepEqual(a, b);
  assert.equal(I.playAsiaSeries(x, W.worldDatas(x, bases)), null, 'not twice in one year');
  const again = O.completeOffseason(opened, bases, {autoRelease: true});
  assert.deepEqual(I.intlOf(again).exhibitions, I.intlOf(done).exhibitions);
  assert.equal(I.playExhibitions(again, W.worldDatas(again, bases)), null, 'not twice in one year');
});

test('exhibitions: one friendly club from each other league, nothing counts', () => {
  const u = W.userSeason(done), x = u.exhibition, sum = I.intlOf(done).exhibitions.at(-1);
  assert.equal(x.year, u.year); assert.equal(sum.y, u.year);
  assert.equal(x.games.length, 3);
  const opp = x.games.map(g => x.teams[g.away === done.teamId ? g.home : g.away].lg).sort();
  assert.deepEqual(opp, ['CPBL', 'KBO', 'MLB']);
  for (const id of W.LEAGUE_ORDER) {
    const s = done.leagues[id];
    assert.ok(Object.values(s.teams).every(t => t.w === 0 && t.l === 0 && t.rs === 0 && t.ra === 0), `${id} standings untouched`);
    assert.equal(Object.keys(s.batting).length, 0); assert.equal(Object.keys(s.pitching).length, 0);
    assert.equal(s.history.length, 0);
  }
  const total = Object.values(sum.matrix).reduce((n, row) => n + Object.values(row).reduce((a, b) => a + b, 0), 0);
  assert.equal(total, sum.played);
  assert.ok(sum.played >= 60, 'most clubs play');
  assert.equal(sum.mine.length, 3);
  assert.ok(u.news.some(n => n.title.includes('開季前交流賽') && n.text.includes('不計戰績')));
});

test('user club in the Asia Series: notice, fans, GM log, prize in the new season and the 亞洲之王 achievement', () => {
  const x = structuredClone(finished);
  // Fans and the GM log come from front.js hooks, which these tests do not load: set them up by hand.
  x.leagues.NPB.fans = {sentiment: 50, posts: [], seq: 0};
  x.leagues.NPB.gm = {history: [{year: x.year, teamId: x.teamId, team: '阪神虎', w: 50, l: 31, champion: false}], titles: []};
  const fans = 50;
  // Other leagues finish inside startOffseason; NPB is already over, so its champion can be set now.
  x.leagues.NPB.champion = x.teamId;
  const o = O.startOffseason(x, bases), a = I.intlOf(o).asia.at(-1), place = I.asiaPlace(a, x.teamId);
  assert.ok(place >= 1 && place <= 3);
  assert.ok(o.records.notices.some(n => n.type === 'asia' && n.year === x.year));
  assert.equal(o.leagues.NPB.fans.sentiment, Math.min(100, fans + I.ASIA_FANS[place]));
  assert.equal(o.leagues.NPB.gm.history.find(h => h.year === x.year).asia, place);
  // Force a title to check the prize: it is added after the board's grant, as the club's own money.
  const won = structuredClone(o), base = structuredClone(o), ia = I.intlOf(won).asia.at(-1);
  ia.champion = won.teamId; ia.prize = I.asiaPrize('NPB');
  I.intlOf(base).asia.at(-1).champion = 'nobody';
  const nw = O.completeOffseason(won, bases, {autoRelease: true}), nb = O.completeOffseason(base, bases, {autoRelease: true});
  const fw = nw.leagues.NPB.finance[won.teamId], fb = nb.leagues.NPB.finance[won.teamId];
  assert.equal(fw.cash - fb.cash, ia.prize);
  assert.ok(fw.ledger.some(e => e.type === 'prize' && e.net === ia.prize && e.label.includes('亞洲職棒大賽')));
  assert.equal(I.asiaPrize('NPB'), 3600000); assert.equal(I.asiaPrize('CPBL'), 960000);
  // Achievement from the GM log.
  const career = careerOf({gm: {name: 'T'}, userLeague: 'NPB', createdAt: 'x'}, [{year: 2027, league: 'NPB', teamId: 'npb:t', team: '阪神虎', w: 50, l: 31, champion: true, asia: 1}]);
  assert.ok(achievements(career).some(e => e.id === 'asiaKing'));
  const lost = careerOf({gm: {name: 'T'}, userLeague: 'NPB', createdAt: 'x'}, [{year: 2027, league: 'NPB', teamId: 'npb:t', team: '阪神虎', w: 50, l: 31, champion: true, asia: 2}]);
  assert.ok(!achievements(lost).some(e => e.id === 'asiaKing'));
});

test('MLB clubs and older saves: no Asia Series notice for MLB users; saves without records get an empty store', () => {
  const x = structuredClone(finished);
  x.userLeague = 'MLB'; x.teamId = 'mlb:119';
  delete x.records.intl;
  I.playAsiaSeries(x, W.worldDatas(x, bases));
  assert.ok(!x.records.notices.some(n => n.type === 'asia'));
  const old = structuredClone(finished); delete old.records;
  assert.deepEqual(I.intlOf(old), {asia: [], exhibitions: []});
  // A save already in the offseason when it was upgraded skips this year's series.
  const mid = structuredClone(opened); delete mid.records.intl;
  assert.equal(I.intlOf(O.startOffseason(mid, bases)).asia.length, 0);
});
