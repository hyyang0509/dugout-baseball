import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as W from '../dist/world.js?v=48';
import * as O from '../dist/offseason.js?v=48';
import * as D from '../dist/draft.js?v=48';
import * as R from '../dist/records.js?v=48';
import {resolveEvent, advanceSeason, teamOf, makeStory, rosterFor, playerAge} from '../dist/engine.js?v=48';
import {achievements} from '../dist/career.js?v=48';

const raw = id => JSON.parse(fs.readFileSync(new URL(`../dist/data/roster_${id.toLowerCase()}.json`, import.meta.url), 'utf8'));
const bases = Object.fromEntries(W.LEAGUE_ORDER.map(id => [id, W.toWorldScale(id, raw(id))]));
const step = w => { const u = W.userSeason(w); if (u.event) resolveEvent(u, W.worldDatas(w, bases)[w.userLeague], u.event.choices.length - 1); return W.worldNextDay(w, W.worldDatas(w, bases)); };
function playAll(w) { for (let i = 0; i < 400 && W.userSeason(w).phase !== 'finished'; i++) step(w); return w; }

// One finished world season with an NPB user club (NPB clubs start at 68–70 players, close to the limit).
const finished = playAll(W.makeWorld(bases, 'NPB', 'npb:t', 4242));
const opened = O.startOffseason(finished, bases);
const realNames = new Set(W.LEAGUE_ORDER.flatMap(id => bases[id].players.map(p => p.name.replace(/（.*）$|\*$/, ''))));
const ageOf = (d, p) => d.year - Number(p.birth_date.slice(0, 4));

test('draft classes: size, sources and ages, a potential distribution with a head and a tail, fictional names', () => {
  const d = opened.offseason.draft, datas = W.worldDatas(opened, bases);
  assert.equal(d.year, finished.year + 1);
  const all = [];
  for (const lg of W.LEAGUE_ORDER) {
    const L = d.leagues[lg], teams = datas[lg].teams.length;
    assert.equal(L.rounds, D.DRAFT_ROUNDS[lg]);
    assert.equal(L.pool.length, Math.round(teams * L.rounds * D.CLASS_FACTOR), `${lg} class size`);
    for (const p of L.pool) {
      const age = ageOf(d, p);
      if (p.draftSource === 'hs') assert.equal(age, 18);
      else if (p.draftSource === 'col') assert.ok(age === 21 || age === 22);
      else { assert.equal(p.draftSource, 'pro'); assert.ok(age === 23 || age === 24); assert.ok(D.DRAFT_SOURCE[lg].pro > 0, `${lg} has no 社會人`); }
      assert.ok(['early', 'normal', 'late'].includes(p.bloom));
      assert.ok(p.name.endsWith('*') && !p.name.includes('（') && p.simulated);
      assert.ok(!realNames.has(p.name.replace(/（.*）$|\*$/, '')), 'never a real player name');
      assert.equal(p.rookieYear, d.year);
      assert.ok(p.draftPot >= 40 && p.draftPot <= 70);
    }
    const hs = L.pool.filter(p => p.draftSource === 'hs').length / L.pool.length;
    assert.ok(Math.abs(hs - D.DRAFT_SOURCE[lg].hs) < .2, `${lg} 高中 share ${hs}`);
    all.push(...L.pool);
  }
  const star = all.filter(p => p.draftPot >= 62).length / all.length, good = all.filter(p => p.draftPot >= 54 && p.draftPot < 62).length / all.length;
  assert.ok(star > 0 && star < .08, `stars ${star}`);
  assert.ok(good > .07 && good < .26, `54–61 ${good}`);
  assert.ok(all.filter(p => p.draftPot < 54).length / all.length > .7);
  // Most of a real class never becomes an average regular (league-scale 50).
  const regular = all.filter(p => p.draftPot >= 50).length / all.length;
  assert.ok(regular > .25 && regular < .5, `regular-or-better share ${regular}`);
  const pitchers = all.filter(p => p.ratings.stuff != null).length / all.length;
  assert.ok(pitchers > .38 && pitchers < .62, `pitchers ${pitchers}`);
});

