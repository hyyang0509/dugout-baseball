// BM27 records room (v4.1): this game world's careers, yearly awards, team and league records,
// milestones, retired numbers and a Hall of Fame per league.
// Everything counts from the first season this save recorded (2027 for new worlds); real players'
// careers before 2027 are not in the data. Awards and Hall of Fame votes are game simulations.
// Pure functions on the world object; the screens live in app.js.
import {hasBat, hasPitch, primaryPosition, teamOf, addNews, clamp, idHash, playerAge, SEASON_GAMES, seasonGames, gameShare, isLegend} from './engine.js?v=52';
import {batWar, pitWar, warContext, batLine, pitchLine} from './stats.js?v=52';
import {MLB_DIVISION, NPB_LEAGUE} from './postseason.js?v=52';

export const RECORDS_VERSION = 1;
// Season rows store counting stats as arrays in this order (smaller saves).
export const BAT_KEYS = ['g', 'pa', 'ab', 'r', 'h', 'd', 't', 'hr', 'rbi', 'bb', 'k', 'sf'];
export const PIT_KEYS = ['g', 'gs', 'w', 'l', 'sv', 'hld', 'bs', 'qs', 'outs', 'h', 'r', 'er', 'hr', 'bb', 'k'];
const LEAGUES = ['MLB', 'NPB', 'KBO', 'CPBL'];
const LEAGUE_NAME = {MLB: '美國職棒', NPB: '日本職棒', KBO: '韓國職棒', CPBL: '中華職棒'};
export const SUB_NAME = {AL: '美聯', NL: '國聯', CL: '央聯', PL: '洋聯', MLB: '美職', NPB: '日職', KBO: '韓職', CPBL: '中職'};
// A player gets a record once a season reaches 30 PA or 10 innings (later seasons are always kept).
const MIN_PA = 30, MIN_OUTS = 30;

export const recordNote = since => `生涯與紀錄只計本遊戲世界 ${since} 年起的例行賽成績，不含真實球員過去的生涯。`;

// ---------------------------------------------------------------- Store
export function emptyRecords(since, seed = '') {
  return {version: RECORDS_VERSION, since, seed: String(seed), players: {}, awards: {}, retiredNumbers: {}, hofBallot: {}, milestonesSent: {}, champions: {}, hofYears: [], notices: [], pendingNumbers: []};
}
/** The world's records, created for older saves: they start counting from the next data point. */
export function recordsOf(w) {
  if (!w.records) {
    const user = w.leagues?.[w.userLeague], year = w.year || user?.year || 2027;
    const since = !w.offseason && user?.phase === 'regular' ? year : year + 1;
    w.records = emptyRecords(since, w.worldId || w.createdAt || '');
  }
  const r = w.records;
  for (const [k, v] of Object.entries(emptyRecords(r.since, r.seed))) r[k] ??= v;
  return r;
}

const packStats = (row, keys) => keys.map(k => row?.[k] || 0);
const unpack = (arr, keys) => Object.fromEntries(keys.map((k, i) => [k, arr?.[i] || 0]));
const addInto = (sum, arr) => { arr?.forEach((v, i) => { sum[i] = (sum[i] || 0) + v; }); return sum; };
const r1 = v => Math.round(v * 10) / 10 || 0;
/** Seeded noise in [-amp, amp], fixed per world, league, year, player and purpose (reruns give the same result). */
function noise(rec, key, amp) { return ((idHash(rec.seed + '|' + key, 'rec') % 10001) / 5000 - 1) * amp; }

/** Which award group a team plays in: AL/NL, CL/PL, or the whole league. */
export function subOf(league, teamId) {
  if (league === 'MLB') return MLB_DIVISION[teamId]?.slice(0, 2) || 'MLB';
  if (league === 'NPB') return NPB_LEAGUE[teamId] || 'NPB';
  return league;
}
export const subsOf = league => league === 'MLB' ? ['AL', 'NL'] : league === 'NPB' ? ['CL', 'PL'] : [league];

// ---------------------------------------------------------------- Labels
export const TITLE_KEYS = ['avg', 'hr', 'rbi', 'era', 'w', 'k', 'sv'];
const TITLE_LABEL = {avg: '打擊王', hr: '全壘打王', rbi: '打點王', era: '防禦率王', w: '勝投王', k: '三振王', sv: '救援王'};
export const SLOT_LABEL = {C: '捕手', '1B': '一壘手', '2B': '二壘手', '3B': '三壘手', SS: '游擊手', OF: '外野手', DH: '指定打擊', SP: '先發投手', RP: '後援投手', P: '投手'};
const BEST_NAME = {MLB: '年度最佳陣容', NPB: '最佳九人', KBO: '守備位置獎', CPBL: '最佳十人'};
const PITCHER_NAME = {MLB: '賽揚獎', NPB: '澤村賞'};
const MAIN_AWARDS = ['mvp', 'pitcher', 'roy'];
// Sawamura Award line on the 81-game season: wins scaled from 8 (143 games) after simulation; nobody qualifying means no award.
export const SAWAMURA = {gs: 12, w: 5, era: 2.8};
/** The same line for this season's length (about 22 starts and 9 wins over 143 games). */
export const sawamuraLine = s => ({gs: Math.ceil(SAWAMURA.gs / gameShare(s)), w: Math.round(SAWAMURA.w / gameShare(s)), era: SAWAMURA.era});
/** Display name of an award id in a league (e.g. pitcher → 賽揚獎 in MLB). */
export function awardName(id, league) {
  if (id === 'mvp') return 'MVP';
  if (id === 'roy') return '新人王';
  if (id === 'pitcher') return PITCHER_NAME[league] || '最佳投手';
  if (id.startsWith('best:')) return `${BEST_NAME[league] || '最佳陣容'}（${SLOT_LABEL[id.slice(5)] || id.slice(5)}）`;
  return TITLE_LABEL[id] || id;
}
export const bestTeamName = league => BEST_NAME[league] || '最佳陣容';
/** Best-team slots: MLB has a DH, SP and RP; NPB's Central League has no DH; KBO and CPBL pick one pitcher and a DH. */
export function bestSlots(league, sub) {
  const field = ['C', '1B', '2B', '3B', 'SS', 'OF', 'OF', 'OF'];
  if (league === 'MLB') return [...field, 'DH', 'SP', 'RP'];
  if (league === 'NPB') return ['P', ...field, ...(sub === 'CL' ? [] : ['DH'])];
  return ['P', ...field, 'DH'];
}
const SLOT_OF = pos => ['LF', 'CF', 'RF'].includes(pos) ? 'OF' : pos;

