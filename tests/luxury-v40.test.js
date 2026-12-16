import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as W from '../dist/world.js?v=48';
import * as O from '../dist/offseason.js?v=48';
import {resolveEvent, luxuryLine, luxuryTax, payroll, teamOf, LUXURY_MARGIN, AI_DEADLINE_WINDOW, tradeDeadline} from '../dist/engine.js?v=48';

const raw = id => JSON.parse(fs.readFileSync(new URL(`../dist/data/roster_${id.toLowerCase()}.json`, import.meta.url), 'utf8'));
const bases = Object.fromEntries(W.LEAGUE_ORDER.map(id => [id, W.toWorldScale(id, raw(id))]));

test('luxury tax: rates grow in consecutive years; the line is the median payroll x margin', () => {
  assert.equal(luxuryTax(0, 1), 0);
  assert.equal(luxuryTax(10_000_000, 1), 3_000_000);
  assert.equal(luxuryTax(10_000_000, 2), 5_000_000);
  assert.equal(luxuryTax(10_000_000, 5), 5_000_000);
  const w = W.makeWorld(bases, 'MLB', 'mlb:147', 3), s = w.leagues.MLB, data = W.worldDatas(w, bases).MLB;
  const pays = data.teams.map(t => payroll(s, data, t.id)).sort((a, b) => a - b);
  const mid = (pays[14] + pays[15]) / 2;
  assert.ok(Math.abs(luxuryLine(s, data) - mid * LUXURY_MARGIN) <= 100000);
});

test('one season: AI clubs trade at the deadline; offseason bids respect the payroll cap; the tax is charged', () => {
  const w = W.makeWorld(bases, 'KBO', bases.KBO.teams[0].id, 11);
  let deadlineAI = 0;
  while (W.userSeason(w).phase !== 'finished') {
    const u = W.userSeason(w);
    if (u.event) resolveEvent(u, W.worldDatas(w, bases).KBO, 0);
    W.worldNextDay(w, W.worldDatas(w, bases));
  }
  for (const id of W.LEAGUE_ORDER) {
    const s = w.leagues[id], line = tradeDeadline(s);
    deadlineAI += (s.tradeLog || []).filter(t => t.fromTeam !== w.teamId && t.targetTeam !== w.teamId && t.day >= line - AI_DEADLINE_WINDOW && t.day < line).length;
  }
  assert.ok(deadlineAI >= 2, `AI deadline trades across the world: ${deadlineAI}`);

  const o = O.startOffseason(w, bases), datas = W.worldDatas(o, bases), L = o.userLeague;
  const line = o.offseason.luxury[L];
  assert.ok(line > 0);
  assert.equal(O.luxuryLineOf(o, datas, L), line);
  // Make the club's continuing deals expensive enough that any bid breaks the cap.
  const s = W.userSeason(o), mine = datas[L].players.filter(p => teamOf(s, p) === o.teamId && (s.contracts[p.id] ?? 1) > 1);
  assert.ok(mine.length > 5);
  for (const p of mine) s.salaries[p.id] = Math.ceil(line * O.BID_PAYROLL_LIMIT / mine.length) + 10000;
  assert.ok(O.nextPayroll(o, datas) > line * O.BID_PAYROLL_LIMIT);
  const target = o.offseason.freeAgents.find(r => !r.posting && (r.origin === 'KOR' || r.league === 'KBO'));
  const r = O.bidStatus(o, datas, target.id, {bonus: 0, years: 1});
  assert.equal(r.ok, false);
  assert.match(r.reason, /豪華稅門檻/);

  const cashBefore = s.finance[o.teamId].cash;
  const n = O.completeOffseason(o, bases, {autoRelease: true}), f = W.userSeason(n).finance[n.teamId];
  assert.equal(f.taxStreak, 1);
  assert.ok(f.luxuryTax > 0);
  assert.equal(f.ledger[0].type, 'tax');
  assert.ok(f.cash < cashBefore + 20000000 * 0.15, 'the board no longer pays wages above the line');
  const market = W.userSeason(n).offseason.market;
  assert.equal(market.luxury.mine.teamId, n.teamId);
  assert.ok(W.userSeason(n).news.some(x => /豪華稅/.test(x.title)));
  // AI clubs stay near the line: nobody but the user is far over it.
  const nd = W.worldDatas(n, bases);
  for (const id of W.LEAGUE_ORDER) {
    const next = n.leagues[id], lineNext = next.finance[nd[id].teams[0].id].luxuryLine;
    for (const t of nd[id].teams) if (t.id !== n.teamId) assert.ok(payroll(next, nd[id], t.id) <= lineNext * 1.6, `${t.zh} payroll`);
  }
});

test('AI signing bonus ranges follow club strategy', () => {
  assert.ok(O.AI_BONUS.contender[1] > 1 && O.AI_BONUS.contender[0] > O.AI_BONUS.rebuilding[1] - 0.1);
  assert.ok(O.AI_BONUS.rebuilding[1] < O.AI_BONUS.balanced[1] && O.AI_BONUS.balanced[1] < O.AI_BONUS.contender[1]);
});
