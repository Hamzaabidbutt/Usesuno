// Carries a finished file from one tool to the next, entirely inside this browser.
const DB = 'usesuno-handoff', STORE = 'files', KEY = 'next', MAX_AGE = 10 * 60 * 1000;
function open() {
  return new Promise((ok, fail) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
}
async function run(mode, fn) {
  const db = await open();
  try {
    return await new Promise((ok, fail) => {
      const tx = db.transaction(STORE, mode), req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => ok(req && req.result);
      tx.onerror = tx.onabort = () => fail(tx.error);
    });
  } finally { db.close(); }
}
export const stash = (file, target) => run('readwrite', s => s.put({ file, target, at: Date.now() }, KEY));
export async function collect(target) {
  const row = await run('readonly', s => s.get(KEY));
  if (!row || row.target !== target) return null;
  await run('readwrite', s => s.delete(KEY));
  return Date.now() - row.at < MAX_AGE ? row.file : null;
}