// ---------------------------------------------------------------- Careers
// WAR on the 81-game scale the Hall of Fame and retired-number lines were tuned on (rows of other lengths carry sg).
const tunedWar = r => r.nw ?? (r.war || 0) * SEASON_GAMES / (r.sg || SEASON_GAMES);
/** A player's game-world career: totals over every recorded season (optionally one league or one team). */
export function careerTotals(rec, pid, {lg = null, tm = null, before = null} = {}) {
  const pr = rec.players[pid]; const b = [], p = []; let war = 0, pw = 0, nwar = 0; const years = new Set();
  for (const row of pr?.seasons || []) {
    if (lg && row.lg !== lg) continue; if (tm && row.tm !== tm) continue; if (before != null && row.y >= before) continue;
    addInto(b, row.b); addInto(p, row.p); war += row.war || 0; nwar += tunedWar(row); pw += row.pw || 0; years.add(row.y);
  }
  return {bat: unpack(b, BAT_KEYS), pit: unpack(p, PIT_KEYS), war: r1(war), nwar: r1(nwar), pw: r1(pw), bw: r1(war - pw), seasons: years.size, hasBat: b.length > 0, hasPit: p.length > 0};
}
/** League where a player spent most recorded seasons (his Hall of Fame league). */
export function homeLeague(rec, pid) {
  const count = {}; for (const row of rec.players[pid]?.seasons || []) count[row.lg] = (count[row.lg] || 0) + 1;
  return Object.entries(count).sort((a, b) => b[1] - a[1] || LEAGUES.indexOf(a[0]) - LEAGUES.indexOf(b[0]))[0]?.[0] || rec.players[pid]?.league || null;
}
/** Team a player spent most recorded seasons with. */
export function mainTeam(rec, pid, lg = null) {
  const count = {}; for (const row of rec.players[pid]?.seasons || []) if (!lg || row.lg === lg) if (row.tm && row.tm !== 'FA') count[row.tm] = (count[row.tm] || 0) + 1;
  return Object.entries(count).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] || null;
}

// ---------------------------------------------------------------- Regular-season snapshot
/** Candidates with this season's regular-season lines and WAR (players still in the league's pool). */
function seasonRows(s, data) {
  const ctx = warContext(s), ids = new Set([...Object.keys(s.batting || {}), ...Object.keys(s.pitching || {})]), rows = [];
  const index = new Map(data.players.map(p => [p.id, p]));
  for (const pid of ids) {
    const p = index.get(pid); if (!p) continue;
    const b = s.batting?.[pid], q = s.pitching?.[pid];
    const bw = b?.pa ? batWar(b, ctx, p)?.war || 0 : null, pwv = q?.outs ? pitWar(q, ctx)?.war || 0 : null;
    const tm = teamOf(s, p);
    rows.push({pid, p, tm, b: b?.pa ? b : null, q: q?.outs || q?.g ? q : null, bl: batLine(b), pl: pitchLine(q), bw, pw: pwv, war: (bw || 0) + (pwv || 0)});
  }
  return rows;
}
const teamGames = (s, tm) => { const t = s.teams?.[tm]; return t ? (t.w || 0) + (t.l || 0) : 0; };
const qualPA = g => Math.ceil(3.1 * g), qualOuts = g => g * 3;
const byScore = (a, b) => b.score - a.score || b.war - a.war || a.pid.localeCompare(b.pid);

function pick(rows, score, filter = () => true) {
  return rows.filter(filter).map(r => ({...r, score: score(r)})).filter(r => Number.isFinite(r.score)).sort(byScore)[0] || null;
}

/** Real players count as rookies through age 23 in 2027 with under 130 AB and 50 IP before this season; generated rookies in their first two years. */
export function rookieEligible(rec, p, year) {
  if (isLegend(p)) return false; // v4.5: a great at his peak is no rookie
  if (p.simulated || p.rookieYear != null) return p.rookieYear != null && p.rookieYear >= year - 1;
  const birth = Number(p.birth_date?.slice(0, 4)); if (!birth || 2027 - birth > 23) return false;
  const prior = careerTotals(rec, p.id, {before: year});
  return prior.bat.ab < 130 && prior.pit.outs < 150;
}

