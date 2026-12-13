// v4.3 calibration: league-vs-league win rates in the international sandbox, and Asia Series odds.
// Not part of npm test. Usage: node tools/sim-interleague.mjs [games per pairing] [tournaments]
import fs from 'node:fs';
import * as W from '../dist/world.js?v=47';
import * as I from '../dist/intl.js?v=47';
import {random, idHash, overall, teamOf} from '../dist/engine.js?v=47';

const N = Number(process.argv[2] || 600), T = Number(process.argv[3] || 300);
const raw = id => JSON.parse(fs.readFileSync(new URL(`../dist/data/roster_${id.toLowerCase()}.json`, import.meta.url), 'utf8'));
const bases = Object.fromEntries(W.LEAGUE_ORDER.map(id => [id, W.toWorldScale(id, raw(id))]));
const w = W.makeWorld(bases, 'NPB', 'npb:t', 777), datas = W.worldDatas(w, bases);
const rng = {rng: 99991};
const pick = list => list[Math.floor(random(rng) * list.length)];
const strength = (lg, id) => { const s = w.leagues[lg]; const r = datas[lg].players.filter(p => teamOf(s, p) === id).map(overall).sort((a, b) => b - a).slice(0, 26); return r.reduce((a, b) => a + b, 0) / r.length; };

console.log(`各聯盟隨機兩隊對戰，每組 ${N} 場（左邊聯盟的勝率）`);
const L = W.LEAGUE_ORDER;
for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
  let win = 0, runs = [0, 0];
  for (let k = 0; k < N; k++) {
    const a = pick(datas[L[i]].teams).id, b = pick(datas[L[j]].teams).id;
    const sb = I.makeSandbox(w, datas, [{lg: L[i], id: a}, {lg: L[j], id: b}], Math.floor(random(rng) * 4294967296));
    const home = random(rng) < .5, g = home ? I.sandboxGame(sb, b, a) : I.sandboxGame(sb, a, b);
    if (g.winner === a) win++;
    const sa = g.away === a ? 0 : 1; runs[0] += g.score[sa]; runs[1] += g.score[1 - sa];
  }
  console.log(`${W.LEAGUE_SHORT[L[i]]} 對 ${W.LEAGUE_SHORT[L[j]]}：${(win / N * 100).toFixed(1)}%（場均得分 ${(runs[0] / N).toFixed(2)} : ${(runs[1] / N).toFixed(2)}）`);
}

// Asia Series odds: each league's champion drawn from its three strongest clubs (by top-26 overall).
const top3 = lg => datas[lg].teams.map(t => [t.id, strength(lg, t.id)]).sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => x[0]);
const pools = Object.fromEntries(I.ASIA_LEAGUES.map(lg => [lg, top3(lg)]));
const titles = {NPB: 0, KBO: 0, CPBL: 0};
for (let k = 0; k < T; k++) {
  const ww = structuredClone(w);
  for (const lg of I.ASIA_LEAGUES) ww.leagues[lg].champion = pick(pools[lg]);
  ww.year = 3000 + k;
  ww.records = {seed: String(k), notices: [], players: {}};
  const a = I.playAsiaSeries(ww, datas);
  titles[a.teams.find(t => t.id === a.champion).lg]++;
}
console.log(`亞洲大賽 ${T} 屆（各聯盟冠軍從前三強抽）：` + I.ASIA_LEAGUES.map(lg => `${W.LEAGUE_SHORT[lg]} ${(titles[lg] / T * 100).toFixed(0)}%`).join('、'));
