<template>
  <section class="month-view">
    <div class="card"><div class="card-body form-grid">
      <div class="field"><label for="month-pick">{{ $t('finance.month') }}</label><input id="month-pick" v-model="month" type="month" @change="load" /></div>
    </div></div>
    <p v-if="error" class="alert alert-danger" role="alert">{{ error }}</p>
    <p v-if="loading" class="loading">{{ $t('common.loading') }}</p>
    <template v-else>
      <div v-if="current" class="grid month-head">
        <div class="card kpi"><div class="kpi-label">{{ $t('finance.monthStart') }}</div><div class="kpi-value">{{ money(startBalance) }}</div></div>
        <div class="card kpi"><div class="kpi-label">{{ $t('finance.incomeCents') }}</div><div class="kpi-value">{{ money(income) }}</div></div>
        <div class="card kpi"><div class="kpi-label">{{ $t('finance.expenseCents') }}</div><div class="kpi-value">{{ money(current.expenseCents) }}</div><div class="kpi-hint">{{ $t('finance.spentShare', { value: spentShare }) }}</div></div>
        <div class="card kpi"><div class="kpi-label">{{ $t('finance.resultCents') }}</div><div class="kpi-value" :class="{ negative: current.resultCents < 0 }">{{ money(current.resultCents) }}</div></div>
        <div class="card kpi"><div class="kpi-label">{{ $t('finance.monthEnd') }}</div><div class="kpi-value" :class="{ negative: endBalance < 0 }">{{ money(endBalance) }}</div></div>
      </div>
      <div class="grid month-bills">
        <div v-if="current?.groups?.financing" class="card kpi"><div class="kpi-label">{{ $t('finance.financing') }}</div><div class="kpi-value">{{ money(current.groups.financing) }}</div></div>
        <button v-for="card in cards" :key="card.id" class="card kpi" :data-card="card.id" :aria-expanded="open === card.id" @click="toggle(card.id)"><div class="kpi-label">{{ card.name }}</div><div class="kpi-value">{{ money(card.bill.totalCents) }}</div><div class="kpi-hint">{{ $t('finance.billDates', { closing: card.bill.closingDate, due: card.bill.dueDate || '—' }) }}</div></button>
      </div>
      <div class="grid month-summary">
        <button v-for="a in balanceAccounts" :key="a._id" class="card kpi" :data-account="a._id" :aria-expanded="open === a._id" @click="toggle(a._id)"><div class="kpi-label">{{ a.name }}</div><div class="kpi-value" :class="{ negative: balanceOf(a) < 0 }">{{ money(balanceOf(a)) }}</div></button>
        <div class="card kpi total"><div class="kpi-label">{{ $t('finance.totalBalance') }}</div><div class="kpi-value" :class="{ negative: totalBalance < 0 }">{{ money(totalBalance) }}</div></div>
      </div>
      <section v-if="openAccount" class="card month-account"><div class="card-head"><h2>{{ openAccount.name }}</h2></div><div class="card-body table-wrap">
        <p v-if="!accountItems.length" class="muted">{{ $t('finance.noEntries') }}</p>
        <table v-else class="data"><tbody>
          <tr v-for="item in accountItems" :key="item.id"><td>{{ item.description }}</td><td>{{ item.category || $t('banking.uncategorized') }}</td><td>{{ item.cashDate }}</td>
            <td class="num" :class="{ negative: item.type === 'expense' }">{{ money(item.type === 'expense' ? -item.amountCents : item.amountCents) }}</td></tr>
        </tbody></table>
      </div></section>
      <section v-if="openCard" class="card month-card"><div class="card-head"><h2>{{ openCard.name }}</h2></div>
        <div class="card-body table-wrap">
          <p v-if="!openCard.items.length" class="muted">{{ $t('finance.noEntries') }}</p>
          <table v-else class="data">
            <thead><tr><th>{{ $t('finance.description') }}</th><th>{{ $t('finance.category') }}</th><th>{{ $t('finance.date') }}</th><th>{{ $t('finance.installmentShort') }}</th><th class="num">{{ $t('finance.value') }}</th><th class="num">{{ $t('finance.remaining') }}</th></tr></thead>
            <tbody><tr v-for="item in openCard.items" :key="item.id"><td>{{ item.description }}</td><td>{{ item.category || $t('banking.uncategorized') }}</td><td>{{ item.date }}</td>
              <td>{{ item.installmentNumber ? `${item.installmentNumber}/${item.totalInstallments}` : '—' }}</td><td class="num">{{ money(item.amountCents) }}</td><td class="num">{{ item.remainingCents ? money(item.remainingCents) : '—' }}</td></tr></tbody>
            <tfoot><tr><th colspan="4">{{ $t('finance.billTotal') }}</th><th class="num">{{ money(openCard.bill.totalCents) }}</th><th class="num">{{ money(openCard.items.reduce((sum, i) => sum + i.remainingCents, 0)) }}</th></tr></tfoot>
          </table>
        </div></section>
      <section v-if="recurring.length" class="card month-recurring"><div class="card-head"><h2>{{ $t('finance.recurring') }}</h2><strong>{{ $t('finance.recurringTotal', { value: money(recurring.reduce((sum, r) => sum + r.amountCents, 0)) }) }}</strong></div><div class="card-body table-wrap">
        <p class="muted">{{ $t('finance.recurringHint') }}</p>
        <table class="data"><tbody><tr v-for="r in recurring" :key="r.key"><td>{{ r.description }}</td><td>{{ r.category || $t('banking.uncategorized') }}</td><td>{{ r.months ? $t('finance.recurringMonths', { n: r.months }) : $t('finance.monthly') }}</td><td class="num">{{ money(r.amountCents) }}</td></tr></tbody></table>
      </div></section>
    </template>
  </section>
