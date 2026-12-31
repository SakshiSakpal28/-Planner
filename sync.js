// Optional Firebase sync. The app works fully without it.
import { all, merge, write } from './db.js';
const V = 'https://www.gstatic.com/firebasejs/10.12.5/';
let fs, au, store, auth, user, unsub, pushing = false, again = false, ready;
export const config = () => { try { return JSON.parse(localStorage.getItem('fb')); } catch { return null; } };
export function parseConfig(text) {
  const c = {};
  for (const k of ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'messagingSenderId', 'appId']) {
    const m = text.match(new RegExp(k + '["\']?\\s*:\\s*["\']([^"\']+)["\']'));
    if (m) c[k] = m[1];
  }
  return c.apiKey && c.projectId && c.appId ? c : null;
}
export let status = 'This device only';
let notify = () => {}, changed = () => {};
const set = s => { status = s; notify(); };
export const email = () => user?.email;

export function init(onStatus, onData) {
  notify = onStatus; changed = onData;
  addEventListener('online', () => ready ? push() : load());
  return load();
}
async function load() {
  const cfg = config();
  if (!cfg || ready) return;
  try {
    const [app, a, f] = await Promise.all([import(V + 'firebase-app.js'), import(V + 'firebase-auth.js'), import(V + 'firebase-firestore.js')]);
    au = a; fs = f;
    const inst = app.initializeApp(cfg);
    auth = au.getAuth(inst); store = fs.getFirestore(inst); ready = true;
    au.onAuthStateChanged(auth, u => { user = u; unsub?.(); if (u) listen(); else set('Signed out'); });
  } catch { set('Offline'); }
}
function listen() {
  const key = 'since_' + user.uid;
  const since = Number(localStorage.getItem(key) || 0);
  const q = fs.query(fs.collection(store, 'users', user.uid, 'records'), fs.where('s', '>', fs.Timestamp.fromMillis(since)), fs.orderBy('s'));
  unsub = fs.onSnapshot(q, snap => {
    let got = false, max = Number(localStorage.getItem(key) || 0);
    snap.docChanges().forEach(ch => {
      if (ch.doc.metadata.hasPendingWrites) return;
      const { s, json } = ch.doc.data();
      if (merge(JSON.parse(json))) got = true;
      if (s) max = Math.max(max, s.toMillis() - 60000);
    });
    localStorage.setItem(key, max);
    if (got) changed();
    push();
  }, e => set('Sync error: ' + e.code));
}
export async function push() {
  if (!user) return;
  if (pushing) { again = true; return; }
  pushing = true;
  try {
    for (const r of [...all.values()].filter(x => x.dirty)) {
      if (!navigator.onLine) break;
      const { dirty, ...clean } = r;
      await fs.setDoc(fs.doc(store, 'users', user.uid, 'records', r.id), { json: JSON.stringify(clean), s: fs.serverTimestamp() });
      if (all.get(r.id).u === r.u) write(clean);
    }
    set([...all.values()].some(x => x.dirty) ? 'Waiting to sync' : 'Synced');
  } catch (e) { set('Sync error: ' + (e.code || e.message)); }
  pushing = false;
  if (again) { again = false; push(); }
}
export async function signIn(mail, pass) {
  await load();
  if (!ready) throw new Error('Connect to the internet first');
  await au.signInWithEmailAndPassword(auth, mail, pass);
}
export const signOut = () => au.signOut(auth);
