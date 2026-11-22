export function moneyToCents(value) {
  const input = String(value).trim().replace(',', '.');
  if (!/^-?\d+(\.\d{1,2})?$/.test(input)) throw new Error('Invalid money');
  const [whole, decimal = ''] = input.replace('-', '').split('.');
  const cents = Number(whole) * 100 + Number(decimal.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents) || Math.abs(cents) > 1e9) throw new Error('Invalid money');
  return input.startsWith('-') ? -cents : cents;
}
export const centsInput = value => value == null ? '' : (value / 100).toFixed(2);
const monthIndex = month => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7));
export function activeIn(entry, month) {
  if (!month) return true;
  const start = entry.date.slice(0, 7);
  if (month < start) return false;
  if (entry.repeat === 'once') return month === start;
  if (entry.repeat === 'installments') return monthIndex(month) - monthIndex(start) <= entry.totalInstallments - entry.installment;
  return !entry.endDate || month <= entry.endDate.slice(0, 7);
}
const RECURRING_TOLERANCE = 1.1;
const INSTALLMENT_MARK = /\b\d{1,3}\/\d{1,3}\b/;
const normalizeDescription = text => text.toLowerCase().normalize('NFD').replace(/[^a-z]+/g, ' ').trim();
export function findRecurring(entries) {
  const expenses = entries.filter(e => e.type === 'expense');
  const planned = expenses.filter(e => e.repeat === 'monthly').map(e => ({ key: e._id, description: e.description, amountCents: e.amountCents, category: e.category }));
  const groups = new Map();
  for (const e of expenses.filter(e => e.repeat === 'once' && !INSTALLMENT_MARK.test(e.description))) {
    const key = normalizeDescription(e.description);
    if (key) groups.set(key, [...(groups.get(key) || []), e]);
  }
  const detected = [...groups].flatMap(([key, items]) => {
    const months = new Set(items.map(e => e.date.slice(0, 7))).size;
    const amounts = items.map(e => e.amountCents);
    if (months < 2 || Math.max(...amounts) > Math.min(...amounts) * RECURRING_TOLERANCE) return [];
    const latest = items.reduce((a, b) => (b.date > a.date ? b : a));
    return [{ key, description: latest.description, amountCents: latest.amountCents, category: latest.category, months }];
  });
  return [...planned, ...detected].sort((a, b) => a.description.localeCompare(b.description));
}
export function previousMonth(month) {
  const [year, number] = month.split('-').map(Number);
  return number === 1 ? `${year - 1}-12` : `${year}-${String(number - 1).padStart(2, '0')}`;
}
export const accountBalance = account => account.bankBalanceCents ?? account.currentBalanceCents;
const sumOrNull = values => (values.some(v => v == null) ? null : values.reduce((sum, v) => sum + v, 0));
export const totalBalance = accounts => sumOrNull(accounts.filter(a => a.kind !== 'card').map(accountBalance));
export function monthStartBalance(months, month) {
  const balances = (months.find(m => m.month === previousMonth(month))?.balances || []).filter(b => b.kind !== 'card');
  return balances.length ? sumOrNull(balances.map(b => b.balanceCents)) : null;
}
