// v4.2 calibration (not part of npm test): plays a world for N seasons with no user input and prints,
// per year and league, roster sizes (min/avg/max), the average rating of every club's top 26 players
// and of all players, plus retirements, draftees and AI releases.
// Usage: node tools/sim-draft.mjs [seasons=15] [league=CPBL] [seed=7]
import fs from 'node:fs';
import * as W from '../dist/world.js?v=46';
import * as O from '../dist/offseason.js?v=46';
import {resolveEvent, teamOf, overall} from '../dist/engine.js?v=46';

const [N = 15, league = 'CPBL', seed = 7] = process.argv.slice(2).map((v, i) => i === 1 ? v : Number(v));
const raw = id => JSON.parse(fs.readFileSync(new URL(`../dist/data/roster_${id.toLowerCase()}.json`, import.meta.url), 'utf8'));
const bases = Object.fromEntries(W.LEAGUE_ORDER.map(id => [id, W.toWorldScale(id, raw(id))]));
let w = W.makeWorld(bases, league, bases[league].teams[0].id, seed);
const avg = xs => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
function snapshot(w) {
  const datas = W.worldDatas(w, bases), out = {};
  for (const lg of W.LEAGUE_ORDER) {
    const s = w.leagues[lg], sizes = [], tops = [], all = [];
    for (const t of datas[lg].teams) {
      const roster = datas[lg].players.filter(p => teamOf(s, p) === t.id).map(overall).sort((a, b) => b - a);
      sizes.push(roster.length); tops.push(avg(roster.slice(0, 26))); all.push(...roster);
    }
    out[lg] = {min: Math.min(...sizes), avg: avg(sizes), max: Math.max(...sizes), top: avg(tops), all: avg(all)};
  }
  return out;
}
const first = snapshot(w), t0 = Date.now();
console.log('start', W.LEAGUE_ORDER.map(lg => `${lg} ${first[lg].min}/${first[lg].avg.toFixed(1)}/${first[lg].max} top26 ${first[lg].top.toFixed(2)} all ${first[lg].all.toFixed(2)}`).join(' | '));
let prev = first;
for (let y = 0; y < N; y++) {
  for (let i = 0; i < 400 && W.userSeason(w).phase !== 'finished'; i++) {
    const u = W.userSeason(w); if (u.event) resolveEvent(u, W.worldDatas(w, bases)[w.userLeague], u.event.choices.length - 1);
    W.worldNextDay(w, W.worldDatas(w, bases));
  }
  const year = w.year;
  w = O.startOffseason(w, bases);
  const d = w.offseason.draft;
  w = O.completeOffseason(w, bases, {autoRelease: true});
  const now = snapshot(w);
  const line = W.LEAGUE_ORDER.map(lg => {
    const x = now[lg], dt = x.top - prev[lg].top;
    return `${lg} ${x.min}/${x.avg.toFixed(1)}/${x.max} top26 ${x.top.toFixed(2)}(${dt >= 0 ? '+' : ''}${dt.toFixed(2)}) all ${x.all.toFixed(2)} picks ${d.leagues[lg].picks.length}`;
  }).join(' | ');
  console.log(`${year}→${w.year} ${line} · ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  prev = now;
}
