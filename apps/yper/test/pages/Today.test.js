import { measurementDate } from '../../src/measurementDates';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mountPage } from '@yper/test-utils';
import { number, date } from '@yper/i18n';
import ptBR from '../../src/locales/pt-BR.json';

vi.mock('@/api', async () => {
  const { createFakeApi } = await import('@yper/test-utils');
  const client = createFakeApi();
  return { ...client, default: client };
});

import client, { api } from '@/api';
import Today from '../../src/pages/Today.vue';

const DASHBOARD = {
  targets: { calories: 2000, protein: 150, carbs: 200, fat: 60 },
  consumed: { calories: 1000, protein: 100, carbs: 100, fat: 70 },
  remaining: { calories: 1000, protein: 50, carbs: 100, fat: -10 },
  mealsToday: 2,
  workoutsThisWeek: 3,
  workoutTargetPerWeek: 4,
  todaysWorkouts: [
    {
      _id: 'w1',
      name: 'Treino A',
      focus: 'Peito',
      items: [{ exercise: { name: 'Supino' }, sets: 3, reps: '10', weight: 50 }],
    },
  ],
  recentLogs: [
    {
      _id: 'l1',
      date: '2024-03-05T10:00:00Z',
      workout: { name: 'Treino A' },
      durationMinutes: 45,
      totalVolume: 1200,
    },
  ],
  lastMeasurement: { weightKg: 80.5, date: '2024-03-01T00:00:00Z' },
};

const NO_FINANCE = async (path) => (path.startsWith('/finance/cards') ? { cards: [] } : { accounts: [], months: [] });

async function mountToday(responder, finance = NO_FINANCE) {
  api.get.mockReset();
  api.get.mockImplementation((path) => {
    if (path.startsWith('/workouts/activity')) return { activity: [] };
    if (path.startsWith('/finance')) return finance(path);
    return responder(path);
  });
  return mountPage(Today, { messages: ptBR, api: client });
}

describe('Today', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('carrega o dashboard e renderiza macros, treino do dia e ultimos treinos', async () => {
    const { wrapper } = await mountToday(async (path) => {
      expect(path).toBe('/dashboard');
      return DASHBOARD;
    });

    expect(api.get).toHaveBeenCalledWith('/dashboard');
    expect(wrapper.text()).toContain('2 refeição(ões) registrada(s)');
    expect(wrapper.text()).toContain(`${number(1000)} / ${number(2000)} kcal`);
    expect(wrapper.text()).toContain(`${number(100)} / ${number(150)}g`);
    expect(wrapper.text()).toContain(`faltam ${number(1000)} kcal`);
    expect(wrapper.text()).toContain(`${number(10)}g acima da meta`);

    const caloriesBar = wrapper.findAll('.bar span')[0];
    expect(caloriesBar.attributes('style')).toContain('width: 50%');

    expect(wrapper.text()).toContain('Dias com treino: 0');
    expect(wrapper.text()).toContain('Treino A');
    expect(wrapper.text()).toContain('Peito');
    expect(wrapper.text()).toContain('Supino');
    expect(wrapper.text()).not.toContain('3x10');
    expect(wrapper.text()).toContain(`${number(50, 1)} kg`);

    expect(wrapper.text()).toContain(date('2024-03-05T10:00:00Z'));
    expect(wrapper.text()).toContain('45 min');
    expect(wrapper.text()).toContain(`${number(1200)} kg`);

    expect(wrapper.text()).toContain('Último peso:');
    expect(wrapper.text()).toContain(`${number(80.5, 1)} kg`);
    expect(wrapper.text()).toContain(measurementDate('2024-03-01T00:00:00Z'));
  });

  it('recalcula o foco com o grupo atual do exercicio populado', async () => {
    const { wrapper } = await mountToday(async () => ({
      ...DASHBOARD,
      todaysWorkouts: [{
        ...DASHBOARD.todaysWorkouts[0],
        items: [{ exercise: { _id: 'e1', name: 'Remada', muscleGroup: 'back' }, sets: 3, reps: '10' }],
      }],
    }));
    expect(wrapper.text()).toContain('Costas');
    expect(wrapper.text()).not.toContain('Peito');
  });

  it('mantem o foco legado quando nao ha exercicios para calcular', async () => {
    const { wrapper } = await mountToday(async () => ({
      ...DASHBOARD,
      todaysWorkouts: [{ ...DASHBOARD.todaysWorkouts[0], items: [] }],
    }));
    expect(wrapper.text()).toContain('Peito');
  });

  it('mostra estados vazios quando nao ha treino do dia, historico ou medicao', async () => {
    const { wrapper } = await mountToday(async () => ({
      ...DASHBOARD,
      todaysWorkouts: [],
      recentLogs: [],
      lastMeasurement: null,
    }));

    expect(wrapper.text()).toContain('Nenhum treino marcado para hoje.');
    expect(wrapper.text()).toContain('Nenhuma sessão detalhada recente. Consulte o calendário no Histórico.');
    expect(wrapper.text()).not.toContain('Último peso:');
  });

  it('mostra alerta de erro quando o dashboard falha ao carregar', async () => {
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
    await mountToday(async () => {
      throw new Error('falhou');
    });

    expect(alertSpy).toHaveBeenCalledWith('falhou');
  });

  it('mostra o resumo do Finance com saldo total, faturas do mes e saldo previsto', async () => {
    const finance = async (path) => {
      if (path.startsWith('/finance/cards')) return { cards: [{ id: 'c1', name: 'Nubank', bill: { totalCents: 331906 } }, { id: 'c2', name: 'Inter', bill: { totalCents: 124078 } }] };
      return {
        accounts: [{ _id: 'a', kind: 'operational', currentBalanceCents: 1, bankBalanceCents: 165913 }, { _id: 'r', kind: 'reserve', currentBalanceCents: 10000 }, { _id: 'c', kind: 'card', currentBalanceCents: -5000 }],
        months: [{ balances: [{ id: 'a', kind: 'operational', balanceCents: 100000 }, { id: 'c', kind: 'card', balanceCents: -1 }] }, { resultCents: -20000 }].map((m, i) => ({ ...m, month: path.match(/from=(\d{4}-\d{2})/)[1] && monthAt(path, i) })),
      };
    };
    const { wrapper } = await mountToday(async () => DASHBOARD, finance);
    const card = wrapper.find('.finance-summary');
    expect(card.text()).toContain('1.759,13');
    expect(card.text()).toContain('4.559,84');
    expect(card.text()).toContain('800,00');
    expect(card.find('a').attributes('href')).toBe('/finance');
    expect(api.get).toHaveBeenCalledWith(expect.stringMatching(/projection\?from=\d{4}-\d{2}&count=3&/));
  });

  it('esconde o resumo do Finance quando ele falha ou nao ha contas', async () => {
    const { wrapper } = await mountToday(async () => DASHBOARD, async () => { throw new Error('down'); });
    expect(wrapper.find('.finance-summary').exists()).toBe(false);
    expect(wrapper.text()).toContain('Treino A');
  });
});

function monthAt(path, offset) {
  const [year, month] = path.match(/from=(\d{4})-(\d{2})/).slice(1).map(Number);
  const index = year * 12 + month - 1 + offset;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}
