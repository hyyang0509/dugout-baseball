// DUGOUT v4.2: amateur draft and prospect development.
// The draft runs in the offseason. Every league gets a generated draft class (fictional prospects)
// and an order from regular-season win percentage. The user's league stops when the user's club
// is on the clock; the other leagues finish at once. Randomness comes from the draft's own seeded
// stream (draft.rng) so the existing season streams are not disturbed.
import {random, idHash, hasBat, hasPitch, overall, ovr, positionsOf, primaryPosition, worldRating, rookieName, rookieNumber, teamOf, teamStrategy, addNews, LEAGUE_PAY, playerAge, developmentCeiling, potential} from './engine.js?v=49';
import {LEAGUE_ORDER, LEAGUE_NAME, userSeason, worldDatas, scoutCost} from './world.js?v=49';
import {recordsOf, careerTotals} from './records.js?v=49';
import {scoutNote} from './draftnotes.js?v=49';

export const DRAFT_VERSION = 1;
/** Rounds per league (game setting). */
export const DRAFT_ROUNDS = {MLB: 3, NPB: 4, KBO: 4, CPBL: 6};
/** Prospects per pick in a class. */
export const CLASS_FACTOR = 1.6;
/** Where prospects come from (share of the class). hs = 高中 18, col = 大學 21–22, pro = 社會人 23–24. */
export const DRAFT_SOURCE = {MLB: {hs: .4, col: .6, pro: 0}, NPB: {hs: .4, col: .4, pro: .2}, KBO: {hs: .7, col: .3, pro: 0}, CPBL: {hs: .3, col: .5, pro: .2}};
export const SOURCE_LABEL = {hs: '高中', col: '大學', pro: '社會人'};
/** Starting ability by source, league scale. */
const ABILITY = {hs: [34, 46], col: [38, 50], pro: [42, 54]};
/** Signing bonus (game setting, US$ at MLB pay; other leagues scale by LEAGUE_PAY): first and last pick of each round. */
export const DRAFT_BONUS = [[5000000, 2000000], [1200000, 700000], [500000, 300000], [250000, 150000]];
/** Roster limit used for the draft (game setting). AI clubs above it release old players on expiring deals. */
export const ROSTER_CAP = {MLB: 42, NPB: 70, KBO: 70, CPBL: 90};
export const FREE_REPORTS = 6, ASSISTANT_REPORTS = 2, MAX_REPORTS = 20, WISHLIST_MAX = 10;
export const FOCUS_MAX = 3, FOCUS_COST = 100000;
const AI_WEIGHT = {rebuilding: .8, balanced: .65, contender: .5};
// v4.3.1: grades follow the realistic class below. A ≈ star ceiling, B ≈ above-average regular,
// C ≈ average regular, D ≈ bench, bullpen or organisational depth.
const GRADE = [[62, 'A'], [54, 'B'], [47, 'C'], [-Infinity, 'D']];
export const gradeOf = pot => GRADE.find(([line]) => pot >= line)[1];
const isPitcherOnly = p => hasPitch(p) && !hasBat(p);
const money = n => Math.round(n / 10000) * 10000;

/** League minimum salary (game setting): what a draftee earns. */
export const minSalary = league => Math.max(30000, money(250000 * (LEAGUE_PAY[league] ?? 1)));
/** Signing bonus for an overall pick (0-based) in a league with `teams` clubs. */
export function draftBonus(league, index, teams) {
  const round = Math.floor(index / teams), [hi, lo] = DRAFT_BONUS[Math.min(round, DRAFT_BONUS.length - 1)];
  const t = teams > 1 ? (index % teams) / (teams - 1) : 0;
  return Math.max(10000, money((hi + (lo - hi) * t) * (LEAGUE_PAY[league] ?? 1)));
}
/** Is this player a prospect? Age 24 or younger and under 130 AB (bats) or 50 IP (arms) in this game world. */
export function isProspect(rec, p, age) {
  if (age > 24) return false;
  const c = careerTotals(rec, p.id);
  return isPitcherOnly(p) ? c.pit.outs < 150 : c.bat.ab < 130;
}

