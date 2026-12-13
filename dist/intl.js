// BM27 international play (v4.3): pre-season exhibitions between leagues and the Asia Series
// (NPB, KBO and CPBL champions). Both are game simulations.
// Every game runs in a throwaway "sandbox" season built from copies of the two clubs' players,
// so standings, player stats, energy, injuries, form and contracts of the real leagues never change.
// Ratings are already on one world scale (world.js toWorldScale), so clubs of different leagues
// meet as they are. Pure functions on the world object; the screens live in app.js.
import {simulateGame, teamOf, hasPitch, pitchValue, idHash, random, addNews, clamp, LEAGUE_PAY} from './engine.js?v=47';
import {LEAGUE_ORDER, LEAGUE_NAME, LEAGUE_SHORT, userSeason} from './world.js?v=47';
import {recordsOf} from './records.js?v=47';

export const ASIA_LEAGUES = ['NPB', 'KBO', 'CPBL'];
export const ASIA_NAME = '亞洲職棒大賽';
// Host rotates Japan → Korea → Taiwan by year.
export const asiaHost = year => ASIA_LEAGUES[((year % 3) + 3) % 3];
// Champion's prize (game money): US$12M on the MLB pay scale, i.e. about US$3.6M in NPB, 1.8M in KBO, 0.96M in CPBL.
export const ASIA_PRIZE = 12000000;
export const asiaPrize = league => Math.round(ASIA_PRIZE * (LEAGUE_PAY[league] ?? 1) / 10000) * 10000;
export const ASIA_FANS = {1: 6, 2: 2, 3: 0};
export const EXHIBITION_ROUNDS = 3;
const DAY_RECOVERY = 20;
const KEEP_YEARS = 40;

/** Store for international results, created for older saves. */
export function intlOf(w) {
  const rec = recordsOf(w);
  rec.intl ??= {asia: [], exhibitions: []};
  rec.intl.asia ??= []; rec.intl.exhibitions ??= [];
  return rec.intl;
}

export function teamInfo(datas, lg, id) {
  const t = datas[lg].teams.find(x => x.id === id) || {};
  return {id, lg, zh: t.zh || id, abbr: t.abbr || '', color: t.color || '#555'};
}

/**
 * A throwaway season with copies of the given clubs (sides: [{lg, id}]). Players keep their current
 * ratings; everyone starts rested, and players injured in their real league sit out.
 */
export function makeSandbox(w, datas, sides, seed) {
  const players = [], teams = {}, condition = {}, infos = [];
  for (const {lg, id} of sides) {
    const s = w.leagues[lg], roster = datas[lg].players.filter(p => teamOf(s, p) === id);
    for (const p of roster) {
      players.push({...p, team_id: id});
      condition[p.id] = {energy: 100, injury: s.condition?.[p.id]?.injury > 0 ? 1 : 0, form: 0, formDays: 0};
    }
    const real = (s.teams[id]?.rotation || []).filter(pid => roster.some(p => p.id === pid && hasPitch(p)));
    const rotation = real.length >= 4 ? real : roster.filter(hasPitch).sort((a, b) => (b.role === 'SP') - (a.role === 'SP') || pitchValue(b) - pitchValue(a)).slice(0, 5).map(p => p.id);
    teams[id] = {w: 0, l: 0, rs: 0, ra: 0, lineup: [], rotation, morale: 50};
    infos.push(teamInfo(datas, lg, id));
  }
  return {s: {league: 'INTL', intl: true, teamId: null, day: 0, rng: (seed >>> 0) || 1, phase: 'regular', teams, condition, batting: {}, pitching: {}}, data: {players, teams: infos}};
}

/** One game in the sandbox; returns a compact record. Throws if a club cannot field a legal team. */
export function sandboxGame(sb, away, home) {
  const g = simulateGame(sb.s, sb.data, away, home, {postseason: true});
  return {away, home, score: g.score, innings: g.innings, hits: g.hits, errors: g.errors, winner: g.winner,
    moments: (g.moments || []).slice().sort((a, b) => b.importance - a.importance).slice(0, 2).map(m => m.text)};
}
/** A day passes: everyone recovers a little (starters still need a few days). */
function restDay(sb) {
  sb.s.day++;
  for (const c of Object.values(sb.s.condition)) c.energy = clamp(c.energy + DAY_RECOVERY, 0, 100);
}
const seedFrom = obj => Math.floor(random(obj) * 4294967296) >>> 0;

// ---------------------------------------------------------------- Pre-season exhibitions
/**
 * Exhibitions before opening day of the season `w` is about to play (called once the new season exists).
 * The user's club meets one friendly club from each other league; every club plays about three games,
 * and only league-vs-league totals are kept for those. Nothing counts anywhere.
 */
