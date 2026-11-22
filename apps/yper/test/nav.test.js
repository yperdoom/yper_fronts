import { describe, it, expect } from 'vitest';
import { NAV } from '../src/nav.js';
import { routes } from '../src/router.js';
import ptBR from '../src/locales/pt-BR.json';
import enUS from '../src/locales/en-US.json';

function getKey(obj, path) {
  return path.split('.').reduce((acc, key) => (acc ? acc[key] : undefined), obj);
}
const links = NAV.flatMap((item) => item.items || [item]);

describe('nav', () => {
  it('todo labelKey existe em pt-BR e en-US, inclusive dos grupos', () => {
    for (const item of [...NAV, ...links]) {
      expect(getKey(ptBR, item.labelKey)).toBeTruthy();
      expect(getKey(enUS, item.labelKey)).toBeTruthy();
    }
  });

  it('todo "to" aponta para uma rota registrada', () => {
    const paths = routes.map((route) => route.path);
    for (const item of links) expect(paths).toContain(item.to);
  });

  it('agrupa as telas nos modulos Muscle, Nutrition e Finance com Inicio no topo', () => {
    expect(NAV[0]).toMatchObject({ to: '/home', labelKey: 'nav.home' });
    const groups = Object.fromEntries(NAV.filter((i) => i.items).map((g) => [g.labelKey, g.items.map((i) => i.to)]));
    expect(groups).toEqual({
      'nav.modules.muscle': ['/workouts', '/exercises', '/history', '/measurements', '/profile'],
      'nav.modules.nutrition': ['/nutrition', '/foods'],
      'nav.modules.finance': ['/finance', '/finance/banking'],
    });
    expect(NAV.at(-1).to).toBe('/notifications');
  });
});