test('draft order: worst record first, MLB merged, every round the same; the same seed gives the same draft', () => {
  const d = opened.offseason.draft;
  for (const lg of W.LEAGUE_ORDER) {
    const s = opened.leagues[lg], L = d.leagues[lg], pct = id => s.teams[id].w / Math.max(1, s.teams[id].w + s.teams[id].l);
    assert.equal(L.order.length, Object.keys(s.teams).length, `${lg}: all clubs (both MLB leagues together)`);
    for (let i = 1; i < L.order.length; i++) assert.ok(pct(L.order[i - 1]) <= pct(L.order[i]), `${lg} order`);
    for (const x of L.picks) assert.equal(x.teamId, L.order[(x.overall - 1) % L.order.length]);
  }
  const again = O.startOffseason(finished, bases).offseason.draft;
  assert.equal(JSON.stringify(again), JSON.stringify(d));
});

test('scouting reports: errors are fixed per prospect, scouting narrows them, free reports then paid, at most 20', () => {
  const w = structuredClone(opened), d = w.offseason.draft, L = d.leagues[w.userLeague];
  const p = L.pool[0], first = D.prospectReport(d, p);
  assert.deepEqual(D.prospectReport(d, p), first, 'the same report every time');
  for (const q of L.pool) assert.ok(Math.abs(D.prospectReport(d, q).pot - q.draftPot) <= 16);
  const f = W.userSeason(w).finance[w.teamId], cash = f.cash, free = D.freeReports(w);
  assert.equal(free, D.FREE_REPORTS + (W.userSeason(w).assistant ? D.ASSISTANT_REPORTS : 0));
  for (let i = 0; i < free; i++) assert.equal(D.scoutProspect(w, L.pool[i].id).cost, 0);
  assert.equal(f.cash, cash, 'free reports cost nothing');
  const paid = D.scoutProspect(w, L.pool[free].id);
  assert.ok(paid.ok && paid.cost === D.reportCost(w) && paid.cost > 0);
  assert.equal(f.cash, cash - paid.cost);
  assert.equal(f.ledger[0].type, 'scouting');
  assert.equal(D.scoutProspect(w, L.pool[0].id).ok, false, 'no second report');
  for (let i = free + 1; i < D.MAX_REPORTS; i++) assert.ok(D.scoutProspect(w, L.pool[i].id).ok);
  assert.equal(D.scoutProspect(w, L.pool[D.MAX_REPORTS].id).ok, false, 'at most 20 a year');
  for (const q of L.pool.slice(0, D.MAX_REPORTS)) {
    const r = D.prospectReport(d, q);
    assert.ok(r.scouted && Math.abs(r.pot - q.draftPot) <= 3 && Math.abs(r.ovr - D.prospectReport({scouted: {}}, q).ovr) <= 8);
    assert.ok(r.note.length > 4, 'a scout note');
  }
  // Rare misreads: an "A" whose real potential is under 50, a "D" who is really 58+. Possible, but rare.
  const fake = (i, pot) => ({...p, id: `draft:test:${i}`, draftPot: pot});
  const n = 4000, overA = Array.from({length: n}, (_, i) => D.prospectReport({scouted: {}}, fake(i, 49))).filter(r => r.grade === 'A').length;
  const underD = Array.from({length: n}, (_, i) => D.prospectReport({scouted: {}}, fake(i, 58))).filter(r => r.grade === 'D').length;
  assert.ok(overA > 0 && overA / n < .04, `A but 49: ${overA}`);
  assert.ok(underD > 0 && underD / n < .04, `D but 58: ${underD}`);
  assert.equal(Array.from({length: n}, (_, i) => fake(i, 49)).filter(q => D.prospectReport({scouted: {[q.id]: true}}, q).grade === 'A').length, 0, 'a scout never misses that badly');
});

test('picks: AI clubs never take a drafted player; the user can pick, ask the assistant, or finish from the wishlist', () => {
  const w = structuredClone(opened), d = w.offseason.draft, lg = w.userLeague, L = d.leagues[lg];
  for (const x of W.LEAGUE_ORDER.filter(id => id !== lg)) assert.ok(D.draftDone(d.leagues[x]), `${x} drafted at once`);
  assert.ok(D.userOnClock(w), 'the user league stops at the user');
  assert.throws(() => D.draftPlayer(w, bases, L.picks[0]?.pid || 'nobody'), /選走|找不到|候選/);
  const want = D.available(L).slice(-3).map(p => p.id);
  for (const id of want) assert.ok(D.setWish(w, id).ok);
  const first = D.available(L)[0];
  D.draftPlayer(w, bases, first.id);
  assert.equal(L.picks.find(x => x.pid === first.id).teamId, w.teamId);
  if (D.userOnClock(w)) { const p = D.assistantPick(w, bases); assert.equal(L.picks.find(x => x.pid === p.id).how, 'assistant'); }
  D.autoDraft(w, bases);
  assert.ok(D.draftDone(L));
  const ids = L.picks.map(x => x.pid);
  assert.equal(new Set(ids).size, ids.length, 'nobody is drafted twice');
  const mine = L.picks.filter(x => x.teamId === w.teamId);
  assert.equal(mine.length, L.rounds);
  assert.ok(mine.some(x => x.how === 'list') || want.every(id => L.picks.find(x => x.pid === id)?.teamId !== w.teamId), 'wishlist used when available');
  const news = W.userSeason(w).news.find(n => /選秀會結束/.test(n.title));
  assert.ok(news && news.lines.some(l => /本隊指名/.test(l.text)), 'one news item with the first round and every user pick');
});