/** Picks every award for one league season from regular-season stats only. Pure. */
export function chooseAwards(rec, s, data, league = s.league, year = s.year) {
  const rows = seasonRows(s, data).filter(r => s.teams[r.tm]);
  const seeds = new Set(s.playoffs?.seeds || []);
  const out = {year, league, mvp: [], pitcher: [], pitcherVacant: false, roy: [], best: [], titles: Object.fromEntries(TITLE_KEYS.map(k => [k, []]))};
  const key = (pid, what) => `${league}|${year}|${pid}|${what}`;
  for (const sub of subsOf(league)) {
    const group = rows.filter(r => subOf(league, r.tm) === sub);
    if (!group.length) continue;
    const qb = r => r.b && r.b.pa >= qualPA(teamGames(s, r.tm)), qp = r => r.q && r.q.outs >= qualOuts(teamGames(s, r.tm));
    const qb60 = r => r.b && r.b.pa >= .6 * qualPA(teamGames(s, r.tm)), qp60 = r => r.q && r.q.outs >= .6 * qualOuts(teamGames(s, r.tm));
    // Stat titles: rate titles need the qualifier.
    const title = (k, score, filter) => { const w = pick(group, score, filter); if (w) out.titles[k].push({sub, pid: w.pid, tm: w.tm, v: k === 'avg' ? r1(w.bl.avg * 1000) / 1000 : k === 'era' ? Math.round(w.pl.era * 100) / 100 : score(w)}); return w; };
    title('avg', r => r.bl.avg, qb);
    const hr = title('hr', r => r.bl.hr, r => r.b && r.bl.hr > 0), rbi = title('rbi', r => r.bl.rbi, r => r.b && r.bl.rbi > 0);
    title('era', r => -r.pl.era, qp);
    for (const k of ['w', 'k', 'sv']) title(k, r => r.pl[k], r => r.q && r.pl[k] > 0);
    // MVP: WAR, a playoff bonus and a title bonus, plus a little writers' noise.
    const mvp = pick(group, r => r.war + (seeds.has(r.tm) ? .6 : 0) + (r.pid === hr?.pid || r.pid === rbi?.pid ? .3 : 0) + noise(rec, key(r.pid, 'mvp'), .4), r => qb60(r) || qp60(r));
    if (mvp) out.mvp.push({sub, pid: mvp.pid, tm: mvp.tm});
    // Best pitcher (MLB only per league; NPB's Sawamura Award is picked across both leagues below).
    if (league === 'MLB') {
      const eraTop = new Set(group.filter(qp).sort((a, b) => a.pl.era - b.pl.era || a.pid.localeCompare(b.pid)).slice(0, 5).map(r => r.pid));
      const cy = pick(group, r => r.pw + .15 * r.pl.w + .08 * r.pl.sv - (eraTop.has(r.pid) ? 0 : .5) + noise(rec, key(r.pid, 'pitcher'), .3), qp60);
      if (cy) out.pitcher.push({sub, pid: cy.pid, tm: cy.tm});
    }
    const roy = pick(group, r => r.war + noise(rec, key(r.pid, 'roy'), .2), r => rookieEligible(rec, r.p, year));
    if (roy) out.roy.push({sub, pid: roy.pid, tm: roy.tm});
    // Best team by primary position.
    const used = new Set(), slots = [];
    for (const slot of bestSlots(league, sub)) {
      let w = null;
      if (slot === 'SP' || slot === 'RP' || slot === 'P') w = pick(group, r => r.pw, r => r.q && hasPitch(r.p) && !used.has(r.pid) && (slot === 'P' || ((r.q.gs || 0) * 2 >= (r.q.g || 1)) === (slot === 'SP')));
      else {
        w = pick(group, r => r.bw, r => r.b && hasBat(r.p) && !used.has(r.pid) && SLOT_OF(primaryPosition(r.p)) === slot);
        if (!w && slot === 'DH') w = pick(group, r => r.bw, r => r.b && hasBat(r.p) && !used.has(r.pid) && qb60(r));
      }
      if (w) { used.add(w.pid); slots.push({slot, pid: w.pid, tm: w.tm}); }
    }
    out.best.push({sub, slots});
  }
  if (league === 'NPB') {
    // Sawamura Award: one starter from both leagues, or nobody (that is a story too).
    const line = sawamuraLine(s);
    const q = r => r.q && (r.q.gs || 0) >= line.gs && r.pl.w >= line.w && r.pl.era != null && r.pl.era <= line.era && r.q.outs >= qualOuts(teamGames(s, r.tm));
    const w = pick(rows, r => r.pw + .15 * r.pl.w - .2 * r.pl.era + noise(rec, key(r.pid, 'pitcher'), .3), q);
    if (w) out.pitcher.push({sub: 'NPB', pid: w.pid, tm: w.tm}); else out.pitcherVacant = true;
  }
  return out;
}

/** Every award a result hands out, as [{id, sub, pid}]. */
export function awardList(a) {
  const list = [];
  for (const id of MAIN_AWARDS) for (const x of a[id] || []) list.push({id, sub: x.sub, pid: x.pid});
  for (const team of a.best || []) for (const x of team.slots) list.push({id: 'best:' + x.slot, sub: team.sub, pid: x.pid});
  for (const k of TITLE_KEYS) for (const x of a.titles?.[k] || []) list.push({id: k, sub: x.sub, pid: x.pid, v: x.v});
  return list;
}

// ---------------------------------------------------------------- Milestones
export const MILESTONES = [
  {key: 'hr', kind: 'b', label: '轟', unit: '支全壘打', steps: [100, 200, 300, 400, 500]},
  {key: 'h', kind: 'b', label: '安', unit: '支安打', steps: [500, 1000, 1500, 2000]},
  {key: 'rbi', kind: 'b', label: '分打點', unit: '分打點', steps: [500, 1000]},
  {key: 'w', kind: 'p', label: '勝', unit: '勝', steps: [50, 100, 150, 200]},
  {key: 'sv', kind: 'p', label: '次救援', unit: '次救援', steps: [100, 200, 300]},
  {key: 'k', kind: 'p', label: '次三振', unit: '次三振', steps: [1000, 2000]},
];
/** Career numbers including the current regular season if it is not recorded yet. */
function liveCareer(rec, s, pid) {
  const c = careerTotals(rec, pid), recorded = rec.players[pid]?.seasons?.some(r => r.y === s.year && r.lg === s.league);
  const b = recorded ? {} : s.batting?.[pid] || {}, q = recorded ? {} : s.pitching?.[pid] || {};
  return {b: Object.fromEntries(BAT_KEYS.map(k => [k, c.bat[k] + (b[k] || 0)])), p: Object.fromEntries(PIT_KEYS.map(k => [k, c.pit[k] + (q[k] || 0)]))};
}
/** Thresholds a player has reached and not been credited with yet. Marks them as sent. */
function newMilestones(rec, s, pid) {
  const c = liveCareer(rec, s, pid), sent = rec.milestonesSent[pid] || [], fresh = [];
  for (const m of MILESTONES) for (const step of m.steps) {
    const tag = m.key + step; if (sent.includes(tag)) continue;
    if ((m.kind === 'b' ? c.b[m.key] : c.p[m.key]) >= step) fresh.push({...m, step, tag});
  }
  if (fresh.length) rec.milestonesSent[pid] = [...sent, ...fresh.map(f => f.tag)];
  return fresh;
}
/**
 * Daily check after a regular-season day in the user's league: players who appeared today and passed a career
 * milestone get one news story (each threshold once). Also watches team single-season records.
 */