</template>

<script>
import { api } from '@/api';
import { currency, toDateInput, errorMessage } from '@yper/i18n';
import { findRecurring } from '../finance.js';

const previousMonth = month => {
  const [year, number] = month.split('-').map(Number);
  return number === 1 ? `${year - 1}-12` : `${year}-${String(number - 1).padStart(2, '0')}`;
};

export default {
  props: { accounts: { type: Array, required: true }, entries: { type: Array, default: () => [] } },
  data: () => ({ month: toDateInput().slice(0, 7), loading: true, error: '', months: [], cards: [], balances: [], open: '' }),
  computed: {
    current() { return this.months.find(m => m.month === this.month); },
    startBalance() {
      const balances = (this.months.find(m => m.month === previousMonth(this.month))?.balances || []).filter(b => b.kind !== 'card');
      return !balances.length || balances.some(b => b.balanceCents == null) ? null : balances.reduce((sum, b) => sum + b.balanceCents, 0);
    },
    endBalance() { return this.startBalance == null ? null : this.startBalance + this.current.resultCents; },
    income() { return this.current.incomeCents + this.current.reimbursementsCents; },
    spentShare() { return this.income ? `${(this.current.expenseCents / this.income * 100).toLocaleString(this.$i18n.locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%` : '—'; },
    balanceAccounts() { return this.balances.filter(a => a.kind !== 'card'); },
    totalBalance() { const values = this.balanceAccounts.map(this.balanceOf); return values.some(v => v == null) ? null : values.reduce((sum, v) => sum + v, 0); },
    openAccount() { return this.balanceAccounts.find(a => a._id === this.open); },
    openCard() { return this.cards.find(c => c.id === this.open); },
    recurring() { return findRecurring(this.entries); },
    // Card purchases are listed in their bills; transfers (including bill payments) move money, they are not spending.
    accountItems() { return (this.current?.details || []).filter(d => d.type !== 'transfer' && d.account === this.open); },
  },
  async mounted() { await this.load(); },
  methods: {
    money(value) { return value == null ? this.$t('finance.unknown') : currency(value / 100); },
    balanceOf(a) { return a.bankBalanceCents ?? a.currentBalanceCents; },
    toggle(id) { this.open = this.open === id ? '' : id; },
    async load() {
      if (!this.month) return;
      this.loading = true; this.error = '';
      try {
        const params = new URLSearchParams({ from: previousMonth(this.month), count: '2', today: toDateInput() });
        const [projection, cards] = await Promise.all([api.get(`/finance/projection?${params}`), api.get(`/finance/cards?month=${this.month}`)]);
        this.months = projection.months; this.balances = projection.accounts; this.cards = cards.cards;
      } catch (err) { this.error = errorMessage(this.$t, err); }
      finally { this.loading = false; }
    },
  },
};
</script>

<style scoped>
.month-view { display: grid; gap: 18px; min-width: 0; }
.month-head, .month-bills, .month-summary { grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr)); }
.card-head { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px; }
.month-view button.kpi { text-align: left; font: inherit; color: inherit; cursor: pointer; }
.month-view button.kpi[aria-expanded="true"] { outline: 2px solid var(--primary, #4f8cff); }
.negative { color: var(--danger, #e95c68); }
</style>
