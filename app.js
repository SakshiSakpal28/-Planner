import * as db from './db.js';
import * as L from './logic.js';
import * as S from './sync.js';
const { get, put } = db;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const rs = n => (n < 0 ? '−₹' : '₹') + Math.abs(Math.round(n)).toLocaleString('en-IN');
const nice = d => new Date(d + 'T00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const PAY = ['ICICI Coral Credit Card', 'ICICI Bank Auto-Debit', 'ICICI Auto-Debit', 'Kotak / INDIE Auto-Sweep', 'Saraswat Bank RD', 'UPI', 'Cash', 'Other'];
const opts = (arr, sel) => arr.map(([v, t]) => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(t)}</option>`).join('');
let tab = 'home', range = 'day', locked = false;

function toast(msg) { const t = $('#toast'); t.textContent = msg; t.style.display = 'block'; clearTimeout(t.h); t.h = setTimeout(() => t.style.display = 'none', 3500); }
function modal(html, setup) {
  const d = $('#dlg');
  d.innerHTML = html + '<div class="btns"><button data-x>Close</button></div>';
  $('[data-x]', d).onclick = () => d.close();
  if (!d.open) d.showModal();
  setup?.(d);
}
const done = () => { $('#dlg').close(); render(); };
const num = el => { const n = Number(el.value); return Number.isFinite(n) ? n : 0; };

function bar(used, total) {
  const p = total > 0 ? used / total : used > 0 ? 1.01 : 0;
  return `<div class="bar"><i class="${p > 1 ? 'bad' : p >= .8 ? 'warn' : ''}" style="width:${Math.min(100, p * 100)}%"></i></div>`;
}
const txRow = t => {
  const name = t.cat === 'income' ? 'Other income' : get(t.cat)?.name ?? 'Removed';
  return `<div class="row" data-tx="${esc(t.id)}"><div>${esc(name)}<div class="mute">${nice(t.date)}${t.note ? ' · ' + esc(t.note) : ''}${t.reason ? ' · Reason: ' + esc(t.reason) : ''}</div></div><b>${rs(t.amt)}</b></div>`;
};
const bindTx = v => $$('[data-tx]', v).forEach(r => r.onclick = () => entry(r.dataset.tx));

const views = {
  home(v) {
    const c = L.current(), s = get('settings');
    if (!c) {
      v.innerHTML = `<div class="card"><h2>Start your first month</h2><p class="mute">Set your real amounts in Plan first, or start with the examples. You can change both later. Using another device already? Sign in under Settings first.</p><button class="main" id="sal">Salary received</button></div>`;
      $('#sal').onclick = salary; return;
    }
    const t = L.totals(c), safe = L.safeToday(c), pending = L.txOf(c).filter(x => x.pending);
    const card = L.sum(L.txOf(c).filter(x => !x.pending && x.pay === 'ICICI Coral Credit Card'), x => x.amt);
    const now = new Date(), dueIn = s.cardDue ? (s.cardDue - now.getDate() + 31) % 31 : -1;
    const notes = [];
    if (L.today() >= L.iso(L.nextSalary(c))) notes.push('Salary due. Tap "Salary received" when it arrives.');
    if (dueIn >= 0 && dueIn <= 5) notes.push(`Credit card bill due ${dueIn ? 'in ' + dueIn + ' days' : 'today'}.`);
    if (!s.lastBackup || Date.now() - Date.parse(s.lastBackup) > 30 * 864e5) if (db.list('tx').length > 10) notes.push('Time for a backup: Settings → Export backup.');
    v.innerHTML = notes.map(n => `<div class="card banner">${esc(n)}</div>`).join('') + `
    <div class="card"><div class="mute">Safe to spend per day · ${L.daysLeft(c)} days left</div><div class="big ${safe < 0 ? 'bad' : ''}">${rs(safe)}</div>
      <div class="grid"><div><span class="mute">Income</span><b>${rs(t.income)}</b></div><div><span class="mute">Spent + insurance</span><b>${rs(t.spent)}</b></div>
      <div><span class="mute">Saved + invested</span><b>${rs(t.saved)}</b></div><div><span class="mute">Savings rate</span><b>${t.rate}%</b></div>
      <div><span class="mute">Not planned</span><b class="${t.income - t.planned < 0 ? 'bad' : ''}">${rs(t.income - t.planned)}</b></div><div><span class="mute">On credit card</span><b>${rs(card)}</b></div></div></div>
    ${pending.length ? `<div class="card"><h2>To confirm</h2>${pending.map(p => `<div class="row"><div>${esc(get(p.cat)?.name)}<div class="mute">${rs(p.amt)}</div></div><button class="small" data-ok="${esc(p.id)}">Paid</button><button class="small" data-tx="${esc(p.id)}">Edit</button></div>`).join('')}<div class="btns"><button id="allok">Mark all paid</button></div></div>` : ''}
    <div class="card"><h2>Budgets</h2>${L.cats().filter(k => k.type === 'Expense').map(k => { const b = L.budget(c, k.id), u = L.spent(c, k.id); return `<div class="row"><div>${esc(k.name)}${bar(u, b)}</div><div class="${u > b ? 'bad' : ''}">${rs(b - u)} left</div></div>`; }).join('')}</div>
    <div class="card"><h2>Goals</h2>${L.cats().filter(k => k.type === 'Saving').map(k => { const b = L.balance(k), need = Math.max(0, k.target - b), m = L.planOf(c, k.id); return `<div class="row"><div>${esc(k.name)}<div class="bar"><i style="width:${k.target ? Math.min(100, Math.max(0, b / k.target * 100)) : 0}%"></i></div><div class="mute">${!k.target ? 'No target' : !need ? 'Target reached' : m > 0 ? '≈ ' + Math.ceil(need / m) + ' months left' : rs(need) + ' to go'}</div></div><div>${rs(b)}<div class="mute">of ${rs(k.target)}</div></div></div>`; }).join('')}</div>
    <div class="card"><h2>Investments</h2>${L.cats().filter(k => k.type === 'Investment').map(k => { const inv = L.balance(k), g = k.value ? k.value - inv : null; return `<div class="row"><div>${esc(k.name)}<div class="mute">Invested ${rs(inv)}${g === null ? '' : ` · <span class="${g < 0 ? 'bad' : ''}">${g >= 0 ? '+' : ''}${rs(g)}</span>`}</div></div><button class="small" data-val="${esc(k.id)}">${k.value ? rs(k.value) : 'Set value'}</button></div>`; }).join('')}</div>
    <button class="main" id="sal">Salary received</button>`;
    $('#sal').onclick = salary;
    $$('[data-ok]', v).forEach(b => b.onclick = () => { confirm1(get(b.dataset.ok)); render(); });
    if (pending.length) $('#allok').onclick = () => { pending.forEach(confirm1); render(); };
    $$('[data-val]', v).forEach(b => b.onclick = () => {
      const k = get(b.dataset.val);
      modal(`<h2>${esc(k.name)}: current value</h2><input id="x" type="number" inputmode="decimal" value="${k.value || ''}"><div class="btns"><button class="main" id="ok">Save</button></div>`,
        d => $('#ok', d).onclick = () => { put({ ...k, value: num($('#x', d)), valueDate: L.today() }); done(); });
    });
    bindTx(v);
  },

  plan(v) {
    const c = L.current(), s = get('settings'), cats = L.cats();
    v.innerHTML = `<div class="card"><h2>${c ? 'Plan from ' + nice(c.start) : 'Your plan'}</h2>
      <label>Salary (₹)</label><input id="salv" type="number" inputmode="numeric" value="${c ? c.salary : s.salary}">
      ${cats.map(k => `<div class="row"><div>${esc(k.name)}<div class="mute">${k.type}${c ? ' · used ' + rs(L.spent(c, k.id)) : ''}</div></div><input style="width:110px" type="number" inputmode="numeric" data-p="${esc(k.id)}" value="${c ? L.planOf(c, k.id) : k.planned}"><button class="small" data-cat="${esc(k.id)}" aria-label="Edit category">✎</button></div>`).join('')}
      <p id="tot"></p>${c ? '<label><input type="checkbox" id="def" checked> Use for coming months too</label>' : ''}
      <div class="btns"><button class="main" id="save">Save plan</button><button id="newcat">Add category</button></div></div>`;
    const tot = () => { const r = num($('#salv')) - L.sum($$('[data-p]', v), num); $('#tot').textContent = r >= 0 ? `Not planned yet: ${rs(r)}` : `Over salary by ${rs(-r)}`; $('#tot').className = r < 0 ? 'bad' : 'mute'; };
    v.oninput = tot; tot();
    $('#save').onclick = () => {
      const inputs = $$('[data-p]', v), def = !c || $('#def').checked;
      if (inputs.some(i => num(i) < 0)) return toast('Amounts cannot be negative');
      const cut = c ? inputs.filter(i => ['Insurance', 'Saving', 'Investment'].includes(get(i.dataset.p).type) && num(i) < L.planOf(c, i.dataset.p)) : [];
      if (cut.length && !confirm('Reduce protected items: ' + cut.map(i => get(i.dataset.p).name).join(', ') + '?')) return;
      if (def) { put({ ...s, salary: num($('#salv')) }); inputs.forEach(i => put({ ...get(i.dataset.p), planned: num(i) })); }
      if (c) {
        const plan = { ...c.plan }; inputs.forEach(i => plan[i.dataset.p] = num(i));
        put({ ...c, salary: num($('#salv')), plan });
        L.txOf(c).filter(t => t.pending).forEach(t => plan[t.cat] > 0 ? put({ ...t, amt: plan[t.cat] }) : db.remove(t.id));
        if (get('settings').mode === 'auto') L.addPending(get(c.id));
      }
      toast('Plan saved'); render();
    };
    $('#newcat').onclick = () => category();
    $$('[data-cat]', v).forEach(b => b.onclick = () => category(get(b.dataset.cat)));
  },

  history(v) {
    const tx = db.list('tx').filter(t => !t.pending).sort((a, b) => b.date.localeCompare(a.date));
    let body = '';
    if (range === 'month') {
      body = L.cycles().reverse().map(c => { const t = L.totals(c); return `<div class="card"><h2>From ${nice(c.start)}</h2><div class="grid"><div><span class="mute">Income</span><b>${rs(t.income)}</b></div><div><span class="mute">Spent</span><b>${rs(t.spent)}</b></div><div><span class="mute">Saved + invested</span><b>${rs(t.saved)}</b></div><div><span class="mute">Rate</span><b>${t.rate}%</b></div></div>
        ${L.cats().filter(k => L.spent(c, k.id) || L.planOf(c, k.id)).map(k => `<div class="row"><div>${esc(k.name)}</div><div class="${L.isSpend(k.type) && L.left(c, k.id) < 0 ? 'bad' : ''}">${rs(L.spent(c, k.id))} / ${rs(L.budget(c, k.id))}</div></div>`).join('')}
        ${L.moves(c).map(m => `<div class="mute">Overspend ${rs(m.amt)} on ${esc(get(m.to)?.name)}: ${esc(m.reason)}</div>`).join('')}</div>`; }).join('');
    } else {
      const groups = new Map();
      for (const t of tx) {
        let key = t.date;
        if (range === 'week') { const d = new Date(t.date + 'T00:00'); d.setDate(d.getDate() - (d.getDay() + 6) % 7); key = L.iso(d); }
        if (range === 'year') key = t.date.slice(0, 4);
        (groups.get(key) ?? groups.set(key, []).get(key)).push(t);
      }
      body = [...groups].map(([k, a]) => {
        const by = f => L.sum(a.filter(t => f(get(t.cat)?.type)), t => t.amt);
        return `<div class="card"><h2>${range === 'year' ? k : (range === 'week' ? 'Week of ' : '') + nice(k)} · spent ${rs(by(L.isSpend))} · saved ${rs(by(x => x === 'Saving' || x === 'Investment'))}</h2>${range === 'year' ? '' : a.map(txRow).join('')}</div>`;
      }).join('');
    }
    v.innerHTML = `<div class="seg">${['day', 'week', 'month', 'year'].map(r => `<button data-r="${r}" class="${r === range ? 'on' : ''}">${r[0].toUpperCase() + r.slice(1)}</button>`).join('')}</div>` + (body || '<p class="mute">No entries yet.</p>');
    $$('[data-r]', v).forEach(b => b.onclick = () => { range = b.dataset.r; render(); });
    bindTx(v);
  },

  settings(v) {
    const s = get('settings'), cfg = S.config();
    v.innerHTML = `<div class="card"><h2>Mode</h2><select id="mode">${opts([['auto', 'Auto: plan fills savings, SIPs, insurance'], ['manual', 'Manual: I enter everything']], s.mode)}</select>
      <label>Credit card bill due day (1–31, 0 = off)</label><input id="due" type="number" inputmode="numeric" min="0" max="31" value="${s.cardDue}">
      <label>PIN lock for this app (blank = off)</label><input id="pin" type="password" inputmode="numeric" placeholder="${s.pin ? 'PIN is set' : 'No PIN'}">
      <div class="btns"><button class="main" id="save">Save</button>${s.pin ? '<button id="nopin">Remove PIN</button>' : ''}</div></div>
    <div class="card"><h2>Sync between devices</h2><p class="mute">${esc(S.status)}${S.email() ? ' · ' + esc(S.email()) : ''}</p>
      ${!cfg ? '<label>Paste your Firebase config</label><textarea id="cfg" rows="5"></textarea><div class="btns"><button id="savecfg">Connect</button></div>'
        : S.email() ? '<div class="btns"><button id="syncnow">Sync now</button><button id="out">Sign out</button></div>'
          : '<label>Email</label><input id="mail" type="email" autocomplete="username"><label>Password</label><input id="pw" type="password" autocomplete="current-password"><div class="btns"><button class="main" id="in">Sign in</button><button id="forget">Change config</button></div>'}</div>
    <div class="card"><h2>Backup</h2><p class="mute">Last backup: ${s.lastBackup ? nice(s.lastBackup) : 'never'}</p>
      <div class="btns"><button id="json">Export backup</button><button id="csv">Export CSV</button></div><label>Restore from backup file</label><input type="file" id="file" accept=".json,application/json"></div>`;
    const on = (id, f) => { const e = $(id); if (e) e.onclick = f; };
    on('#save', async () => {
      const pin = $('#pin').value;
      if (pin && pin.length < 4) return toast('Use at least 4 digits');
      const mode = $('#mode').value;
      put({ ...get('settings'), mode, cardDue: Math.min(31, Math.max(0, num($('#due')))), pin: pin ? await hash(pin) : s.pin });
      const c = L.current();
      if (c) mode === 'auto' ? L.addPending(c) : L.txOf(c).filter(t => t.pending).forEach(t => db.remove(t.id));
      toast('Saved'); render();
    });
    on('#nopin', () => { put({ ...get('settings'), pin: '' }); render(); });
    on('#savecfg', () => { const c = S.parseConfig($('#cfg').value); if (!c) return toast('Could not read apiKey, projectId and appId'); localStorage.setItem('fb', JSON.stringify(c)); location.reload(); });
    on('#forget', () => { localStorage.removeItem('fb'); location.reload(); });
    on('#in', async () => { try { await S.signIn($('#mail').value.trim(), $('#pw').value); toast('Signed in'); setTimeout(render, 800); } catch (e) { toast(e.code || e.message); } });
    on('#out', async () => { await S.signOut(); setTimeout(render, 300); });
    on('#syncnow', () => S.push());
    on('#json', () => { put({ ...get('settings'), lastBackup: L.today() }); save(`paisa-backup-${L.today()}.json`, JSON.stringify([...db.all.values()]), 'application/json'); render(); });
    on('#csv', () => {
      const q = x => `"${String(x ?? '').replace(/^[=+@]/, "'$&").replace(/"/g, '""')}"`;
      const rows = db.list('tx').filter(t => !t.pending).sort((a, b) => a.date.localeCompare(b.date)).map(t => [t.date, q(t.cat === 'income' ? 'Other income' : get(t.cat)?.name), t.amt, q(t.pay), q(t.note), q(t.reason)].join(','));
      save(`paisa-entries-${L.today()}.csv`, '\ufeffDate,Category,Amount,Payment,Note,Reason\n' + rows.join('\n'), 'text/csv');
    });
    $('#file').onchange = async e => {
      try {
        const data = JSON.parse(await e.target.files[0].text());
        if (!Array.isArray(data) || !data.every(r => typeof r.id === 'string' && typeof r.k === 'string' && typeof r.u === 'number')) throw 0;
        const n = data.filter(r => db.merge({ ...r, dirty: 1 })).length;
        toast(`Restored ${n} records`); S.push(); render();
      } catch { toast('This is not a Paisa backup file'); }
    };
  }
};