export function dailyRecords(w, s, data, results) {
  if (!results?.length || s.aiOnly) return;
  const rec = recordsOf(w), names = new Map(data.players.map(p => [p.id, p]));
  const played = new Set();
  for (const g of results) { for (const b of g.batters || []) played.add(b.id); for (const p of g.pitchers || []) played.add(p.id); }
  for (const pid of played) {
    const p = names.get(pid); if (!p) continue;
    for (const m of newMilestones(rec, s, pid)) {
      const tm = teamOf(s, p);
      addNews(s, {category: 'milestone', teamIds: [tm], playerIds: [pid], title: `${p.name} 達成本遊戲生涯第 ${m.step} ${m.label}`, text: `${p.name} 在本遊戲世界累積 ${m.step} ${m.unit}（${rec.since} 年起累計的例行賽成績，不含真實生涯）。`});
    }
  }
  watchTeamRecords(rec, s, data, played);
}
const WATCH = [{stat: 'hr', kind: 'b', label: '全壘打', near: 3}, {stat: 'h', kind: 'b', label: '安打', near: 5}, {stat: 'w', kind: 'p', label: '勝投', near: 1}, {stat: 'sv', kind: 'p', label: '救援', near: 2}];
function watchTeamRecords(rec, s, data, played) {
  const team = s.teamId; if (!team) return;
  s.recordWatch ??= {};
  for (const w of WATCH) {
    const best = singleSeasonBest(rec, {lg: s.league, tm: team, stat: w.stat}); if (!best) continue;
    for (const p of data.players) {
      if (!played.has(p.id) || teamOf(s, p) !== team) continue;
      const v = (w.kind === 'b' ? s.batting?.[p.id]?.[w.stat] : s.pitching?.[p.id]?.[w.stat]) || 0, k = `${p.id}|${w.stat}|${s.year}`;
      if (v === best.v && s.recordWatch[k] !== 'tie') { s.recordWatch[k] = 'tie'; addNews(s, {category: 'milestone', teamIds: [team], playerIds: [p.id], title: `${p.name} 追平隊史單季${w.label}紀錄`, text: `本季第 ${v} 次${w.label === '全壘打' || w.label === '安打' ? '' : '的'}${w.label}，追平 ${best.name}（${best.y}）的隊史單季紀錄（${rec.since} 年起的本遊戲紀錄）。`}); }
      else if (v < best.v && best.v - v <= w.near && !s.recordWatch[k]) { s.recordWatch[k] = 'near'; addNews(s, {category: 'milestone', teamIds: [team], playerIds: [p.id], title: `${p.name} 逼近隊史單季${w.label}紀錄`, text: `目前 ${v}，再 ${best.v - v} 就追平 ${best.name}（${best.y}）的 ${best.v}（${rec.since} 年起的本遊戲紀錄）。`}); }
    }
  }
}

// ---------------------------------------------------------------- Leaderboards (computed, not stored)
export const BOARD_STATS = {
  bat: [{key: 'avg', label: 'AVG', rate: true}, {key: 'hr', label: 'HR'}, {key: 'rbi', label: 'RBI'}, {key: 'h', label: 'H'}, {key: 'ops', label: 'OPS', rate: true}, {key: 'war', label: 'WAR'}],
  pit: [{key: 'w', label: 'W'}, {key: 'sv', label: 'SV'}, {key: 'k', label: 'K'}, {key: 'era', label: 'ERA', rate: true, low: true}, {key: 'war', label: 'WAR'}],
};
// Career rate stats need about three seasons of regular work.
const CAREER_PA = 750, CAREER_OUTS = 729;
function statValue(kind, stat, b, p, war, pw) {
  if (kind === 'bat') { const l = batLine(b); return stat === 'war' ? war - pw : stat === 'avg' ? l.avg : stat === 'ops' ? l.ops : l[stat]; }
  const l = pitchLine(p); return stat === 'war' ? pw : stat === 'era' ? l.era : l[stat];
}
/**
 * Top 10 (or `limit`) for a stat: single seasons or careers, one league (lg) and optionally one team (tm).
 * Rate stats need the qualifier (single season: flagged when recorded; career: 750 PA or 243 IP).
 */
export function leaderboard(rec, {lg, tm = null, kind = 'bat', stat = 'hr', scope = 'single', limit = 10}) {
  const meta = BOARD_STATS[kind].find(x => x.key === stat) || BOARD_STATS[kind][0], rows = [];
  for (const [pid, pr] of Object.entries(rec.players)) {
    const seasons = (pr.seasons || []).filter(r => r.lg === lg && (!tm || r.tm === tm) && (kind === 'bat' ? r.b : r.p));
    if (!seasons.length) continue;
    if (scope === 'single') {
      for (const r of seasons) {
        if (!r.y) continue;
        if (meta.rate && !(kind === 'bat' ? r.qb : r.qp)) continue;
        const b = unpack(r.b, BAT_KEYS), p = unpack(r.p, PIT_KEYS), v = statValue(kind, stat, b, p, r.war || 0, r.pw || 0);
        if (v == null || (!meta.rate && !v)) continue;
        rows.push({pid, name: pr.name, y: r.y, tm: r.tm, v});
      }
    } else {
      const b = [], p = []; let war = 0, pw = 0;
      for (const r of seasons) { addInto(b, r.b); addInto(p, r.p); war += r.war || 0; pw += r.pw || 0; }
      const bb = unpack(b, BAT_KEYS), pp = unpack(p, PIT_KEYS);
      if (meta.rate && (kind === 'bat' ? bb.pa < CAREER_PA : pp.outs < CAREER_OUTS)) continue;
      const v = statValue(kind, stat, bb, pp, war, pw);
      if (v == null || (!meta.rate && !v)) continue;
      rows.push({pid, name: pr.name, y: null, tm: tm || mainTeam(rec, pid, lg), v, seasons: new Set(seasons.map(r => r.y)).size});
    }
  }
  return rows.sort((a, b) => (meta.low ? a.v - b.v : b.v - a.v) || (a.y || 0) - (b.y || 0) || a.pid.localeCompare(b.pid)).slice(0, limit);
}
function singleSeasonBest(rec, {lg, tm, stat, kind = ['hr', 'h', 'rbi', 'avg', 'ops'].includes(stat) ? 'bat' : 'pit', before = Infinity}) {
  let best = null;
  for (const [pid, pr] of Object.entries(rec.players)) for (const r of pr.seasons || []) {
    if (!r.y || r.lg !== lg || r.tm !== tm || r.y >= before || !(kind === 'bat' ? r.b : r.p)) continue;
    const v = statValue(kind, stat, unpack(r.b, BAT_KEYS), unpack(r.p, PIT_KEYS), r.war || 0, r.pw || 0);
    if (v && (!best || v > best.v)) best = {pid, name: pr.name, y: r.y, v};
  }
  return best;
}
export const formatStat = (stat, v) => v == null ? '—' : stat === 'avg' || stat === 'ops' ? v.toFixed(3).replace(/^0\./, '.') : stat === 'era' ? v.toFixed(2) : stat === 'war' ? v.toFixed(1) : String(v);

