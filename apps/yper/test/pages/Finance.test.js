import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mountPage } from '@yper/test-utils';
import { flushPromises } from '@vue/test-utils';
import ptBR from '../../src/locales/pt-BR.json';
import { moneyToCents, activeIn, findRecurring } from '../../src/finance.js';
vi.mock('@/api', async () => {
  const { createFakeApi } = await import('@yper/test-utils');
  const client = createFakeApi(); return { ...client, default: client };
});
import client, { api } from '@/api';
import Finance from '../../src/pages/Finance.vue';
const account = { _id: 'account', revision: 0, name: 'Principal', kind: 'operational', openingDate: '2026-10-01', openingBalanceCents: 100000 };
beforeEach(() => {
  vi.clearAllMocks();
  api.get.mockImplementation(async path => {
    if (path === '/finance/accounts') return { accounts: [account] };
    if (path === '/finance/entries') return { entries: [] };
    if (path === '/finance/estimates') return { estimates: [] };
    return { accounts: [{ ...account, currentBalanceCents: 100000 }], months: [] };
  });
  api.post.mockResolvedValue({});
});
describe('Finance', () => {
  it('displays the reported bank balance including zero rather than adding the ledger to it', async () => {
    const get = api.get.getMockImplementation();
    api.get.mockImplementation(async path => path.startsWith('/finance/projection')
      ? { accounts: [{ ...account, currentBalanceCents: 99000, bankBalanceCents: 0, bankBalanceAt: '2026-11-04T12:00:00Z' }], months: [] }
      : get(path));
    const { wrapper } = await mountPage(Finance, { messages: ptBR, api: client });
    await wrapper.findAll('.tabs .btn')[1].trigger('click');
    expect(wrapper.find('.kpi-value').text()).toContain('0,00');
    expect(wrapper.find('.kpi-hint').text()).toContain(ptBR.banking.reportedBalance);
    expect(wrapper.text()).toContain(ptBR.banking.balanceHint);
    wrapper.unmount();
  });
  it('preserves cent precision and rejects ambiguous or fractional-cent amounts', () => {
    expect(moneyToCents('12,34')).toBe(1234);
    expect(moneyToCents('0.29')).toBe(29);
    expect(moneyToCents('-0,01')).toBe(-1);
    for (const v of ['', '1.001', '1.234,50', '1e3', 'NaN']) expect(() => moneyToCents(v)).toThrow();
  });
  it('loads accounts and a 12 month projection without writing records', async () => {
    const { wrapper } = await mountPage(Finance, { messages: ptBR, api: client });
    await wrapper.findAll('.tabs .btn')[1].trigger('click');
    expect(wrapper.text()).toContain(ptBR.finance.coverage);
    expect(api.get).toHaveBeenCalledWith(expect.stringContaining('/finance/projection?from='));
    expect(api.post).not.toHaveBeenCalled();
    await wrapper.find('#finance-count').setValue(3);
    await flushPromises();
    expect(api.get).toHaveBeenLastCalledWith(expect.stringContaining('count=3'));
    wrapper.unmount();
  });
  it('creates installment entries with exact cents and specified installment numbers', async () => {
    const { wrapper } = await mountPage(Finance, { messages: ptBR, api: client });
    wrapper.vm.openEntry(); await flushPromises();
    Object.assign(wrapper.vm.form, { description: 'Compra', amount: '123,45', category: 'Casa', repeat: 'installments', installment: 2, totalInstallments: 4 });
    await wrapper.vm.save();
    expect(api.post).toHaveBeenCalledWith('/finance/entries', expect.objectContaining({ amountCents: 12345, installment: 2, totalInstallments: 4, account: 'account' }));
    expect(wrapper.vm.modal).toBe('');
    wrapper.unmount();
  });
  it('keeps the form and entered data on validation failure', async () => {
    const { wrapper } = await mountPage(Finance, { messages: ptBR, api: client });
    wrapper.vm.openEntry(); wrapper.vm.form.amount = '1.001';
    await wrapper.vm.save();
    expect(api.post).not.toHaveBeenCalled();
    expect(wrapper.vm.formError).toBe(ptBR.finance.invalidMoney);
    expect(wrapper.vm.modal).toBe('entries');
    wrapper.unmount();
  });
  it('keeps unknown opening balance distinct from zero', async () => {
    const { wrapper } = await mountPage(Finance, { messages: ptBR, api: client });
    wrapper.vm.openAccount(); wrapper.vm.form.name = 'Reserva'; await wrapper.vm.save();
    expect(api.post).toHaveBeenCalledWith('/finance/accounts', expect.objectContaining({ openingBalanceCents: null }));
    wrapper.unmount();
  });
  it('syncs connected bank accounts from the finance page and reloads the projection', async () => {
    const get = api.get.getMockImplementation();
    const recent = new Date(Date.now() - 10 * 60000).toISOString();
    api.get.mockImplementation(async path => path.startsWith('/finance/projection')
      ? { accounts: [{ ...account, bankBalanceCents: 100, bankLastSuccess: recent }], months: [] } : get(path));
    api.post.mockResolvedValue({ results: [{ status: 'ok', imported: 2, updated: 0, transfers: 1 }] });
    const { wrapper } = await mountPage(Finance, { messages: ptBR, api: client });
    expect(api.post).not.toHaveBeenCalled();
    const calls = api.get.mock.calls.filter(([path]) => path.startsWith('/finance/projection')).length;
    await wrapper.find('.sync-banks').trigger('click'); await flushPromises();
    expect(api.post).toHaveBeenCalledWith('/finance/banking/sync', {});
    expect(api.get.mock.calls.filter(([path]) => path.startsWith('/finance/projection')).length).toBeGreaterThan(calls);
    expect(wrapper.text()).toContain('2 incluído(s)');
    wrapper.unmount();
  });
  it('syncs automatically on open when a connected account was read more than one hour ago', async () => {
    const get = api.get.getMockImplementation();
    const stale = new Date(Date.now() - 2 * 3600000).toISOString();
    api.get.mockImplementation(async path => path.startsWith('/finance/projection')
      ? { accounts: [{ ...account, bankBalanceCents: 100, bankLastSuccess: stale }], months: [] } : get(path));
    const { wrapper } = await mountPage(Finance, { messages: ptBR, api: client });
    await flushPromises();
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(api.post).toHaveBeenCalledWith('/finance/banking/sync', {});
    wrapper.unmount();
  });
  it('does not show the sync action without connected accounts', async () => {
    const { wrapper } = await mountPage(Finance, { messages: ptBR, api: client });
    expect(wrapper.find('.sync-banks').exists()).toBe(false);
    wrapper.unmount();
  });
  it('shows main projection metrics and reveals the others on demand', async () => {
    const get = api.get.getMockImplementation();
    const month = { month: '2026-11', incomeCents: 1, reimbursementsCents: 0, expenseCents: 2, paidExpenseCents: 0, estimateCents: 0, overdueCents: 0, transferCents: 0, resultCents: -1, operationalCents: null, reserveCents: null, balanceCents: 5, groups: {}, details: [] };
    api.get.mockImplementation(async path => path.startsWith('/finance/projection') ? { accounts: [account], months: [month], bankPending: 3 } : get(path));
    const { wrapper } = await mountPage(Finance, { messages: ptBR, api: client });
    await wrapper.findAll('.tabs .btn')[1].trigger('click');
    const rows = () => wrapper.findAll('.comparison tbody th').map(th => th.text());
    expect(rows()).toEqual([ptBR.finance.incomeCents, ptBR.finance.expenseCents, ptBR.finance.resultCents, ptBR.finance.balanceCents]);
    await wrapper.find('.more-metrics').trigger('click');
    expect(rows()).toContain(ptBR.finance.overdueCents);
    expect(wrapper.find('.pending').exists()).toBe(true);
    await wrapper.findAll('.tabs .btn')[3].trigger('click');
    expect(wrapper.find('.pending').exists()).toBe(false);
    wrapper.unmount();
  });
  it('filters entries by origin and active month and shows their category', async () => {
    const get = api.get.getMockImplementation();
    const entries = [
      { _id: 'imported', revision: 0, description: 'Mercado', type: 'expense', repeat: 'once', date: '2026-10-05', amountCents: 100, account: 'account', category: '', bankSource: 'm1', overrides: [] },
      { _id: 'plan', revision: 0, description: 'Aluguel', type: 'expense', repeat: 'monthly', date: '2026-01-10', amountCents: 200, account: 'account', category: 'Casa', overrides: [] },
      { _id: 'old', revision: 0, description: 'Antigo', type: 'expense', repeat: 'once', date: '2026-09-05', amountCents: 300, account: 'account', category: 'Casa', overrides: [] },
    ];
    api.get.mockImplementation(async path => path === '/finance/entries' ? { entries } : get(path));
    const { wrapper } = await mountPage(Finance, { messages: ptBR, api: client });
    await wrapper.findAll('.tabs .btn')[3].trigger('click');
    await wrapper.find('#entries-month').setValue('2026-10');
    const names = () => wrapper.findAll('.entries-list strong:first-child').map(n => n.text());
    expect(names()).toEqual(['Mercado', 'Aluguel']);
    expect(wrapper.find('.entries-list').text()).toContain(ptBR.banking.uncategorized);
    await wrapper.find('#entries-origin').setValue('planned');
    expect(names()).toEqual(['Aluguel']);
    await wrapper.find('#entries-origin').setValue('imported');
    expect(names()).toEqual(['Mercado']);
    wrapper.unmount();
  });
  it('knows when a plan is active in a month', () => {
    expect(activeIn({ repeat: 'once', date: '2026-10-05' }, '2026-10')).toBe(true);
    expect(activeIn({ repeat: 'once', date: '2026-10-05' }, '2026-11')).toBe(false);
    expect(activeIn({ repeat: 'monthly', date: '2026-01-10', endDate: '2026-06-10' }, '2026-07')).toBe(false);
    expect(activeIn({ repeat: 'monthly', date: '2026-01-10' }, '2025-12')).toBe(false);
    expect(activeIn({ repeat: 'installments', date: '2026-01-10', installment: 2, totalInstallments: 4 }, '2026-03')).toBe(true);
    expect(activeIn({ repeat: 'installments', date: '2026-01-10', installment: 2, totalInstallments: 4 }, '2026-04')).toBe(false);
    expect(activeIn({ repeat: 'once', date: '2026-10-05' }, '')).toBe(true);
  });
  it('opens on a summary with account balances, total and card bills, revealing movements on click', async () => {
    const card = { _id: 'card', revision: 0, name: 'Cartão Nubank', kind: 'card', openingDate: '2026-11-01', openingBalanceCents: null };
    const reserve = { _id: 'reserve', revision: 0, name: 'Reserva', kind: 'reserve', openingDate: '2026-10-01', openingBalanceCents: 0 };
    const previous = { month: '2026-10', balances: [{ id: 'account', kind: 'operational', balanceCents: 100000 }, { id: 'reserve', kind: 'reserve', balanceCents: 65913 }, { id: 'card', kind: 'card', balanceCents: -5000 }], details: [] };
    const current = { month: '2026-11', incomeCents: 400000, reimbursementsCents: 0, expenseCents: 100000, resultCents: 300000, groups: { financing: 170086 }, balances: [], details: [
      { id: 'd1', description: 'Salário', type: 'income', account: 'account', amountCents: 400000, cashDate: '2026-11-05', category: '' },
      { id: 'd2', description: 'Pagamento de fatura', type: 'transfer', account: 'account', toAccount: 'card', amountCents: 345692, cashDate: '2026-11-16', category: '' },
      { id: 'd3', description: 'Compra no cartão', type: 'expense', account: 'card', amountCents: 31644, cashDate: '2026-11-03', category: 'Carro' },
      { id: 'd4', description: 'Academia', type: 'expense', account: 'account', amountCents: 11500, cashDate: '2026-11-07', category: 'Pessoal' }] };
    const cards = [{ id: 'l1', account: 'card', name: 'Cartão Nubank', bill: { closingDate: '2026-11-09', dueDate: '2026-11-16', totalCents: 345692 },
      items: [{ id: 'i1', description: 'Pneu Store', category: 'Carro', date: '2026-11-03', installmentNumber: 3, totalInstallments: 10, amountCents: 31644, remainingCents: 221508 }] }];
    const balances = [{ ...account, currentBalanceCents: 99000, bankBalanceCents: 123400 }, { ...reserve, currentBalanceCents: 50000 }, { ...card, currentBalanceCents: -5000 }];
    api.get.mockImplementation(async path => {
      if (path === '/finance/accounts') return { accounts: [account, reserve, card] };
      if (path === '/finance/entries') return { entries: [] };
      if (path === '/finance/estimates') return { estimates: [] };
      if (path.startsWith('/finance/cards')) return { cards };
      if (path.includes('from=2026-10')) return { accounts: balances, months: [previous, current] };
      return { accounts: balances, months: [] };
    });
    const { wrapper } = await mountPage(Finance, { messages: ptBR, api: client });
    await wrapper.find('#month-pick').setValue('2026-11'); await flushPromises();
    expect(api.get).toHaveBeenCalledWith(expect.stringMatching(/projection\?from=2026-10&count=3&/));
    const month = wrapper.find('.month-view');
    const head = month.find('.month-head').text();
    expect(head).toContain('1.659,13'); expect(head).toContain('4.000,00'); expect(head).toContain('1.000,00');
    expect(head).toContain('3.000,00'); expect(head).toContain('4.659,13'); expect(head).toContain('25,0%');
    expect(month.find('.month-bills').text()).toContain('1.700,86');
    const summary = month.find('.month-summary').text();
    expect(summary).toContain('Principal'); expect(summary).toContain('1.234,00');
    expect(summary).toContain('Reserva'); expect(summary).toContain('500,00');
    expect(summary).toContain('1.734,00');
    expect(month.find('.month-bills').text()).toContain('Cartão Nubank'); expect(month.find('.month-bills').text()).toContain('3.456,92');
    expect(month.text()).not.toContain('Salário'); expect(month.text()).not.toContain('Pneu Store');
    await month.find('[data-account="account"]').trigger('click');
    const accountBlock = month.find('.month-account').text();
    expect(accountBlock).toContain('Salário'); expect(accountBlock).toContain('Academia');
    expect(accountBlock).not.toContain('Compra no cartão'); expect(accountBlock).not.toContain('Pagamento de fatura');
    await month.find('[data-card="l1"]').trigger('click');
    const cardBlock = month.find('.month-card').text();
    expect(cardBlock).toContain('3/10'); expect(cardBlock).toContain('2.215,08');
    wrapper.unmount();
  });
  it('flags likely recurring expenses such as subscriptions', () => {
    const e = (id, description, date, amountCents, extra = {}) => ({ _id: id, description, type: 'expense', repeat: 'once', date, amountCents, ...extra });
    const result = findRecurring([
      e('1', 'NETFLIX.COM 0923', '2026-09-10', 5590), e('2', 'Netflix.com 1023', '2026-10-10', 5590), e('3', 'NETFLIX.COM 1123', '2026-11-10', 5990),
      e('4', 'Mercado', '2026-10-02', 30000), e('5', 'Mercado', '2026-11-03', 9000),
      e('6', 'Padaria', '2026-11-01', 1000), e('7', 'Padaria', '2026-11-20', 1000),
      e('8', 'Aluguel', '2026-01-05', 200000, { repeat: 'monthly' }),
      e('11', 'Crocs Brasil 2/3', '2026-10-04', 6570), e('12', 'Crocs Brasil 3/3', '2026-11-04', 6570),
      e('13', 'Notebook', '2026-10-04', 30000, { repeat: 'installments' }), e('14', 'Notebook', '2026-11-04', 30000, { repeat: 'installments' }),
      { _id: '9', description: 'Salário', type: 'income', repeat: 'once', date: '2026-10-05', amountCents: 1 }, { _id: '10', description: 'Salário', type: 'income', repeat: 'once', date: '2026-11-05', amountCents: 1 },
    ]);
    expect(result.map(r => r.description)).toEqual(['Aluguel', 'NETFLIX.COM 1123']);
    expect(result[1]).toMatchObject({ amountCents: 5990, months: 3 });
  });
  it('lists recurring expenses with their monthly total on the month view', async () => {
    const entries = ['2026-09-10', '2026-10-10'].map((date, i) => ({ _id: `s${i}`, revision: 0, description: 'Spotify', type: 'expense', repeat: 'once', date, amountCents: 2190, account: 'account', overrides: [] }));
    api.get.mockImplementation(async path => {
      if (path === '/finance/accounts') return { accounts: [account] };
      if (path === '/finance/entries') return { entries };
      if (path === '/finance/estimates') return { estimates: [] };
      if (path.startsWith('/finance/cards')) return { cards: [] };
      return { accounts: [account], months: [] };
    });
    const { wrapper } = await mountPage(Finance, { messages: ptBR, api: client });
    await flushPromises();
    const block = wrapper.find('.month-recurring').text();
    expect(block).toContain('Spotify'); expect(block).toContain('21,90');
    wrapper.unmount();
  });
});