async function save(name, text, type) {
  const file = new File([text], name, { type });
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); } catch { } return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click();
}
const hash = async p => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('paisa' + p)))].map(b => b.toString(16).padStart(2, '0')).join('');
const confirm1 = t => put({ ...t, pending: 0, date: L.today() });

function category(k) {
  const isNew = !k;
  k ??= { id: 'cat_' + L.uid(), k: 'cat', name: '', type: 'Expense', planned: 0, target: 0, opening: 0, order: L.cats().length, pay: 'UPI' };
  modal(`<h2>${isNew ? 'New' : 'Edit'} category</h2><label>Name</label><input id="n" value="${esc(k.name)}">
    <label>Type</label><select id="t" ${isNew ? '' : 'disabled'}>${opts(['Expense', 'Insurance', 'Saving', 'Investment'].map(x => [x, x]), k.type)}</select>
    <label>Goal target (savings only)</label><input id="g" type="number" value="${k.target}">
    <label>Balance you already had (savings and SIPs)</label><input id="o" type="number" value="${k.opening}">
    <label>Usual payment method</label><select id="p">${opts(PAY.map(x => [x, x]), k.pay)}</select>
    <div class="btns"><button class="main" id="ok">Save</button>${isNew ? '' : '<button class="bad" id="rm">Remove</button>'}</div>`, d => {
    $('#ok', d).onclick = () => {
      const name = $('#n', d).value.trim(); if (!name) return toast('Enter a name');
      put({ ...k, name, type: $('#t', d).value, target: num($('#g', d)), opening: num($('#o', d)), pay: $('#p', d).value }); done();
    };
    const rm = $('#rm', d);
    if (rm) rm.onclick = () => {
      if (db.list('tx').some(t => t.cat === k.id)) return toast('It has entries. Set its plan to 0 instead.');
      if (confirm('Remove ' + k.name + '?')) { db.remove(k.id); done(); }
    };
  });
}