export function playExhibitions(w, datas) {
  const user = userSeason(w), year = user.year, intl = intlOf(w), rec = recordsOf(w);
  if (intl.exhibitions.some(x => x.y === year)) return null;
  const rng = {rng: (idHash(`${rec.seed}|${year}`, 'exhibition') >>> 0) || 1};
  const pick = list => list[Math.floor(random(rng) * list.length)];
  let mine = null;
  if (w.teamId && !w.gm?.unemployed) {
    const teams = {[w.teamId]: teamInfo(datas, w.userLeague, w.teamId)}, games = [];
    for (const lg of LEAGUE_ORDER) {
      if (lg === w.userLeague) continue;
      const opp = pick(datas[lg].teams).id, home = random(rng) < .5;
      teams[opp] = teamInfo(datas, lg, opp);
      try {
        const sb = makeSandbox(w, datas, [{lg: w.userLeague, id: w.teamId}, {lg, id: opp}], seedFrom(rng));
        games.push(home ? sandboxGame(sb, opp, w.teamId) : sandboxGame(sb, w.teamId, opp));
      } catch (err) { /* a club without a legal nine skips the game */ }
    }
    mine = {year, teamId: w.teamId, teams, games};
    user.exhibition = mine;
  }
  // Everyone else: three rounds of random pairings between clubs of different leagues.
  const matrix = Object.fromEntries(LEAGUE_ORDER.map(a => [a, Object.fromEntries(LEAGUE_ORDER.filter(b => b !== a).map(b => [b, 0]))]));
  const clubs = LEAGUE_ORDER.flatMap(lg => datas[lg].teams.map(t => ({lg, id: t.id}))).filter(c => c.id !== w.teamId);
  let played = 0;
  for (let round = 0; round < EXHIBITION_ROUNDS; round++) {
    const order = clubs.map(c => ({c, k: random(rng)})).sort((a, b) => a.k - b.k).map(x => x.c), used = new Set();
    for (const a of order) {
      if (used.has(a.id)) continue;
      const b = order.find(x => !used.has(x.id) && x.id !== a.id && x.lg !== a.lg);
      if (!b) continue;
      used.add(a.id); used.add(b.id);
      try {
        const sb = makeSandbox(w, datas, [a, b], seedFrom(rng));
        const g = random(rng) < .5 ? sandboxGame(sb, a.id, b.id) : sandboxGame(sb, b.id, a.id);
        const win = g.winner === a.id ? a : b, lose = win === a ? b : a;
        matrix[win.lg][lose.lg]++; played++;
      } catch (err) { /* skip */ }
    }
  }
  // The user's own games count in the league totals too.
  for (const g of mine?.games || []) {
    const win = mine.teams[g.winner], lose = mine.teams[g.winner === g.away ? g.home : g.away];
    matrix[win.lg][lose.lg]++; played++;
  }
  const summary = {y: year, matrix, played, ...(mine ? {mine: mine.games.map(g => {
    const opp = g.away === mine.teamId ? g.home : g.away, us = g.away === mine.teamId ? 0 : 1;
    return {opp: mine.teams[opp], home: us === 1, us: g.score[us], them: g.score[1 - us]};
  }), tm: mine.teamId, lg: w.userLeague} : {})};
  intl.exhibitions.push(summary);
  intl.exhibitions = intl.exhibitions.slice(-KEEP_YEARS);
  if (mine) {
    const w0 = mine.games.filter(g => g.winner === mine.teamId).length, l0 = mine.games.length - w0;
    const lines = summary.mine.map(x => `${x.us > x.them ? '勝' : '敗'} ${x.us}:${x.them} ${LEAGUE_SHORT[x.opp.lg]}${x.opp.zh}`).join('、');
    addNews(user, {category: 'world', teamIds: [w.teamId], title: `${year} 開季前交流賽：${w0} 勝 ${l0} 敗（遊戲模擬）`, text: `${lines}。友好球隊交流，不計戰績與個人成績。${matrixText(matrix, w.userLeague)}`});
  }
  return summary;
}
/** "美職對日職 12 勝 8 敗、…" from the user's league's point of view. */
export function matrixText(matrix, league) {
  const parts = LEAGUE_ORDER.filter(b => b !== league && (matrix[league][b] + matrix[b][league]) > 0).map(b => `${LEAGUE_SHORT[league]}對${LEAGUE_SHORT[b]} ${matrix[league][b]} 勝 ${matrix[b][league]} 敗`);
  return parts.length ? `各隊交流賽：${parts.join('、')}。` : '';
}

// ---------------------------------------------------------------- Asia Series
/**
 * The Asia Series of `w.year`, once every league has finished: the NPB, KBO and CPBL champions play a
 * round robin (one game each pairing) and the top two meet in a one-game final. Called by startOffseason.
 * Returns the summary, or null when it was already played or a champion is missing.
 */