// ---- Draft class --------------------------------------------------------------
function pick(d, xs) { return xs[Math.floor(random(d) * xs.length)]; }
function sourceOf(d, league) {
  const mix = DRAFT_SOURCE[league] || DRAFT_SOURCE.MLB; let u = random(d);
  for (const k of ['hs', 'col', 'pro']) { if (u < mix[k]) return k; u -= mix[k]; }
  return 'col';
}
function makeProspect(d, league, year, n, templates, taken) {
  const src = sourceOf(d, league);
  const age = src === 'hs' ? 18 : src === 'col' ? 21 + Math.floor(random(d) * 2) : 23 + Math.floor(random(d) * 2);
  const pitcher = random(d) < .5, t = pick(d, pitcher ? templates.p : templates.b);
  const [lo, hi] = ABILITY[src], ratings = {};
  for (const key of Object.keys(t.ratings)) ratings[key] = worldRating(league, key, lo + Math.floor(random(d) * (hi - lo + 1)));
  // Hidden potential on the league scale, like a scouting future value (50 = average regular).
  // v4.3.1: was 50–80 (every MLB draftee showed 70+ and 3% showed 100); real classes are mostly depth.
  const u = random(d), pot = u < .03 ? 62 + Math.floor(random(d) * 9) : u < .18 ? 54 + Math.floor(random(d) * 8) : 40 + Math.floor(random(d) * 14);
  const b = random(d), bloom = b < .2 ? 'early' : b < .8 ? 'normal' : 'late';
  const name = rookieName(d, league, taken);
  return {id: `draft:${year}:${league}:${n}`, name: `${name}*`, team_id: null, league, origin: {NPB: 'JPN', KBO: 'KOR', CPBL: 'TWN'}[league] || 'INTL',
    position: pitcher ? t.position : primaryPosition(t), positions: [...positionsOf(t)], role: t.role ?? null, ratings,
    birth_date: `${year - age}-07-01`, bats: t.bats || 'R', throws: t.throws || 'R', status: 'Active', simulated: true, rookieYear: year,
    developmentPotential: worldRating(league, 'contact', pot), ceilingModel: 2, bloom, draftSource: src, draftYear: year, draftPot: pot};
}
function templatesOf(players) {
  const b = players.filter(p => hasBat(p) && !hasPitch(p)), p = players.filter(isPitcherOnly);
  return {b: b.length ? b : players.filter(hasBat), p: p.length ? p : players.filter(hasPitch)};
}
/** Position group used for roster needs. */
const groupOf = p => isPitcherOnly(p) ? (p.role === 'SP' ? 'SP' : 'RP') : primaryPosition(p);

/** Builds the draft for every league. Called by startOffseason. */
export function makeDraft(w, datas, year = w.year + 1) {
  const d = {version: DRAFT_VERSION, year, rng: (idHash(`${w.records?.seed || w.createdAt || ''}|${year}`, 'draft') || 1), leagues: {}, scouted: {}, reports: 0, paid: 0, wishlist: [], userLeague: w.userLeague, userTeam: w.teamId || null, newsDone: false};
  const taken = new Set(LEAGUE_ORDER.flatMap(id => datas[id].players.map(p => p.name.replace(/（.*）$|\*$/, ''))));
  for (const lg of LEAGUE_ORDER) {
    const s = w.leagues[lg], data = datas[lg], teams = data.teams.map(t => t.id).filter(id => s.teams[id]);
    const rounds = DRAFT_ROUNDS[lg] || 3, size = Math.round(teams.length * rounds * CLASS_FACTOR);
    const templates = templatesOf(data.players);
    const pool = Array.from({length: size}, (_, i) => makeProspect(d, lg, year, i + 1, templates, taken));
    // Worst record picks first; ties are broken by a draw. Every round uses the same order.
    const tie = Object.fromEntries(teams.map(id => [id, random(d)]));
    const pct = id => { const t = s.teams[id], g = (t.w || 0) + (t.l || 0); return g ? t.w / g : .5; };
    const order = [...teams].sort((a, b) => pct(a) - pct(b) || tie[a] - tie[b]);
    // Position counts at the start of the draft, for AI needs.
    const counts = {};
    for (const p of data.players) { const tm = teamOf(s, p); if (!s.teams[tm]) continue; const g = groupOf(p); (counts[tm] ??= {})[g] = (counts[tm][g] || 0) + 1; }
    d.leagues[lg] = {rounds, order, pool, picks: [], log: [], counts};
  }
  return d;
}
export const draftOf = w => w?.offseason?.draft || null;
export const totalPicks = L => L.order.length * L.rounds;
export const draftDone = L => L.picks.length >= totalPicks(L);
/** Who is on the clock: {round, pick, overall, teamId} or null when the league is done. */
export function onClock(L) {
  if (draftDone(L)) return null;
  const i = L.picks.length, n = L.order.length;
  return {round: Math.floor(i / n) + 1, pick: i % n + 1, overall: i + 1, teamId: L.order[i % n]};
}
export const isTaken = (L, pid) => L.picks.some(x => x.pid === pid);
export const available = L => L.pool.filter(p => !isTaken(L, p.id));
export const userOnClock = (w) => { const d = draftOf(w), L = d?.leagues[d.userLeague], c = L && onClock(L); return !!c && c.teamId === d.userTeam; };

