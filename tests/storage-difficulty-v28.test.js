import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {makeSaveStore, gzip, gunzip} from '../dist/storage.js';
import {makeSeason, nextDay, resolveEvent, advanceSeason, seasonGames} from '../dist/engine.js';
import {boardOf, boardStatus, reviewSeason, takeJob, jobOffers, gmOf, ensureFront, DIFFICULTIES, difficultyOf, difficultyCheck, setDifficulty, firedPending} from '../dist/front.js';

// ---- storage ----
const fakeIDB = ({fail = false} = {}) => {
  const m = new Map(); let puts = 0;
  return {
    m, get puts() { return puts; },
    get: async k => { if (fail) throw new Error('down'); return m.get(k); },
    put: async (k, v) => { if (fail) throw new Error('down'); puts++; await new Promise(r => setTimeout(r, 5)); m.set(k, structuredClone(v)); },
    delete: async k => { m.delete(k); },
  };
};
const fakeLocal = (quota = Infinity) => {
  const m = new Map();
  return {m, getItem: k => m.has(k) ? m.get(k) : null, removeItem: k => m.delete(k),
    setItem: (k, v) => { if (String(v).length > quota) throw new Error('QuotaExceededError'); m.set(k, String(v)); }};
};
const bigSave = JSON.stringify({kind: 'world', leagues: Array.from({length: 4000}, (_, i) => ({id: `p${i}`, ratings: {contact: 50 + i % 20, power: 40}, name: 'Player ' + (i % 300)}))});

test('gzip round-trips and shrinks a repetitive save several times over', async () => {
  const z = await gzip(bigSave);
  assert.equal(await gunzip(z), bigSave);
  assert.ok(z.byteLength * 4 < bigSave.length, `${z.byteLength} vs ${bigSave.length}`);
});

test('saves go to IndexedDB compressed; an old localStorage save is moved over and then removed', async () => {
  const idb = fakeIDB(), local = fakeLocal();
  local.setItem('k', 'old');
  const store = makeSaveStore({idb, local, now: () => 1000});
  assert.equal((await store.read('k')).raw, 'old', 'legacy localStorage save still loads');
  const r = await store.write('k', bigSave);
  assert.equal(r.source, 'idb');
  assert.equal(idb.m.get('k').format, 'gzip');
  assert.equal(local.getItem('k'), null, 'localStorage copy removed once IndexedDB holds the save');
  const back = await store.read('k');
  assert.equal(back.raw, bigSave); assert.equal(back.source, 'idb');
});

test('without IndexedDB the save falls back to localStorage, and the newest copy wins on load', async () => {
  const idb = fakeIDB(), local = fakeLocal();
  let t = 1;
  await makeSaveStore({idb, local, now: () => t++}).write('k', 'from-idb');
  const broken = {...fakeIDB({fail: true})};
  await makeSaveStore({idb: broken, local, now: () => t++}).write('k', 'from-local');
  assert.equal(local.getItem('k'), 'from-local');
  // IndexedDB still holds the older save; read must prefer the newer localStorage copy.
  assert.equal((await makeSaveStore({idb, local}).read('k')).raw, 'from-local');
});

test('a write that fits nowhere rejects instead of pretending to save', async () => {
  const store = makeSaveStore({idb: fakeIDB({fail: true}), local: fakeLocal(10)});
  await assert.rejects(store.write('k', bigSave));
});

test('an unreadable IndexedDB save is reported, not treated as an empty slot', async () => {
  const idb = fakeIDB(); idb.m.set('k', {format: 'gzip', data: new Uint8Array([1, 2, 3]), savedAt: 5});
  await assert.rejects(makeSaveStore({idb, local: fakeLocal()}).read('k'));
  assert.equal(await makeSaveStore({idb: fakeIDB(), local: fakeLocal()}).read('k'), null);
});