// One completed offseason, shared by the next tests (the auto path releases what the limit requires).
const done = O.completeOffseason(opened, bases, {autoRelease: true});

test('signing: bonuses come out of cash and appear in the books; draftees sign at the league minimum', () => {
  const s = W.userSeason(done), f = s.finance[done.teamId], d = opened.offseason.draft;
  const mine = s.offseason.draft.picks;
  assert.equal(mine.length, D.DRAFT_ROUNDS[done.userLeague]);
  const total = mine.reduce((a, x) => a + x.bonus, 0);
  const row = f.ledger.find(r => r.type === 'draft');
  assert.ok(row && row.label.includes('選秀簽約金') && row.cost === total && row.net === -total);
  assert.equal(f.ledger.at(-1).type, 'funding');
  // Ledger reconciles: opening cash plus every line is today's cash.
  assert.equal(f.openingCash + f.ledger.reduce((a, r) => a + r.net, 0), f.cash);
  assert.ok(D.draftBonus('MLB', 0, 30) > D.draftBonus('MLB', 29, 30) && D.draftBonus('MLB', 29, 30) > D.draftBonus('MLB', 30, 30), 'bonus falls with the pick');
  assert.ok(D.draftBonus('CPBL', 0, 6) < D.draftBonus('MLB', 0, 30), 'league pay scale');
  for (const lg of W.LEAGUE_ORDER) {
    const ns = done.leagues[lg], pool = ns.playerPool;
    for (const x of d.leagues[lg].picks) {
      const p = pool.find(q => q.id === x.pid); if (!p) continue;
      assert.equal(teamOf(ns, p), x.teamId);
      assert.equal(ns.contracts[p.id], 1);
      assert.equal(ns.salaries[p.id], D.minSalary(lg));
      assert.ok(p.draftYear === d.year && p.bloom && p.draftPot == null, 'hidden draft values stay with the draft');
    }
  }
});

test('rollover with draftees: no yearly or retiree rookies, holes still filled, every roster legal, AI clubs trimmed to the limit', () => {
  for (const lg of W.LEAGUE_ORDER) {
    const ns = done.leagues[lg], pool = ns.playerPool;
    assert.equal(pool.filter(p => p.id.startsWith(`sim:${done.year}:`)).length, 0, `${lg}: no generated rookies besides the draft`);
    assert.ok(ns.offseason ? ns.offseason.newcomers.every(n => n.drafted) : true);
    for (const t of bases[lg].teams) {
      const roster = pool.filter(p => teamOf(ns, p) === t.id);
      assert.equal(O.rosterShortage(roster), null, `${t.zh} can field a team`);
      if (t.id !== done.teamId) assert.ok(roster.length <= D.ROSTER_CAP[lg] + 4, `${t.zh} ${roster.length} players`);
    }
  }
  // advanceSeason itself: draft mode never calls rookie().
  const s = structuredClone(opened.leagues.MLB);
  const plain = advanceSeason(s, bases.MLB), drafted = advanceSeason(s, bases.MLB, {draftees: []});
  assert.ok(plain.playerPool.some(p => p.id.startsWith('sim:')));
  assert.ok(!drafted.playerPool.some(p => p.id.startsWith('sim:')));
  assert.ok(drafted.playerPool.length < plain.playerPool.length);
});