// ---------------------------------------------------------------- Season close
/**
 * Called once when a league's regular season ends (before any postseason game), for every league.
 * Writes this season's regular-season lines into the records, picks the awards and posts the news.
 * Idempotent: a year that already has awards is skipped.
 */
export function closeRegularSeason(w, league, datas) {
  const rec = recordsOf(w), s = w.leagues[league], data = datas[league], year = s.year;
  if (year < rec.since) return null;
  rec.awards[league] ??= {};
  if (rec.awards[league][year]) return null;
  // 1. Season rows. Rate titles in the leaderboards need the qualifier, so it is stored with the row.
  const rows = seasonRows(s, data), teamRows = {};
  for (const r of rows) {
    let pr = rec.players[r.pid];
    const big = (r.b?.pa || 0) >= MIN_PA || (r.q?.outs || 0) >= MIN_OUTS;
    if (!pr && !big) continue;
    pr = rec.players[r.pid] ??= {name: r.p.name, league, teamId: r.tm, seasons: [], awards: [], retired: null, hof: null, draft: null};
    pr.name = r.p.name; pr.league = league; pr.teamId = r.tm;
    if (r.p.jersey_number) pr.no = String(r.p.jersey_number);
    if (pr.seasons.some(x => x.y === year && x.lg === league)) continue;
    const g = teamGames(s, r.tm), row = {y: year, lg: league, tm: r.tm, war: r1(r.war), ...(seasonGames(s) !== SEASON_GAMES ? {sg: seasonGames(s)} : {})};
    if (r.b) { row.b = packStats(r.b, BAT_KEYS); if (r.b.pa >= qualPA(g)) row.qb = 1; }
    if (r.q) { row.p = packStats(r.q, PIT_KEYS); row.pw = r1(r.pw || 0); if (r.q.outs >= qualOuts(g)) row.qp = 1; }
    pr.seasons.push(row);
    (teamRows[r.tm] ??= []).push({pid: r.pid, war: row.war});
  }
  // Milestones reached during the season are credited quietly (news only comes from the user's daily check).
  for (const r of rows) if (rec.players[r.pid]) newMilestones(rec, s, r.pid);
  // 2. Awards.
  const result = chooseAwards(rec, s, data, league, year);
  result.core = Object.fromEntries(Object.entries(teamRows).map(([tm, list]) => [tm, list.sort((a, b) => b.war - a.war || a.pid.localeCompare(b.pid)).slice(0, 5).map(x => x.pid)]));
  rec.awards[league][year] = result;
  for (const a of awardList(result)) rec.players[a.pid]?.awards.push({y: year, lg: league, id: a.id, ...(a.sub !== league ? {sub: a.sub} : {})});
  syncHonors(w);
  // 3. Effects and news.
  const user = w.leagues[w.userLeague], index = new Map(data.players.map(p => [p.id, p]));
  const name = pid => index.get(pid)?.name || rec.players[pid]?.name || pid;
  const club = tm => data.teams.find(t => t.id === tm)?.zh || tm;
  if (league === w.userLeague && s.teamId) {
    const mine = awardList(result).filter(a => index.get(a.pid) && teamOf(s, index.get(a.pid)) === s.teamId);
    const fans = s.fans;
    if (fans) {
      const delta = (mine.some(a => a.id === 'mvp' || a.id === 'pitcher') ? 3 : 0) + (mine.some(a => a.id === 'roy') ? 1 : 0);
      if (delta) fans.sentiment = clamp((fans.sentiment ?? 50) + delta, 0, 100);
    }
    s.clubAwards = mine.map(a => ({id: a.id, sub: a.sub, pid: a.pid, name: name(a.pid), homegrown: a.id === 'mvp' && homegrown(rec, a.pid, league, s.teamId), ...(a.id === 'mvp' && rec.players[a.pid]?.draft?.user ? {drafted: true} : {})}));
    // v4.2 慧眼: a player this GM drafted in round 3 or later has 15+ career WAR in this game world.
    s.draftHits = Object.entries(rec.players).filter(([pid, pr]) => pr.draft?.user && pr.draft.round >= 3 && careerTotals(rec, pid).nwar >= 15).map(([pid]) => pid);
    const lines = awardLines(result, league, name, club).map(l => ({...l, own: index.get(l.pid) && teamOf(s, index.get(l.pid)) === s.teamId}));
    addNews(s, {category: 'milestone', teamIds: mine.length ? [s.teamId] : [], playerIds: [...new Set(lines.map(l => l.pid).filter(Boolean))], title: `${year} 年度頒獎（遊戲模擬）`, text: `${LEAGUE_NAME[league]}例行賽結束，年度獎項出爐。${mine.length ? `本隊 ${mine.length} 項得獎。` : ''}獎項依本遊戲成績模擬選出，不是真實預測。`, lines});
    if (league === 'NPB' && result.pitcherVacant) addNews(s, {category: 'milestone', teamIds: [], title: `${year} 年澤村賞從缺`, text: `沒有先發投手同時達到 ${sawamuraLine(s).gs} 場先發、${sawamuraLine(s).w} 勝、防禦率 ${SAWAMURA.era.toFixed(2)} 以下與規定投球局數，本年度澤村賞從缺（遊戲模擬）。`});
    recordBreaks(rec, s, data, year);
    if (!s.aiOnly) rec.notices.push({type: 'awards', league, year});
  } else if (user && league !== w.userLeague) {
    const text = result.mvp.map(m => `${m.sub !== league ? SUB_NAME[m.sub] + ' ' : ''}${name(m.pid)}（${club(m.tm)}）`).join('、');
    if (text) addNews(user, {category: 'world', teamIds: [], title: `${LEAGUE_NAME[league]} ${year} 年度 MVP`, text: `${text}。遊戲模擬的年度獎項，詳見紀錄室。`});
  }
  return result;
}
/** The award news as lines: award name, sub-league, player, club. */
export function awardLines(result, league, name, club) {
  const lines = [], sub = x => x.sub !== league ? SUB_NAME[x.sub] + ' ' : '';
  for (const id of MAIN_AWARDS) for (const x of result[id] || []) lines.push({pid: x.pid, text: `${sub(x)}${awardName(id, league)}：${name(x.pid)}（${club(x.tm)}）`});
  if (league === 'NPB' && result.pitcherVacant) lines.push({pid: null, text: '澤村賞：從缺'});
  for (const k of TITLE_KEYS) for (const x of result.titles[k] || []) lines.push({pid: x.pid, text: `${sub(x)}${TITLE_LABEL[k]}：${name(x.pid)}（${k === 'avg' ? x.v.toFixed(3).replace(/^0\./, '.') : k === 'era' ? x.v.toFixed(2) : x.v}）`});
  for (const team of result.best || []) lines.push({pid: null, text: `${sub(team)}${bestTeamName(league)}：${team.slots.map(x => `${SLOT_LABEL[x.slot]} ${name(x.pid)}`).join('、')}`});
  return lines;
}
/** Three or more recorded seasons with this club (including this one). */
function homegrown(rec, pid, league, teamId) {
  const pr = rec.players[pid]; if (!pr) return false;
  return new Set(pr.seasons.filter(r => r.lg === league && r.tm === teamId).map(r => r.y)).size >= 3 || pr.draft?.tm === teamId;
}
/** News when one of the user's players sets a new single-season team record. */
function recordBreaks(rec, s, data, year) {
  const team = s.teamId, stats = [['bat', 'hr', '全壘打'], ['bat', 'h', '安打'], ['bat', 'rbi', '打點'], ['bat', 'avg', '打擊率'], ['bat', 'war', '打者 WAR'], ['pit', 'w', '勝投'], ['pit', 'sv', '救援'], ['pit', 'k', '三振'], ['pit', 'war', '投手 WAR']];
  const prior = Object.values(rec.players).some(pr => pr.seasons.some(r => r.lg === s.league && r.tm === team && r.y && r.y < year));
  if (!prior) return;
  for (const [kind, stat, label] of stats) {
    const now = leaderboard(rec, {lg: s.league, tm: team, kind, stat, scope: 'single', limit: 1})[0];
    if (!now || now.y !== year) continue;
    const old = singleSeasonBest(rec, {lg: s.league, tm: team, stat, kind, before: year});
    if (old && now.v <= old.v) continue;
    addNews(s, {category: 'milestone', teamIds: [team], playerIds: [now.pid], title: `${now.name} 刷新隊史單季${label}紀錄`, text: `${formatStat(stat, now.v)}${old ? `，超越 ${old.name}（${old.y}）的 ${formatStat(stat, old.v)}` : ''}。隊史紀錄從 ${rec.since} 年起計算（本遊戲世界）。`});
  }
}

