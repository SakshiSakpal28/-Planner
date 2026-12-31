// Local store (IndexedDB). Every record: {id, k: kind, u: updated ms, dirty, ...fields}
let db;
export const all = new Map();
const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
export async function open() {
  const r = indexedDB.open('paisa', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('r', { keyPath: 'id' });
  db = await req(r);
  for (const x of await req(db.transaction('r').objectStore('r').getAll())) all.set(x.id, x);
}
export function write(rec) { all.set(rec.id, rec); db.transaction('r', 'readwrite').objectStore('r').put(rec); }
export const list = k => [...all.values()].filter(x => x.k === k && !x.del);
export const get = id => { const x = all.get(id); return x && !x.del ? x : undefined; };
export let onChange = () => {};
export const setOnChange = f => { onChange = f; };
export function put(rec) { write({ ...rec, u: Date.now(), dirty: 1 }); onChange(); }
export function remove(id) { const x = all.get(id); if (x) put({ ...x, del: 1 }); }
// newest edit wins; used by sync and restore
export function merge(rec) { const cur = all.get(rec.id); if (!cur || rec.u > cur.u) { write(rec); return true; } return false; }