function salary() {
  const c = L.current(), s = get('settings'), amt = c ? L.leftover(c) : 0, sp = L.suggestSplit(amt);
  const pend = c ? L.txOf(c).filter(t => t.pending).length : 0;
  modal(`<h2>Salary received</h2><label>Date</label><input id="d" type="date" value="${L.today()}" max="${L.today()}"><label>Amount (₹)</label><input id="a" type="number" inputmode="numeric" value="${s.salary}">
    ${c && amt > 0 ? `<p>Unspent from last month: <b>${rs(amt)}</b></p>${pend ? `<p class="warn">${pend} items are still not marked paid. Their money is counted as unspent. Close and mark them first if you paid them.</p>` : ''}
    <label>To Emergency Fund</label><input id="e" type="number" value="${sp.emergency}"><label>To Additional Savings</label><input id="x" type="number" value="${sp.extra}">` : ''}
    <div class="btns"><button class="main" id="ok">Start new month</button></div>`, d => {
    $('#ok', d).onclick = () => {
      const date = $('#d', d).value, a = num($('#a', d));
      if (!date || a <= 0) return toast('Enter date and amount');
      if (c && date <= c.start) return toast('Date must be after ' + nice(c.start));
      if (c && amt > 0) {
        const e = num($('#e', d)), x = num($('#x', d));
        if (e < 0 || x < 0 || e + x > amt) return toast('Transfers must total at most ' + rs(amt));
        const last = L.iso(new Date(Date.parse(date + 'T12:00') - 864e5));
        for (const [cat, v] of [['cat_emergency', e], ['cat_extra', x]]) if (v > 0) put({ id: 'tx_' + L.uid(), k: 'tx', cycle: c.id, cat, amt: v, date: last, note: 'Unspent money', pay: 'Kotak / INDIE Auto-Sweep' });
      }
      if (c) L.txOf(c).filter(t => t.pending).forEach(t => db.remove(t.id));
      L.startCycle(date, a); tab = 'home'; done();
    };
  });
}