// ---- Scouting reports ------------------------------------------------------------
// Errors are fixed per prospect (hash of id + key), like world.js fuzz(). About 1 in 20 prospects is badly misread.
function potError(id) {
  const h = idHash(id, 'draftpot');
  if (h % 100 < 5) { const mag = 12 + (h >>> 8) % 5; return (h >>> 16) & 1 ? mag : -mag; }
  return ((h >>> 8) % 17) - 8;
}
const ovrError = id => (idHash(id, 'draftovr') % 11) - 5;
const shrink = e => Math.max(-3, Math.min(3, Math.round(e * 3 / 8)));
export const isScouted = (d, pid) => !!d?.scouted?.[pid];
/** What the user sees about a prospect. pot is on the league scale (graded); ranges are on the world scale. */
export function prospectReport(d, p) {
  const scouted = isScouted(d, p.id), pe = scouted ? shrink(potError(p.id)) : potError(p.id), oe = scouted ? Math.max(-3, Math.min(3, ovrError(p.id))) : ovrError(p.id);
  const pot = p.draftPot + pe, width = scouted ? 2 : 4;
  const now = ovr(p) + oe, ow = scouted ? 2 : 4;
  const lg = p.league;
  return {scouted, grade: gradeOf(pot), pot, potLow: worldRating(lg, 'contact', pot - width), potHigh: worldRating(lg, 'contact', pot + width), potMid: worldRating(lg, 'contact', pot),
    ovr: now, ovrLow: now - ow, ovrHigh: now + ow, note: scouted ? scoutNote(p) : ''};
}
export const freeReports = w => FREE_REPORTS + (userSeason(w)?.assistant ? ASSISTANT_REPORTS : 0);
export const reportCost = w => Math.max(1000, Math.round(scoutCost(w) * .5 / 1000) * 1000);
/** Sends a scout to a prospect in the user's league. Free for the first reports, then paid; at most 20. */
export function scoutProspect(w, pid) {
  const d = draftOf(w); if (!d) return {ok: false, reason: '目前沒有選秀。'};
  const L = d.leagues[d.userLeague], p = L?.pool.find(x => x.id === pid);
  if (!p) return {ok: false, reason: '找不到這名候選人。'};
  if (isScouted(d, pid)) return {ok: false, reason: '已經有這名候選人的球探報告。'};
  if (d.reports >= MAX_REPORTS) return {ok: false, reason: `每屆最多 ${MAX_REPORTS} 份球探報告。`};
  let cost = 0;
  if (d.reports >= freeReports(w)) {
    const s = userSeason(w), f = s.finance[w.teamId]; cost = reportCost(w);
    if (f.cash < cost) return {ok: false, reason: '球團現金不足。'};
    f.cash -= cost; f.operatingCost = (f.operatingCost || 0) + cost;
    f.ledger?.unshift({day: s.day, type: 'scouting', label: `選秀球探報告：${p.name}`, income: 0, salary: 0, cost, attendance: 0, net: -cost});
    d.paid += cost;
  }
  d.reports++; d.scouted[pid] = true;
  return {ok: true, cost};
}