/** Awards in the last two completed seasons raise contract asks: MVP or best pitcher +10%, others +5%. */
export function syncHonors(w) {
  const rec = recordsOf(w);
  for (const id of LEAGUES) {
    const s = w.leagues[id]; if (!s) continue;
    const last = s.phase === 'regular' ? s.year - 1 : s.year, honors = {};
    const pool = s.playerPool || null, ids = pool ? new Set(pool.map(p => p.id)) : null;
    for (const [pid, pr] of Object.entries(rec.players)) {
      if (ids && !ids.has(pid)) continue;
      const recent = (pr.awards || []).filter(a => a.y >= last - 1 && a.y <= last).map(a => ({y: a.y, id: a.id}));
      if (recent.length) honors[pid] = recent;
    }
    s.honors = honors;
  }
}

// ---------------------------------------------------------------- Phase changes
/** Watches a league's phase change on one simulated day (world.js calls this for every league). */
export function observeDay(w, league, before, datas, results = null) {
  const s = w.leagues[league];
  if (before.phase === 'regular' && results && league === w.userLeague) dailyRecords(w, s, datas[league], results);
  if (before.phase === 'regular' && s.phase !== 'regular') closeRegularSeason(w, league, datas);
  if (before.phase !== 'finished' && s.phase === 'finished' && s.champion) { const rec = recordsOf(w); (rec.champions[league] ??= {})[s.year] = s.champion; }
}

// ---------------------------------------------------------------- Retirements and retired numbers
const JERSEY_SEASONS = 6, JERSEY_WAR = 15;
export const CEREMONY_COST = 300000;
/** Why a retiring player deserves his number retired by this club, or null. */
export function jerseyCase(rec, pid, league, teamId) {
  const pr = rec.players[pid]; if (!pr) return null;
  const rows = pr.seasons.filter(r => r.lg === league && r.tm === teamId), years = new Set(rows.map(r => r.y));
  if (years.size < JERSEY_SEASONS) return null;
  const war = r1(rows.reduce((a, r) => a + (r.war || 0), 0));
  const big = pr.awards.some(a => a.id === 'mvp' || a.id === 'pitcher');
  const titles = Object.entries(rec.champions[league] || {}).filter(([y, tm]) => tm === teamId && rec.awards[league]?.[y]?.core?.[teamId]?.includes(pid)).map(([y]) => Number(y));
  if (rows.reduce((a, r) => a + tunedWar(r), 0) < JERSEY_WAR && !big && !titles.length) return null;
  return {seasons: years.size, war, big, titles};
}
export const retiredNumbersOf = (w, teamId) => (recordsOf(w).retiredNumbers[teamId] || []).map(x => String(x.no));
/**
 * Offseason bookkeeping after the yearly rollover. `retired` lists {id, name, teamId, league, no} for players who
 * retired (advanceSeason) and `gone` lists free agents who left the game. AI clubs retire numbers on their own;
 * the user's club gets a decision.
 */