test('rapid saves collapse: the newest data is written and every caller resolves', async () => {
  const idb = fakeIDB(), store = makeSaveStore({idb, local: fakeLocal()});
  const jobs = Array.from({length: 7}, (_, i) => store.write('k', 'day' + i));
  await Promise.all(jobs); await store.flush();
  assert.ok(idb.puts <= 2, `puts ${idb.puts}`);
  assert.equal((await store.read('k')).raw, 'day6');
});

// ---- difficulty ----
const data = JSON.parse(fs.readFileSync(new URL('../dist/data/roster_cpbl.json', import.meta.url)));
const fresh = (difficulty, seed = 31) => { const s = makeSeason(data, data.teams[0].id, seed); if (difficulty) s.difficulty = difficulty; ensureFront(s, data); return s; };
const play = (s, days) => { for (let i = 0; i < days && s.phase !== 'finished'; i++) { if (s.event) resolveEvent(s, data, s.event.choices.length - 1); nextDay(s, data); if (firedPending(s)) break; } };

test('old saves without a difficulty keep the original rules', () => {
  const s = fresh();
  assert.equal(difficultyOf(s).id, 'easy');
  assert.equal(boardOf(s, data).confidence, 60);
  assert.equal(difficultyOf(s).fire, 25);
});

test('harder difficulties start lower and punish the same bad season more', () => {
  const results = {};
  for (const d of DIFFICULTIES) {
    const s = fresh(d.id); play(s, 400);
    s.board.result = null; s.board.midDelta = 0; s.board.confidence = d.start;
    s.board.goals = [{type: 'wins', target: 999, weight: 100, id: 'wins0'}];
    s.fans.sentiment = 50;
    results[d.id] = reviewSeason(s, data);
  }
  assert.ok(results.easy.delta > results.normal.delta && results.normal.delta > results.hard.delta && results.hard.delta > results.legend.delta, JSON.stringify(Object.fromEntries(Object.entries(results).map(([k, r]) => [k, r.delta]))));
  assert.ok(results.hard.fired && results.legend.fired);
});

test('hard mode reviews at mid-season and can fire the GM on the spot', () => {
  const s = fresh('hard'); s.board.confidence = 21; s.board.goals = [{type: 'wins', target: 999, weight: 100, id: 'wins0'}];
  play(s, Math.floor(seasonGames(s) / 2) + 2);
  assert.ok(s.board.midNoted);
  assert.equal(typeof s.board.midDelta, 'number');
  {
    assert.ok(firedPending(s) && s.board.result.midSeason);
    assert.ok(gmOf(s).history[0].midSeason);
    const offers = jobOffers(s, data);
    takeJob({teamId: s.teamId}, s, data, offers[0].id);
    assert.ok(!firedPending(s));
    assert.equal(s.board.confidence, difficultyOf(s).newJob);
  }
});

test('mid-season and season-end swings are not double counted', () => {
  const s = fresh('hard'); s.board.confidence = 90; play(s, 400);
  const b = s.board, total = b.result.delta + (b.midDelta || 0);
  assert.equal(b.confidence, Math.max(0, Math.min(100, 90 + total)));
});

test('difficulty can always go down but only goes up before the first game; it carries into next season', () => {
  const s = fresh('normal');
  assert.ok(difficultyCheck(s, 'legend').ok);
  play(s, 3);
  assert.ok(!difficultyCheck(s, 'hard').ok);
  assert.throws(() => setDifficulty(s, 'hard'));
  setDifficulty(s, 'easy');
  assert.equal(s.board.diffLow, 'easy');
  setDifficulty(s, 'easy');
  play(s, 400);
  if (!s.board.result.fired) {
    assert.equal(gmOf(s).history[0].difficulty, '輕鬆');
    const next = advanceSeason(s, data); ensureFront(next, data);
    assert.equal(next.difficulty, 'easy');
    assert.ok(difficultyCheck(next, 'legend').ok, 'raising is allowed again before the new season starts');
  }
});
