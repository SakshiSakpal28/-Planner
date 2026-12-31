// All money rules. No screen code here.
import { list, get, put, remove } from './db.js';
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const iso = d => new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
export const today = () => iso(new Date());
export const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
export const isSpend = t => t === 'Expense' || t === 'Insurance';

const DEFAULTS = [
  ['protein','Protein','Expense',2000,'ICICI Coral Credit Card'],
  ['food','Food','Expense',2000,'ICICI Coral Credit Card'],
  ['bills','Recharge & Bills','Expense',1000,'ICICI Coral Credit Card'],
  ['personal','Personal + Travel + Shopping','Expense',5000,'ICICI Coral Credit Card'],
  ['term','Term Insurance','Insurance',800,'ICICI Bank Auto-Debit'],
  ['health','Health Insurance','Insurance',800,'ICICI Bank Auto-Debit'],
  ['emergency','Emergency Fund','Saving',6000,'Kotak / INDIE Auto-Sweep',50000],
  ['flexi','Flexi Cap SIP','Investment',3500,'ICICI Auto-Debit'],
  ['mid','Mid Cap SIP','Investment',2500,'ICICI Auto-Debit'],
  ['small','Small Cap SIP','Investment',2000,'ICICI Auto-Debit'],
  ['rd','RD','Saving',5000,'Saraswat Bank RD',120000],
  ['extra','Additional Savings','Saving',4400,'Kotak / INDIE Auto-Sweep',25000]];

// u:1 so that any synced or edited copy replaces these starter values
export function seed(write) {
  if (get('settings')) return;
  DEFAULTS.forEach(([key, name, type, planned, pay, target], i) => {
    if (!get('cat_' + key)) write({ id: 'cat_' + key, k: 'cat', u: 1, name, type, planned, pay, target: target || 0, opening: 0, order: i, due: 5 });
  });
  write({ id: 'settings', k: 'set', u: 1, salary: 35000, mode: 'auto', cardDue: 0, pin: '', lastBackup: '' });
}

export const cats = () => list('cat').sort((a, b) => a.order - b.order);
export const cycles = () => list('cycle').sort((a, b) => a.start.localeCompare(b.start));
export const current = () => cycles().at(-1);
export const txOf = c => list('tx').filter(t => t.cycle === c.id);
export const moves = c => list('move').filter(m => m.cycle === c.id);
export const planOf = (c, id) => c.plan[id] ?? 0;
export const budget = (c, id) => planOf(c, id) + sum(moves(c), m => (m.to === id ? m.amt : 0) - (m.from === id ? m.amt : 0));
// withdrawals from a saved balance are tracked separately from this month's deposits
export const spent = (c, id) => sum(txOf(c).filter(t => t.cat === id && !t.pending && !t.withdraw), t => t.amt);
export const left = (c, id) => budget(c, id) - spent(c, id);
export const balance = cat => (cat.opening || 0) + sum(list('tx').filter(t => t.cat === cat.id && !t.pending), t => t.amt);
export const income = c => c.salary + sum(txOf(c).filter(t => t.cat === 'income'), t => t.amt);

export function totals(c) {
  const out = { Expense: 0, Insurance: 0, Saving: 0, Investment: 0, planned: 0 };
  for (const k of cats()) { out[k.type] += spent(c, k.id); out.planned += planOf(c, k.id); }
  out.withdrawn = -sum(txOf(c).filter(t => t.withdraw), t => t.amt);
  out.income = income(c);
  out.spent = out.Expense + out.Insurance;
  out.saved = out.Saving + out.Investment - out.withdrawn;
  out.rate = out.income ? Math.round(out.saved / out.income * 100) : 0;
  return out;
}

export function nextSalary(c) {
  const [y, m, d] = c.start.split('-').map(Number);
  // salary lands on the 28th to 31st; a start in the first week belongs to the previous month end
  return new Date(y, d < 8 ? m - 1 : m, 28);
}
export function daysLeft(c) { return Math.max(1, Math.ceil((nextSalary(c) - new Date(today() + 'T00:00')) / 864e5)); }
export function safeToday(c) {
  const rem = sum(cats().filter(k => k.type === 'Expense'), k => left(c, k.id));
  return Math.floor(rem / daysLeft(c));
}

// Cash not used in a cycle: income, minus everything paid or deposited, plus savings withdrawn
export function leftover(c) {
  const used = sum(txOf(c).filter(t => t.cat !== 'income' && !t.pending), t => t.amt);
  return Math.max(0, Math.round(income(c) - used));
}
export function suggestSplit(amount) {
  const e = get('cat_emergency');
  const toE = e ? Math.min(amount, Math.max(0, e.target - balance(e))) : 0;
  return { emergency: toE, extra: amount - toE };
}

export function startCycle(date, salary) {
  const s = get('settings'), id = 'cy_' + date, plan = {};
  cats().forEach(k => plan[k.id] = k.planned);
  put({ id, k: 'cycle', start: date, salary, plan, mode: s.mode });
  if (s.mode === 'auto') addPending(get(id));
}
// auto mode: list planned insurance, savings and SIPs for one-tap confirmation
export function addPending(c) {
  for (const k of cats()) {
    const amt = left(c, k.id);
    if (k.type === 'Expense' || amt <= 0 || txOf(c).some(t => t.cat === k.id)) continue;
    put({ id: `tx_${c.id}_${k.id}`, k: 'tx', cycle: c.id, cat: k.id, amt, date: c.start, note: 'Auto from plan', pay: k.pay, pending: 1 });
  }
}

export function deleteTx(id) {
  for (const m of list('move').filter(m => m.tx === id)) remove(m.id);
  for (const t of list('tx').filter(t => t.from === id)) remove(t.id);
  remove(id);
}

// Where overspending can be covered from, in the agreed order
export function coverSources(c, catId) {
  const rank = k => k.type === 'Expense' ? (k.id === 'cat_personal' ? 0 : 1) : k.id === 'cat_extra' ? 2 : k.id === 'cat_emergency' ? 3 : 6;
  const out = cats().filter(k => k.id !== catId && left(c, k.id) > 0)
    .map(k => ({ key: k.id, name: k.name, avail: left(c, k.id), rank: rank(k), locked: rank(k) === 6 }));
  for (const id of ['cat_extra', 'cat_emergency']) {
    const k = get(id);
    if (k && balance(k) > 0) out.push({ key: 'bal:' + id, name: k.name + ' (saved balance)', avail: balance(k), rank: id === 'cat_extra' ? 4 : 5 });
  }
  return out.sort((a, b) => a.rank - b.rank);
}
export function cover(c, tx, picks, reason) {
  for (const { key, amt } of picks) {
    put({ id: 'mv_' + uid(), k: 'move', cycle: c.id, from: key, to: tx.cat, amt, tx: tx.id, reason });
    if (key.startsWith('bal:')) put({ id: 'tx_' + uid(), k: 'tx', cycle: c.id, cat: key.slice(4), amt: -amt, date: tx.date, note: 'Withdrawn: ' + reason, from: tx.id, withdraw: 1 });
  }
}
