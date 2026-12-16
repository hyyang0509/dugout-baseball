// Save storage: gzip-compressed records in IndexedDB, with localStorage as the fallback.
// localStorage tops out around 5 MB, which a four-league world save outgrows after a few
// seasons. IndexedDB allows far more, and gzip shrinks the repetitive save JSON ~5-10x.
//
// Both places may hold a copy (an old localStorage save, or a fallback write after an
// IndexedDB failure), so every write records savedAt and reads return the newest copy.
// The localStorage copy is removed only after an IndexedDB write has been read back intact.

const DB_NAME = 'dugout', STORE = 'saves';
const atKey = key => `${key}.at`;

export const canCompress = () => typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';

export async function gzip(text) {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
export async function gunzip(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

/** Minimal promise wrapper over one IndexedDB object store. Rejects when IndexedDB is unavailable. */
export function browserIDB(idb = globalThis.indexedDB) {
  let opening = null;
  const open = () => {
    if (!idb) return Promise.reject(new Error('IndexedDB unavailable'));
    opening ??= new Promise((resolve, reject) => {
      const req = idb.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
      req.onblocked = () => reject(new Error('IndexedDB blocked'));
    });
    opening.catch(() => { opening = null; });
    return opening;
  };
  const run = (mode, fn) => open().then(db => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode), req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction failed'));
  }));
  return {
    get: key => run('readonly', st => st.get(key)),
    put: (key, value) => run('readwrite', st => st.put(value, key)),
    delete: key => run('readwrite', st => st.delete(key)),
  };
}

function safeLocal(local) {
  return {
    get: k => { try { return local?.getItem(k) ?? null; } catch { return null; } },
    set: (k, v) => local.setItem(k, v),
    remove: k => { try { local?.removeItem(k); } catch { /* ignore */ } },
  };
}

/**
 * Creates the save store. `idb` is {get, put, delete} returning promises; `local` is a
 * Storage-like object. Both are injectable for tests.
 */
export function makeSaveStore({idb = browserIDB(), local = globalThis.localStorage, now = () => Date.now()} = {}) {
  const ls = safeLocal(local);
  let queue = Promise.resolve();

  async function encode(raw) {
    if (canCompress()) return {format: 'gzip', data: await gzip(raw), chars: raw.length};
    return {format: 'text', data: raw, chars: raw.length};
  }
  async function decode(rec) {
    if (!rec) return null;
    if (rec.format === 'gzip') return gunzip(rec.data);
    if (rec.format === 'text') return rec.data;
    throw new Error('未知的存檔格式');
  }
  const recordBytes = rec => rec.format === 'gzip' ? rec.data.byteLength : rec.data.length * 2;

  /**
   * Returns {raw, source, savedAt, bytes} for the newest copy, or null when no save exists.
   * Throws if an IndexedDB record exists but cannot be decoded and no localStorage copy
   * exists, so a failed load is never mistaken for "no save".
   */
  async function read(key) {
    let rec = null, idbError = null;
    try { rec = await idb.get(key); } catch (e) { idbError = e; }
    const localRaw = ls.get(key), localAt = Number(ls.get(atKey(key))) || 0;
    let idbRaw = null;
    if (rec) { try { idbRaw = await decode(rec); } catch (e) { idbError = e; } }
    const fromIDB = idbRaw != null ? {raw: idbRaw, source: 'idb', savedAt: rec.savedAt || 0, bytes: recordBytes(rec)} : null;
    const fromLocal = localRaw != null ? {raw: localRaw, source: 'local', savedAt: localAt, bytes: localRaw.length * 2} : null;
    if (fromIDB && fromLocal) return fromLocal.savedAt > fromIDB.savedAt ? fromLocal : fromIDB;
    if (fromIDB || fromLocal) return fromIDB || fromLocal;
    if (rec && idbError) throw idbError;
    return null;
  }

  async function writeNow(key, raw) {
    const savedAt = now();
    try {
      const rec = {...await encode(raw), savedAt};
      await idb.put(key, rec);
      // Drop the localStorage copy only once IndexedDB demonstrably holds this exact save.
      if (ls.get(key) != null) {
        const back = await decode(await idb.get(key));
        if (back === raw) { ls.remove(key); ls.remove(atKey(key)); }
      }
      return {source: 'idb', savedAt, bytes: recordBytes(rec), chars: raw.length};
    } catch (idbErr) {
      try {
        ls.set(key, raw); ls.set(atKey(key), String(savedAt));
      } catch (localErr) {
        const err = new Error('存檔失敗：瀏覽器儲存空間不足或被封鎖。'); err.cause = localErr; err.idbError = idbErr; throw err;
      }
      return {source: 'local', savedAt, bytes: raw.length * 2, chars: raw.length};
    }
  }

  /**
   * Writes run one at a time so a slow write can never land after a newer one. While one
   * is running, further saves of the same key collapse into a single follow-up write of the
   * newest data (a fast-forward saves every simulated day).
   */
  let running = false;
  const pending = new Map(); // key -> {raw, waiters}
  async function pump() {
    if (running) return;
    running = true;
    try {
      while (pending.size) {
        const [key, job] = pending.entries().next().value; pending.delete(key);
        try { const r = await writeNow(key, job.raw); job.waiters.forEach(w => w.resolve(r)); }
        catch (e) { job.waiters.forEach(w => w.reject(e)); }
      }
    } finally { running = false; }
  }
  function write(key, raw) {
    const job = new Promise((resolve, reject) => {
      const p = pending.get(key);
      if (p) { p.raw = raw; p.waiters.push({resolve, reject}); }
      else pending.set(key, {raw, waiters: [{resolve, reject}]});
      pump();
    });
    queue = job.catch(() => {});
    return job;
  }

  async function remove(key) {
    try { await idb.delete(key); } catch { /* ignore */ }
    ls.remove(key); ls.remove(atKey(key));
  }

  return {read, write, remove, flush: () => queue};
}
