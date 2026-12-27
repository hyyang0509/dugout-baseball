// v4.1 calibration (not part of npm test): plays a world for N seasons with no user input and prints,
// per year, the compressed save size, Hall of Fame classes per league and Sawamura vacancies.
// Usage: node tools/sim-records.mjs [seasons=15] [league=CPBL] [seed=7] [half|full]
import fs from 'node:fs';
import zlib from 'node:zlib';
import * as W from '../dist/world.js?v=51';
import * as O from '../dist/offseason.js?v=51';
import {resolveEvent} from '../dist/engine.js?v=51';
import {hofMembers, hofCandidates} from '../dist/records.js?v=51';

const [N = 15, league = "CPBL", seed = 7, seasonMode = "half"] = process.argv.slice(2).map((v, i) => i === 1 || i === 3 ? v : Number(v));
const raw = id => JSON.parse(fs.readFileSync(new URL(`../dist/data/roster_${id.toLowerCase()}.json`, import.meta.url), 'utf8'));
const bases = Object.fromEntries(W.LEAGUE_ORDER.map(id => [id, W.toWorldScale(id, raw(id))]));
let w = W.makeWorld(bases, league, bases[league].teams[0].id, seed, {seasonMode});
const t0 = Date.now();
for (let y = 0; y < N; y++) {
  for (let i = 0; i < 400 && W.userSeason(w).phase !== 'finished'; i++) {
    const u = W.userSeason(w); if (u.event) resolveEvent(u, W.worldDatas(w, bases)[w.userLeague], u.event.choices.length - 1);
    W.worldNextDay(w, W.worldDatas(w, bases));
  }
  const year = w.year, endText = W.packWorld(w, bases);
  w = O.startOffseason(w, bases);
  const rec = w.records, hof = W.LEAGUE_ORDER.map(lg => `${lg} ${hofMembers(rec, lg).filter(m => m.year === year).map(m => `${m.name}(${m.votes}%)`).join(',') || '-'}`).join(' | ');
  const top = W.LEAGUE_ORDER.map(lg => `${lg}:${hofCandidates(rec, lg, year).slice(0, 3).map(c => c.score).join('/') || '-'}`).join(' ');
  w = O.completeOffseason(w, bases, {autoRelease: true});
  const text = W.packWorld(w, bases);
  const sizes = W.LEAGUE_ORDER.map(lg => { const ids = new Set(w.leagues[lg].playerPool.map(p => p.id)); return w.leagues[lg].playerPool.length; });
  if (y === N - 1 && process.env.SIM_OUT) fs.writeFileSync(process.env.SIM_OUT, JSON.stringify(w.records));
  console.log(`${year} 季末 gz ${(zlib.gzipSync(endText).length / 1024).toFixed(0)}KB · 換季後 gz ${(zlib.gzipSync(text).length / 1024).toFixed(0)}KB · records ${(JSON.stringify(rec).length / 1024).toFixed(0)}KB raw · 澤村賞 ${rec.awards.NPB[year]?.pitcherVacant ? '從缺' : '有'} · 名人堂 ${hof} · 候選前三分數 ${top} · 退休背號 ${Object.values(rec.retiredNumbers).flat().length} · ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