// ---- Picks ----------------------------------------------------------------------
const aiError = (pid, teamId) => (idHash(pid, 'draftai|' + teamId) % 11) - 5;
function needBonus(L, teamId, p) {
  const g = groupOf(p), teams = Object.keys(L.counts), avg = teams.reduce((a, t) => a + (L.counts[t][g] || 0), 0) / Math.max(1, teams.length);
  return (L.counts[teamId]?.[g] || 0) < avg ? 2 : 0;
}
function aiChoice(w, datas, lg, teamId) {
  const L = w.offseason.draft.leagues[lg], s = w.leagues[lg];
  const weight = AI_WEIGHT[teamStrategy(s, datas[lg], teamId)] ?? .65;
  let best = null, score = -Infinity;
  for (const p of available(L)) {
    const v = (p.developmentPotential + aiError(p.id, teamId)) * weight + overall(p) * (1 - weight) + needBonus(L, teamId, p);
    if (v > score) { score = v; best = p; }
  }
  return best;
}
/** The chief assistant's pick for the user: the report he trusts, his style, and the roster's needs. */
export function assistantChoice(w) {
  const d = draftOf(w), L = d.leagues[d.userLeague], a = userSeason(w).assistant;
  const skill = a?.skill ?? 3, style = a?.style;
  const weight = style === 'scout' ? .8 : style === 'winnow' ? .5 : .65;
  let best = null, score = -Infinity;
  for (const p of available(L)) {
    const r = prospectReport(d, p), noise = ((idHash(p.id, 'draftasst|' + (a?.id || '')) % 11) - 5) * (5 - Math.min(5, skill)) / 3;
    const v = (r.potMid + noise) * weight + r.ovr * (1 - weight) + needBonus(L, d.userTeam, p);
    if (v > score) { score = v; best = p; }
  }
  return best;
}
function teamName(w, datas, lg, id) { return datas?.[lg]?.teams.find(t => t.id === id)?.zh || id; }
function commit(w, datas, lg, p, how) {
  const d = w.offseason.draft, L = d.leagues[lg], c = onClock(L);
  if (!c) throw new Error('本屆選秀已經結束。');
  if (!p || isTaken(L, p.id) || !L.pool.some(x => x.id === p.id)) throw new Error('這名候選人已被選走。');
  const r = prospectReport(d, p);
  L.picks.push({round: c.round, pick: c.pick, overall: c.overall, teamId: c.teamId, pid: p.id, how, report: {grade: r.grade, pot: r.potMid, ovr: r.ovr}});
  const g = groupOf(p); (L.counts[c.teamId] ??= {})[g] = (L.counts[c.teamId][g] || 0) + 1;
  if (lg === d.userLeague) L.log.unshift(`第 ${c.round} 輪第 ${c.pick} 順位　${teamName(w, datas, lg, c.teamId)}：${p.name}（${SOURCE_LABEL[p.draftSource]}・${positionLabel(p)}）`);
  return c;
}
export const positionLabel = p => isPitcherOnly(p) ? (p.role === 'SP' ? '先發投手' : '後援投手') : primaryPosition(p);
/** AI clubs pick until the user's club is on the clock (or the league is done). */
export function runAI(w, datas, lg) {
  const d = w.offseason.draft, L = d.leagues[lg];
  for (let c = onClock(L); c && !(lg === d.userLeague && c.teamId === d.userTeam); c = onClock(L)) commit(w, datas, lg, aiChoice(w, datas, lg, c.teamId), 'ai');
  if (lg === d.userLeague && draftDone(L)) draftNews(w, datas);
}
/** Opens the draft: makes the classes, runs the other leagues to the end and the user's league to the user's first pick. */
export function openDraft(w, datas) {
  w.offseason.draft = makeDraft(w, datas, w.offseason.year + 1);
  for (const lg of LEAGUE_ORDER) runAI(w, datas, lg);
  return w.offseason.draft;
}
function userPickGuard(w) {
  const d = draftOf(w); if (!d) throw new Error('目前沒有選秀。');
  if (!userOnClock(w)) throw new Error('還沒輪到你的球隊。');
  return d;
}
/** The user's pick. */
export function draftPlayer(w, bases, pid) {
  const d = userPickGuard(w), datas = worldDatas(w, bases), L = d.leagues[d.userLeague];
  commit(w, datas, d.userLeague, L.pool.find(p => p.id === pid), 'user');
  d.wishlist = d.wishlist.filter(id => id !== pid);
  runAI(w, datas, d.userLeague);
}
/** 交給助理選: one pick by the assistant. */
export function assistantPick(w, bases) {
  const d = userPickGuard(w), datas = worldDatas(w, bases);
  const p = assistantChoice(w); commit(w, datas, d.userLeague, p, 'assistant');
  d.wishlist = d.wishlist.filter(id => id !== p.id);
  runAI(w, datas, d.userLeague);
  return p;
}
/** 依我的清單自動選完: wishlist order, taken names skipped; the assistant picks once the list runs out. */
export function autoDraft(w, bases, datas = worldDatas(w, bases)) {
  const d = draftOf(w); if (!d) return;
  const L = d.leagues[d.userLeague];
  for (let guard = 0; guard < 400 && !draftDone(L); guard++) {
    if (!userOnClock(w)) { runAI(w, datas, d.userLeague); continue; }
    const next = d.wishlist.map(id => L.pool.find(p => p.id === id)).find(p => p && !isTaken(L, p.id));
    const p = next || assistantChoice(w);
    commit(w, datas, d.userLeague, p, next ? 'list' : 'assistant');
    d.wishlist = d.wishlist.filter(id => id !== p.id);
    runAI(w, datas, d.userLeague);
  }
  for (const lg of LEAGUE_ORDER) runAI(w, datas, lg);
}
/** Adds or removes a prospect on the user's wishlist (at most 10), or moves it up/down. */
export function setWish(w, pid, action = 'toggle') {
  const d = draftOf(w); if (!d) return {ok: false, reason: '目前沒有選秀。'};
  const list = d.wishlist, i = list.indexOf(pid);
  if (action === 'toggle') {
    if (i >= 0) { list.splice(i, 1); return {ok: true}; }
    if (list.length >= WISHLIST_MAX) return {ok: false, reason: `願望清單最多 ${WISHLIST_MAX} 人。`};
    if (isTaken(d.leagues[d.userLeague], pid)) return {ok: false, reason: '這名候選人已被選走。'};
    list.push(pid); return {ok: true};
  }
  if (i < 0) return {ok: false, reason: '不在清單上。'};
  const j = action === 'up' ? i - 1 : i + 1;
  if (j < 0 || j >= list.length) return {ok: true};
  [list[i], list[j]] = [list[j], list[i]];
  return {ok: true};
}
/** One news item when the user's league finishes: every first-round pick, plus all of the user's picks. */
function draftNews(w, datas) {
  const d = w.offseason.draft; if (d.newsDone) return;
  d.newsDone = true;
  const lg = d.userLeague, L = d.leagues[lg], s = w.leagues[lg], byId = new Map(L.pool.map(p => [p.id, p]));
  const first = L.picks.filter(x => x.round === 1).map(x => `${x.pick}. ${teamName(w, datas, lg, x.teamId)} ${byId.get(x.pid).name}`);
  const mine = L.picks.filter(x => x.teamId === d.userTeam).map(x => `第 ${x.round} 輪第 ${x.pick} 順位 ${byId.get(x.pid).name}（${SOURCE_LABEL[byId.get(x.pid).draftSource]}・${positionLabel(byId.get(x.pid))}）`);
  addNews(s, {category: 'world', teamIds: d.userTeam ? [d.userTeam] : [], title: `${d.year} ${LEAGUE_NAME[lg]}選秀會結束`, text: `虛構新人選秀（遊戲模擬）。共 ${L.picks.length} 人被指名。`, lines: [{pid: null, text: '第 1 輪：' + first.join('、')}, ...(mine.length ? [{pid: null, text: '本隊指名：' + mine.join('、')}] : [])]});
}