test('roster limit: the user cannot finish the offseason above it; the assistant list brings the roster back under', () => {
  const w = structuredClone(opened);
  w.offseason.rosterStart = 0; // the league limit applies (NPB 70)
  const pr = O.rosterProjection(w, bases);
  assert.ok(pr.count > pr.limit, `NPB club with ${pr.count} projected`);
  assert.throws(() => O.completeOffseason(w, bases), /超過上限/);
  const list = O.releaseSuggestions(w, bases, pr.over);
  assert.equal(list.length, pr.over);
  for (const p of list) {
    if (w.offseason.userExpiring.some(r => r.id === p.id)) O.setExpiringDecision(w, p.id, false);
    else O.releaseInOffseason(w, bases, p.id);
  }
  assert.equal(O.rosterProjection(w, bases).over, 0);
  const n = O.completeOffseason(w, bases);
  const roster = n.leagues.NPB.playerPool.filter(p => teamOf(n.leagues.NPB, p) === n.teamId);
  assert.ok(roster.length <= D.ROSTER_CAP.NPB);
  assert.equal(O.rosterShortage(roster), null);
});

test('growth: bloom moves the peak, playing time and focus add, a story breakthrough is guaranteed, never above the potential', () => {
  // 40 non-regulars made 20 years old next season, with room to grow.
  const s = structuredClone(opened.leagues.KBO), data = W.worldDatas(opened, bases).KBO;
  const quiet = data.players.filter(p => teamOf(s, p) !== 'FA' && s.teams[teamOf(s, p)] && (s.batting[p.id]?.pa || 0) < 200 && (s.pitching[p.id]?.outs || 0) < 150 && playerAge(s, p) < 30).slice(0, 40);
  assert.ok(quiet.length === 40);
  const ids = quiet.map(p => p.id), young = (c, bloom) => { c.playerPool ??= structuredClone(data.players); for (const p of c.playerPool) if (ids.includes(p.id)) { p.birth_date = `${s.year + 1 - 20}-07-01`; p.developmentPotential = 80; if (bloom) p.bloom = bloom; else delete p.bloom; } return c; };
  const sumOf = (next, list) => list.reduce((a, id) => a + Object.values(next.playerPool.find(p => p.id === id).ratings).reduce((x, y) => x + y, 0), 0);
  const withBloom = bloom => advanceSeason(young(structuredClone(s), bloom), bases.KBO, {draftees: []});
  const normal = withBloom('normal'), early = withBloom('early'), late = withBloom('late');
  assert.ok(sumOf(early, ids) > sumOf(normal, ids) && sumOf(normal, ids) > sumOf(late, ids), 'early > normal > late at 20');
  // Without bloom a player grows exactly like "normal".
  assert.equal(sumOf(withBloom(null), ids), sumOf(normal, ids));
  // Never above the potential.
  const capped = young(structuredClone(s), 'early');
  for (const p of capped.playerPool) if (ids.includes(p.id)) p.developmentPotential = Math.max(...Object.values(p.ratings)) + 1;
  const after = advanceSeason(capped, bases.KBO, {draftees: []});
  for (const p of after.playerPool) if (ids.includes(p.id)) { const cap = capped.playerPool.find(q => q.id === p.id).developmentPotential; assert.ok(Object.values(p.ratings).every(v => v <= cap), p.name); }
  // Focus: about 60% of focused players gain 1–2 extra points; a breakthrough is always +1.
  const pick = ids;
  const run = (focus, boost) => { const c = young(structuredClone(s), 'normal'); c.focusPlayers = focus; c.breakthrough = boost; return advanceSeason(c, bases.KBO, {draftees: []}); };
  const base = run([], []), focused = run(pick, []);
  const gain = id => { const r = x => Object.values(x.playerPool.find(p => p.id === id).ratings).reduce((a, b) => a + b, 0); return r(focused) - r(base); };
  const gains = pick.map(gain);
  assert.ok(gains.every(g => g >= 0 && g <= 2));
  const share = gains.filter(g => g > 0).length / gains.length;
  assert.ok(share > .35 && share < .85, `focus share ${share}`);
  // Playing time: 200 PA or 50 IP gives a 70% chance of +1.
  const played = (() => { const c = young(structuredClone(s), 'normal'); for (const id of ids) { if (c.playerPool.find(p => p.id === id).ratings.stuff != null) c.pitching[id] = {...(c.pitching[id] || {}), outs: 160}; else c.batting[id] = {...(c.batting[id] || {}), pa: 250}; } return advanceSeason(c, bases.KBO, {draftees: []}); })();
  const pg = ids.map(id => { const r = x => Object.values(x.playerPool.find(p => p.id === id).ratings).reduce((a, b) => a + b, 0); return r(played) - r(base); });
  assert.ok(pg.every(g => g === 0 || g === 1));
  const ps = pg.filter(g => g > 0).length / pg.length;
  assert.ok(ps > .5 && ps < .95, `playing share ${ps}`);
  const one = pick[0], boosted = run([], [one]);
  const total = x => Object.values(x.playerPool.find(p => p.id === one).ratings).reduce((a, b) => a + b, 0);
  assert.equal(total(boosted), total(base) + 1);
  // The mentor story chain marks the rookie for that guaranteed +1.
  const u = structuredClone(opened.leagues.NPB), ud = W.worldDatas(opened, bases).NPB, roster = rosterFor(u, ud, u.teamId);
  u.event = makeStory(u, ud, 'rookie_breakthrough', {p: roster[0], q: roster[1]});
  resolveEvent(u, ud, 0);
  assert.deepEqual(u.breakthrough, [roster[1].id]);
});