function entry(id) {
  const old = id ? get(id) : null;
  const c = old ? get(old.cycle) : L.current();
  if (!c) return toast('Tap "Salary received" first');
  if (old?.withdraw) return toast('Edit the expense that caused this withdrawal');
  const choices = [...L.cats().map(k => [k.id, k.name]), ['income', 'Other income / bonus']];
  modal(`<h2>${old ? 'Edit' : 'Add'} entry</h2><label>Amount (₹)</label><input id="a" type="number" inputmode="decimal" value="${old?.amt ?? ''}">
    <label>Category</label><select id="c">${opts(choices, old?.cat ?? 'cat_food')}</select>
    <label>Date</label><input id="d" type="date" value="${old?.date ?? L.today()}">
    <label>Paid by</label><select id="p">${opts(PAY.map(x => [x, x]), old?.pay ?? get('cat_food')?.pay)}</select>
    <label>Note</label><input id="n" value="${esc(old?.note)}">
    <div class="btns"><button class="main" id="ok">Save</button>${old ? '<button class="bad" id="rm">Delete</button>' : ''}</div>`, d => {
    $('#c', d).onchange = e => { const k = get(e.target.value); if (k) $('#p', d).value = k.pay; };
    if (old) $('#rm', d).onclick = () => { if (confirm('Delete this entry?')) { L.deleteTx(old.id); done(); } };
    $('#ok', d).onclick = () => {
      const amt = num($('#a', d)), cat = $('#c', d).value, date = $('#d', d).value;
      if (amt <= 0 || !date) return toast('Enter an amount and date');
      // a back-dated entry belongs to the month it falls in
      const home = L.cycles().filter(x => x.start <= date).at(-1) ?? L.cycles()[0];
      const autoRow = L.txOf(home).find(t => t.pending && t.cat === cat);
      const tx = { id: old?.id ?? autoRow?.id ?? 'tx_' + L.uid(), k: 'tx', cycle: home.id, cat, amt, date, pay: $('#p', d).value, note: $('#n', d).value.trim() };
      const k = get(cat);
      const before = old && old.cat === cat && old.cycle === home.id && !old.pending ? old.amt : 0;
      const freed = L.sum(L.moves(home).filter(m => m.tx === tx.id && m.to === cat), m => m.amt);
      const after = k ? L.spent(home, cat) - before + amt : 0;
      const limit = k ? L.budget(home, cat) - freed : 0;
      // keep what this save replaces, so cancelling an overspend puts it back
      const linked = [...db.list('move').filter(m => m.tx === tx.id), ...db.list('tx').filter(t => t.from === tx.id)];
      const backup = [old, autoRow, ...linked].filter(Boolean);
      const undo = () => { L.deleteTx(tx.id); backup.forEach(r => put({ ...r })); };
      const commit = extra => { if (old) L.deleteTx(old.id); put({ ...tx, ...extra }); };
      if (k && L.isSpend(k.type) && after > limit) return overspend(home, tx, Math.min(amt, after - limit), commit, undo);
      commit();
      if (k && L.isSpend(k.type) && after >= limit * .8) toast(`${k.name}: ${Math.round(after / limit * 100)}% of budget used`);
      done();
    };
  });
}