// ---- Joining the clubs ------------------------------------------------------------
/** Draftees ready for advanceSeason, per league, with their contract terms and bonuses. */
export function draftees(w, retiredNumbers = {}) {
  const d = draftOf(w); if (!d) return null;
  const out = {};
  for (const lg of LEAGUE_ORDER) {
    const L = d.leagues[lg], byId = new Map(L.pool.map(p => [p.id, p])), n = L.order.length;
    out[lg] = L.picks.map(x => {
      // The hidden draft values stay with the draft; the player keeps his bloom and draft year.
      const {draftPot, draftSource, ...rest} = byId.get(x.pid);
      const p = {...rest, team_id: x.teamId, jersey_number: rookieNumber(d, retiredNumbers[x.teamId])};
      return {player: p, pick: x, bonus: draftBonus(lg, x.overall - 1, n), salary: minSalary(lg)};
    });
  }
  return out;
}
/** Draft history for the records room: records.draft[lg][year] and records.players[pid].draft. */
export function recordDraft(out, d) {
  const rec = recordsOf(out); rec.draft ??= {};
  for (const lg of LEAGUE_ORDER) {
    const L = d.leagues[lg], byId = new Map(L.pool.map(p => [p.id, p]));
    (rec.draft[lg] ??= {})[d.year] = L.picks.map(x => ({round: x.round, pick: x.pick, teamId: x.teamId, pid: x.pid, name: byId.get(x.pid).name, report: {grade: x.report.grade, pot: x.report.pot, ovr: x.report.ovr}, ...(x.teamId === d.userTeam && lg === d.userLeague ? {user: true} : {})}));
    for (const x of L.picks) {
      const p = byId.get(x.pid);
      const pr = rec.players[x.pid] ??= {name: p.name, league: lg, teamId: x.teamId, seasons: [], awards: []};
      pr.draft = {y: d.year, lg, round: x.round, pick: x.pick, tm: x.teamId, ...(x.teamId === d.userTeam && lg === d.userLeague ? {user: true} : {})};
    }
  }
}
/** "2028 年第 1 輪第 3 順位" for a player card. */
export function draftLine(rec, pid, teamId) {
  const x = rec?.players?.[pid]?.draft; if (!x) return '';
  return `${x.y} 年第 ${x.round} 輪第 ${x.pick} 順位${x.tm === teamId ? '（本隊指名）' : ''}`;
}

