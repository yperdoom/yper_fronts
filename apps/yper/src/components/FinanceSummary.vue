<template>
  <section v-if="accounts.length" class="card finance-summary">
    <div class="card-head">
      <h2>{{ $t('nav.modules.finance') }}</h2>
      <router-link to="/finance" class="badge badge-accent">{{ $t('home.finance.open') }}</router-link>
    </div>
    <div class="card-body grid summary">
      <div class="kpi"><div class="kpi-label">{{ $t('finance.totalBalance') }}</div><div class="kpi-value">{{ money(balance) }}</div></div>
      <div class="kpi"><div class="kpi-label">{{ $t('home.finance.bills') }}</div><div class="kpi-value">{{ money(bills) }}</div></div>
      <div class="kpi"><div class="kpi-label">{{ $t('finance.monthEnd') }}</div><div class="kpi-value" :class="{ negative: endBalance < 0 }">{{ money(endBalance) }}</div></div>
    </div>
  </section>
</template>

<script>
import { api } from '@/api';
import { currency, toDateInput } from '@yper/i18n';
import { previousMonth, totalBalance, monthStartBalance } from '../finance.js';

export default {
  name: 'FinanceSummary',
  data: () => ({ month: toDateInput().slice(0, 7), accounts: [], months: [], cards: [] }),
  computed: {
    balance() { return totalBalance(this.accounts); },
    bills() { return this.cards.reduce((sum, c) => sum + c.bill.totalCents, 0); },
    endBalance() {
      const start = monthStartBalance(this.months, this.month);
      const current = this.months.find(m => m.month === this.month);
      return start == null || !current ? null : start + current.resultCents;
    },
  },
  async mounted() {
    try {
      const params = new URLSearchParams({ from: previousMonth(this.month), count: '2', today: toDateInput() });
      const [projection, cards] = await Promise.all([api.get(`/finance/projection?${params}`), api.get(`/finance/cards?month=${this.month}`)]);
      this.accounts = projection.accounts; this.months = projection.months; this.cards = cards.cards;
    } catch {
      this.accounts = [];
    }
  },
  methods: {
    money(value) { return value == null ? this.$t('finance.unknown') : currency(value / 100); },
  },
};
</script>

<style scoped>
.summary { grid-template-columns: repeat(auto-fit, minmax(min(100%, 160px), 1fr)); }
.negative { color: var(--danger); }
</style>