export function playAsiaSeries(w, datas) {
  const year = w.year, intl = intlOf(w), rec = recordsOf(w);
  if (intl.asia.some(x => x.y === year)) return null;
  const sides = ASIA_LEAGUES.map(lg => ({lg, id: w.leagues[lg]?.champion})).filter(x => x.id);
  if (sides.length < 3) return null;
  const host = asiaHost(year), hostId = sides.find(x => x.lg === host).id;
  const rng = {rng: (idHash(`${rec.seed}|${year}`, 'asia') >>> 0) || 1};
  const sb = makeSandbox(w, datas, sides, seedFrom(rng));
  const info = Object.fromEntries(sb.data.teams.map(t => [t.id, t]));
  const table = Object.fromEntries(sides.map(x => [x.id, {id: x.id, w: 0, l: 0, rs: 0, ra: 0}]));
  const games = [];
  const play = (a, b, stage, homeId) => {
    const g = homeId === a ? sandboxGame(sb, b, a) : sandboxGame(sb, a, b);
    games.push({stage, ...g});
    return g;
  };
  // Round robin: Japan–Korea, Korea–Taiwan, Japan–Taiwan. The host's club is at home; otherwise a coin flip.
  for (const [i, j] of [[0, 1], [1, 2], [0, 2]]) {
    const a = sides[i].id, b = sides[j].id;
    const homeId = a === hostId ? a : b === hostId ? b : (random(rng) < .5 ? a : b);
    const g = play(a, b, 'round', homeId);
    for (const [side, id] of [[0, g.away], [1, g.home]]) {
      const t = table[id]; t.rs += g.score[side]; t.ra += g.score[1 - side];
      if (g.winner === id) t.w++; else t.l++;
    }
    restDay(sb);
  }
  const tiebreak = Object.fromEntries(sides.map(x => [x.id, random(rng)]));
  const ranked = Object.values(table).sort((a, b) => b.w - a.w || a.ra - b.ra || tiebreak[a.id] - tiebreak[b.id]);
  const final = play(ranked[0].id, ranked[1].id, 'final', ranked[0].id);
  const champion = final.winner, runnerUp = final.winner === final.home ? final.away : final.home;
  const third = ranked.find(t => t.id !== champion && t.id !== runnerUp).id;
  const summary = {y: year, host, teams: sides.map(x => info[x.id]), games, table: ranked, champion, runnerUp, third, mvp: asiaMvp(sb, champion)};
  intl.asia.push(summary);
  intl.asia = intl.asia.slice(-KEEP_YEARS);
  // Effects for the user's club, and the news.
  const user = userSeason(w), place = {[champion]: 1, [runnerUp]: 2, [third]: 3}[w.teamId] || 0;
  if (place && ASIA_LEAGUES.includes(w.userLeague)) {
    if (user.fans) user.fans.sentiment = clamp((user.fans.sentiment ?? 50) + ASIA_FANS[place], 0, 100);
    // The GM's season log (front.js) is written when the season ends; the series comes after, so update that entry.
    // Read directly: importing front.js here would register its engine hooks in every module that loads intl.js.
    const h = user.gm?.history?.find(x => x.year === year && x.teamId === w.teamId);
    if (h) h.asia = place;
    summary.prize = place === 1 ? asiaPrize(w.userLeague) : 0;
    rec.notices.push({type: 'asia', year});
  }
  const name = id => `${LEAGUE_SHORT[info[id].lg]}${info[id].zh}`;
  addNews(user, {category: 'world', teamIds: place ? [w.teamId] : [], title: `${year} ${ASIA_NAME}：${name(champion)}奪冠（遊戲模擬）`,
    text: `${LEAGUE_NAME[host]}主辦。冠軍戰 ${name(champion)} ${Math.max(...final.score)}:${Math.min(...final.score)} 擊敗 ${name(runnerUp)}${summary.mvp ? `，大賽 MVP ${summary.mvp.name}` : ''}。日職、韓職、中職冠軍參加的遊戲模擬盃賽，不計入各聯盟成績。`});
  return summary;
}
/** Series MVP: the champion's best performer in the sandbox (simple game formula). */
function asiaMvp(sb, champion) {
  const byId = new Map(sb.data.players.map(p => [p.id, p]));
  let best = null;
  for (const [pid, b] of Object.entries(sb.s.batting)) {
    const p = byId.get(pid); if (!p || p.team_id !== champion || !b.pa) continue;
    const score = b.h + b.bb * .7 + (b.d || 0) * .6 + (b.t || 0) * 1 + b.hr * 1.8 + b.rbi * .5 + b.r * .4 - b.k * .1;
    const line = `${b.ab} 打數 ${b.h} 安打${b.hr ? ` ${b.hr} 轟` : ''} ${b.rbi} 打點`;
    if (!best || score > best.score) best = {pid, name: p.name, tm: champion, score, line};
  }
  for (const [pid, c] of Object.entries(sb.s.pitching)) {
    const p = byId.get(pid); if (!p || p.team_id !== champion || !c.outs) continue;
    const ip = c.outs / 3, score = ip * .8 + c.k * .25 - c.er * 1.2 - (c.bb + c.h) * .15 + (c.w || 0) * 1.5;
    const line = `${Math.floor(c.outs / 3)}${c.outs % 3 ? '.' + (c.outs % 3) : ''} 局 ${c.er} 自責分 ${c.k} 三振`;
    if (!best || score > best.score) best = {pid, name: p.name, tm: champion, score, line};
  }
  if (!best) return null;
  const {score, ...mvp} = best;
  return mvp;
}
/** Place of a club in an Asia Series summary: 1 champion, 2 runner-up, 3 third, 0 not there. */
export const asiaPlace = (a, teamId) => a.champion === teamId ? 1 : a.runnerUp === teamId ? 2 : a.third === teamId ? 3 : 0;