// ---- Focus development ------------------------------------------------------------
/** Marks up to three prospects on the user's club for extra training (s.focusPlayers). */
export function setFocus(s, data, pid, on) {
  const list = s.focusPlayers ??= [];
  if (!on) { s.focusPlayers = list.filter(id => id !== pid); return {ok: true}; }
  if (list.includes(pid)) return {ok: true};
  if (list.length >= FOCUS_MAX) return {ok: false, reason: `重點培育最多 ${FOCUS_MAX} 人。`};
  const p = data.players.find(x => x.id === pid);
  if (!p || teamOf(s, p) !== s.teamId) return {ok: false, reason: '只能指定本隊球員。'};
  list.push(pid); return {ok: true};
}
export const focusCost = s => Math.max(10000, money(FOCUS_COST * (LEAGUE_PAY[s.league] ?? 1)));

// ---- Prospect rankings ------------------------------------------------------------
/** Prospects of a league (or one club), best potential first. Same-league potentials are exact. */
export function prospectRanking(w, s, data, {teamId = null, limit = 30} = {}) {
  const rec = recordsOf(w), focus = new Set(s.focusPlayers || []);
  return data.players.filter(p => { const tm = teamOf(s, p); return s.teams[tm] && (!teamId || tm === teamId); })
    .map(p => ({p, age: playerAge(s, p)})).filter(x => isProspect(rec, x.p, x.age))
    .map(({p, age}) => ({p, age, teamId: teamOf(s, p), ovr: ovr(p), pot: potential(p, s), ceiling: developmentCeiling(p), draft: rec.players[p.id]?.draft || null, focus: focus.has(p.id)}))
    .sort((a, b) => b.pot - a.pot || b.ovr - a.ovr || a.p.id.localeCompare(b.p.id)).slice(0, limit);
}