export function recordRetirements(w, year, retired, gone = []) {
  const rec = recordsOf(w), user = w.leagues[w.userLeague];
  for (const r of [...retired, ...gone]) { const pr = rec.players[r.id]; if (pr && pr.retired == null) pr.retired = year; }
  for (const r of retired) {
    if (!r.no || !r.teamId || r.teamId === 'FA') continue;
    const why = jerseyCase(rec, r.id, r.league, r.teamId); if (!why) continue;
    const taken = rec.retiredNumbers[r.teamId] || [];
    if (taken.some(x => String(x.no) === String(r.no))) continue;
    if (r.league === w.userLeague && r.teamId === w.teamId) { rec.pendingNumbers.push({pid: r.id, name: r.name, no: String(r.no), teamId: r.teamId, league: r.league, year, ...why}); continue; }
    (rec.retiredNumbers[r.teamId] ??= []).push({no: String(r.no), pid: r.id, name: r.name, year});
    if (r.league === w.userLeague && user) addNews(user, {category: 'world', teamIds: [r.teamId], playerIds: [], title: `${r.name} 的背號 ${r.no} 退休`, text: `球團宣布永久保留 ${r.no} 號（本遊戲生涯在隊 ${why.seasons} 季，WAR ${why.war}）。`});
  }
}
/** The user's answer to a retired-number decision. Returns {ok, message}. */
export function decideNumber(w, pid, retire, moneyScale = 1) {
  const rec = recordsOf(w), i = rec.pendingNumbers.findIndex(x => x.pid === pid);
  if (i < 0) return {ok: false, message: '找不到這項決定。'};
  const item = rec.pendingNumbers[i], s = w.leagues[w.userLeague];
  rec.pendingNumbers.splice(i, 1);
  const fans = s.fans ??= {sentiment: 50, posts: [], seq: 0};
  if (retire) {
    const cost = Math.round(CEREMONY_COST * moneyScale / 10000) * 10000, f = s.finance?.[w.teamId];
    if (f) { f.cash -= cost; f.operatingCost = (f.operatingCost || 0) + cost; f.ledger?.unshift({day: s.day, type: 'ceremony', label: `引退儀式：${item.name}`, income: 0, salary: 0, cost, attendance: 0, net: -cost}); }
    (rec.retiredNumbers[item.teamId] ??= []).push({no: item.no, pid: item.pid, name: item.name, year: item.year});
    fans.sentiment = clamp((fans.sentiment ?? 50) + 4, 0, 100);
    const club = s.teams?.[w.teamId]; if (club) club.morale = clamp((club.morale ?? 50) + 3, 0, 100);
    addNews(s, {category: 'team', teamIds: [w.teamId], playerIds: [], title: `${item.name} 引退儀式：${item.no} 號永久退休`, text: `球團替 ${item.name} 舉辦引退儀式，${item.no} 號從此不再使用。球迷感動，更衣室氣氛上升。`});
    return {ok: true, cost, message: `${item.no} 號已退休。`};
  }
  fans.sentiment = clamp((fans.sentiment ?? 50) - 1, 0, 100);
  addNews(s, {category: 'team', teamIds: [w.teamId], playerIds: [], title: `${item.no} 號留給學弟`, text: `球團決定不退休 ${item.name} 的 ${item.no} 號，部分球迷有點失望。`});
  return {ok: true, message: `${item.no} 號保留給學弟。`};
}