function overspend(c, tx, excess, commit, undo) {
  // computed after the old entry is set aside, so editing does not count it twice
  commit({ pending: 1 });
  const src = L.coverSources(c, tx.cat);
  let rest = excess;
  const rows = src.map(s => { const v = s.locked ? 0 : Math.min(rest, s.avail); rest -= v; return `<div class="row"><div>${esc(s.name)}${s.locked ? ' 🔒' : ''}<div class="mute">Available ${rs(s.avail)}</div></div><input style="width:110px" type="number" data-s="${esc(s.key)}" value="${v || 0}"></div>`; }).join('');
  modal(`<h2 class="bad">Over budget by ${rs(excess)}</h2><p>${esc(get(tx.cat).name)}</p><label>Reason (required)</label><input id="why"><label>Cut from (change if you like)</label>${rows || '<p class="mute">Nothing left to cut from.</p>'}<div class="btns"><button class="main" id="ok">Save</button></div>`, d => {
    let saved = false;
    d.addEventListener('close', () => { if (!saved) { undo(); toast('Entry not saved'); } render(); }, { once: true });
    $('#ok', d).onclick = () => {
      const why = $('#why', d).value.trim(); if (!why) return toast('Write the reason');
      const picks = $$('[data-s]', d).map(i => ({ key: i.dataset.s, amt: num(i), s: src.find(x => x.key === i.dataset.s) })).filter(p => p.amt);
      if (picks.some(p => p.amt < 0 || p.amt > p.s.avail)) return toast('A cut is more than what is available');
      const total = L.sum(picks, p => p.amt);
      if (total > excess) return toast('Cuts are more than the overspend');
      const prot = picks.filter(p => p.s.locked);
      if (prot.length && !confirm('Cut protected money from ' + prot.map(p => p.s.name).join(', ') + '?')) return;
      if (total < excess && !confirm(`${rs(excess - total)} stays uncovered. Save anyway?`)) return;
      put({ ...get(tx.id), pending: 0, reason: why });
      L.cover(c, tx, picks, why);
      L.txOf(c).filter(t => t.pending && t.id !== tx.id).forEach(t => { const room = L.left(c, t.cat); room > 0 ? put({ ...t, amt: Math.min(t.amt, room) }) : db.remove(t.id); });
      saved = true; d.close();
    };
  });
}

function render() {
  if (locked) return;
  const v = $('#view'); v.oninput = null;
  views[tab](v);
  $$('#nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  $('#sync').textContent = S.status;
}
function lock() {
  locked = true; $('#dlg').close(); $('#nav').hidden = true;
  $('#view').innerHTML = '<div class="lock"><h2>Enter PIN</h2><input id="u" type="password" inputmode="numeric"><div class="btns"><button class="main" id="go">Unlock</button></div></div>';
  $('#go').onclick = async () => { if (await hash($('#u').value) !== get('settings').pin) return toast('Wrong PIN'); locked = false; $('#nav').hidden = false; render(); };
}

await db.open();
L.seed(db.write);
db.setOnChange(() => { clearTimeout(window.pt); window.pt = setTimeout(S.push, 500); });
$$('#nav button').forEach(b => b.onclick = () => { if (b.dataset.tab === 'add') return entry(); tab = b.dataset.tab; render(); });
get('settings').pin ? lock() : render();
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now();
  else if (get('settings').pin && Date.now() - hiddenAt > 60000) lock();
});
S.init(() => { $('#sync').textContent = S.status; }, () => { if (!$('#dlg').open && !document.activeElement?.matches('input,textarea,select')) render(); });
navigator.storage?.persist?.();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