test('focus training: at most three of your prospects, a yearly fee in the books, 5% slower recovery', () => {
  const w = structuredClone(opened), s = W.userSeason(w), data = W.worldDatas(w, bases)[w.userLeague], rec = R.recordsOf(w);
  const mine = rosterFor(s, data, s.teamId).filter(p => D.isProspect(rec, p, playerAge(s, p)));
  assert.ok(mine.length >= 4, 'needs prospects');
  for (const p of mine.slice(0, 3)) assert.ok(D.setFocus(s, data, p.id, true).ok);
  assert.equal(D.setFocus(s, data, mine[3].id, true).ok, false);
  const other = data.players.find(p => teamOf(s, p) !== s.teamId && s.teams[teamOf(s, p)]);
  assert.equal(D.setFocus({...s, focusPlayers: []}, data, other.id, true).ok, false);
  const n = O.completeOffseason(w, bases, {autoRelease: true}), f = W.userSeason(n).finance[n.teamId];
  const fee = f.ledger.find(r => r.type === 'focus');
  assert.ok(fee && fee.cost === 3 * D.focusCost(s) && fee.label.includes('新秀重點培育費'));
  assert.equal(f.openingCash + f.ledger.reduce((a, r) => a + r.net, 0), f.cash);
});

test('records: draft history with the report of the day, draft line on the card, 慧眼 and 親手培養的 MVP', () => {
  const rec = R.recordsOf(done), d = opened.offseason.draft;
  for (const lg of W.LEAGUE_ORDER) {
    const rows = rec.draft[lg][d.year];
    assert.equal(rows.length, D.totalPicks(d.leagues[lg]));
    for (const r of rows) { assert.ok(r.round >= 1 && r.pick >= 1 && r.name && ['A', 'B', 'C', 'D'].includes(r.report.grade)); assert.equal(rec.players[r.pid].draft.round, r.round); }
  }
  const mine = rec.draft[done.userLeague][d.year].find(r => r.user);
  assert.equal(D.draftLine(rec, mine.pid, done.teamId), `${d.year} 年第 ${mine.round} 輪第 ${mine.pick} 順位（本隊指名）`);
  assert.ok(R.rookieEligible(rec, done.leagues[done.userLeague].playerPool.find(p => p.id === mine.pid), d.year), 'rookie of the year from the draft year');
  const gm = {seasons: [{seq: 1, year: 2030, league: 'NPB', teamId: 'npb:t', w: 80, l: 63, awards: [{id: 'mvp', name: 'X', homegrown: true, drafted: true}]}, {seq: 2, year: 2031, league: 'NPB', teamId: 'npb:t', w: 80, l: 63, draftHits: 1}]};
  const got = achievements(gm).map(a => a.id);
  assert.ok(got.includes('draftedMvp') && got.includes('sharpEye'));
});

test('old saves: an offseason opened before v4.2 runs without a draft; saves keep the draft through pack and restore', () => {
  const legacy = structuredClone(opened);
  delete legacy.offseason.draft; delete legacy.offseason.rosterStart;
  const n = O.completeOffseason(legacy, bases);
  assert.ok(n.leagues.NPB.playerPool.some(p => p.id.startsWith(`sim:${n.year}:`)), 'rookies as before');
  assert.ok(W.userSeason(n).offseason.legacyDraft);
  assert.ok(!R.recordsOf(n).draft?.NPB?.[n.year]);
  const back = W.restoreWorld(JSON.parse(W.packWorld(opened, bases)), bases);
  assert.equal(JSON.stringify(back.offseason.draft), JSON.stringify(opened.offseason.draft));
});