// ---------------------------------------------------------------- Hall of Fame (one per league)
export const HOF_SEASONS = 6, HOF_LINE = 75, HOF_DROP = 5, HOF_MAX_YEARS = 10, HOF_MAX_CLASS = 3;
// Score that maps to the 75% line (spec start: 40). Tuned with tools/sim-records.mjs: smaller leagues have fewer star careers,
// so their line is lower; with 40 everywhere CPBL had no inductee in 15 seasons.
export const HOF_SCALE = {MLB: 40, NPB: 34, KBO: 32, CPBL: 26};
const HOF_MARKS = [['b', 'hr', 500], ['b', 'h', 2000], ['p', 'w', 200], ['p', 'sv', 300]];
/** Hall of Fame score: career WAR plus awards and big milestones. */
export function hofScore(rec, pid) {
  const pr = rec.players[pid], c = careerTotals(rec, pid), count = id => (pr?.awards || []).filter(a => a.id === id).length;
  const best = (pr?.awards || []).filter(a => a.id.startsWith('best:')).length, titles = (pr?.awards || []).filter(a => TITLE_KEYS.includes(a.id)).length;
  const marks = HOF_MARKS.filter(([k, s, n]) => (k === 'b' ? c.bat[s] : c.pit[s]) >= n).length;
  return r1(c.nwar + 8 * count('mvp') + 6 * count('pitcher') + 1.5 * best + titles + 3 * marks);
}
export const hofEligible = (rec, pid, year) => { const pr = rec.players[pid]; return !!pr && pr.retired != null && pr.retired <= year - 1 && !pr.hof && !pr.hofDropped && careerTotals(rec, pid).seasons >= HOF_SEASONS; };
/** Yearly vote, run once per year when the offseason opens (after every league has finished). */
export function hallOfFameVote(w, year, datas = null, scales = HOF_SCALE) {
  const rec = recordsOf(w);
  if (rec.hofYears.includes(year)) return null;
  rec.hofYears.push(year);
  const result = {};
  for (const lg of LEAGUES) {
    const ballot = rec.hofBallot[lg] ??= [];
    for (const [pid] of Object.entries(rec.players)) if (hofEligible(rec, pid, year) && homeLeague(rec, pid) === lg && !ballot.some(b => b.pid === pid)) ballot.push({pid, years: 0, last: null});
    const votes = ballot.map(b => ({b, score: hofScore(rec, b.pid), pct: clamp(Math.round(hofScore(rec, b.pid) / (scales[lg] || 40) * HOF_LINE + noise(rec, `hof|${lg}|${year}|${b.pid}`, 8)), 0, 99)}));
    votes.sort((a, b) => b.pct - a.pct || b.score - a.score || a.b.pid.localeCompare(b.b.pid));
    const inducted = [];
    for (const v of votes) {
      v.b.years++; v.b.last = v.pct;
      if (v.pct >= HOF_LINE && inducted.length < HOF_MAX_CLASS) { inducted.push(v); rec.players[v.b.pid].hof = {year, votes: v.pct, league: lg, team: mainTeam(rec, v.b.pid, lg)}; }
      else if (v.pct < HOF_DROP || v.b.years >= HOF_MAX_YEARS) rec.players[v.b.pid].hofDropped = year;
    }
    rec.hofBallot[lg] = ballot.filter(b => !rec.players[b.pid].hof && !rec.players[b.pid].hofDropped);
    result[lg] = {inducted: inducted.map(v => ({pid: v.b.pid, name: rec.players[v.b.pid].name, votes: v.pct, team: rec.players[v.b.pid].hof.team})), ballot: votes.length};
  }
  // News and a pop-up for the user's league; clubs cheer for their own.
  const user = w.leagues[w.userLeague], mine = result[w.userLeague];
  if (user && mine) {
    const clubName = tm => datas?.[w.userLeague]?.teams.find(t => t.id === tm)?.zh || tm || '';
    if (mine.inducted.length) {
      addNews(user, {category: 'milestone', teamIds: mine.inducted.map(x => x.team).filter(Boolean), title: `${year} ${LEAGUE_NAME[w.userLeague]}名人堂（遊戲模擬）`, text: `入選：${mine.inducted.map(x => `${x.name}（${clubName(x.team)}，得票 ${x.votes}%）`).join('、')}。依本遊戲生涯成績模擬投票，不是真實名人堂。`});
      if (mine.inducted.some(x => x.team === w.teamId) && user.fans) user.fans.sentiment = clamp((user.fans.sentiment ?? 50) + 2, 0, 100);
      rec.notices.push({type: 'hof', league: w.userLeague, year});
    } else if (mine.ballot) addNews(user, {category: 'milestone', teamIds: [], title: `${year} ${LEAGUE_NAME[w.userLeague]}名人堂：今年沒有人入選`, text: `${mine.ballot} 名候選人都沒有達到 ${HOF_LINE}% 得票（遊戲模擬）。`});
  }
  return result;
}
export const hofMembers = (rec, lg) => Object.entries(rec.players).filter(([, pr]) => pr.hof?.league === lg).map(([pid, pr]) => ({pid, ...pr.hof, name: pr.name})).sort((a, b) => b.year - a.year || b.votes - a.votes);
/** Current ballot with scores (for the records room). */
export function hofCandidates(rec, lg, year) {
  const list = (rec.hofBallot[lg] || []).map(b => ({pid: b.pid, name: rec.players[b.pid]?.name, years: b.years, last: b.last, score: hofScore(rec, b.pid)}));
  for (const [pid] of Object.entries(rec.players)) if (hofEligible(rec, pid, year + 1) && homeLeague(rec, pid) === lg && !list.some(x => x.pid === pid)) list.push({pid, name: rec.players[pid].name, years: 0, last: null, score: hofScore(rec, pid), next: true});
  return list.sort((a, b) => b.score - a.score || a.pid.localeCompare(b.pid));
}

// ---------------------------------------------------------------- Save size
/**
 * Keeps the records small: players retired five or more years ago with under 3 career WAR and no awards keep one
 * row per club (season totals merged, y = 0) instead of one row per season.
 */
export function compactRecords(w, year) {
  const rec = recordsOf(w); let merged = 0;
  for (const pr of Object.values(rec.players)) {
    if (pr.retired == null || pr.retired > year - 5 || pr.awards.length || pr.compact) continue;
    const war = pr.seasons.reduce((a, r) => a + tunedWar(r), 0); if (war >= 3) continue;
    const groups = new Map();
    for (const r of pr.seasons) {
      const k = r.lg + '|' + r.tm, g = groups.get(k) || {y: 0, n: 0, lg: r.lg, tm: r.tm, war: 0};
      g.n++; g.nw = r1((g.nw || 0) + tunedWar(r)); g.war = r1(g.war + (r.war || 0));
      if (r.b) g.b = addInto(g.b || [], r.b);
      if (r.p) { g.p = addInto(g.p || [], r.p); g.pw = r1((g.pw || 0) + (r.pw || 0)); }
      groups.set(k, g);
    }
    pr.seasons = [...groups.values()]; pr.compact = true; merged++;
  }
  return merged;
}
/** Seasons played in this game world (merged rows count their seasons). */
export const seasonCount = pr => (pr?.seasons || []).reduce((a, r) => a + (r.y ? 0 : (r.n || 1)), 0) + new Set((pr?.seasons || []).filter(r => r.y).map(r => r.y)).size;

/** Award badges for a player card: newest first ("2029 MVP", "2×最佳陣容"). */
export function awardBadges(rec, pid) {
  const pr = rec?.players?.[pid]; if (!pr?.awards?.length) return [];
  const main = pr.awards.filter(a => MAIN_AWARDS.includes(a.id)).sort((a, b) => b.y - a.y).map(a => ({text: `${a.y} ${awardName(a.id, a.lg)}`, id: a.id}));
  const best = pr.awards.filter(a => a.id.startsWith('best:')), titles = pr.awards.filter(a => TITLE_KEYS.includes(a.id));
  const grouped = [];
  if (best.length) grouped.push({text: `${best.length > 1 ? best.length + '×' : best[0].y + ' '}${bestTeamName(best[0].lg)}`, id: 'best'});
  const byTitle = {}; for (const a of titles) (byTitle[a.id] ??= []).push(a);
  for (const [id, list] of Object.entries(byTitle)) grouped.push({text: `${list.length > 1 ? list.length + '×' : list[0].y + ' '}${TITLE_LABEL[id]}`, id});
  return [...(pr.hof ? [{text: `${pr.hof.year} 名人堂`, id: 'hof'}] : []), ...main, ...grouped];
}

export {LEAGUE_NAME as RECORD_LEAGUE_NAME, playerAge};
