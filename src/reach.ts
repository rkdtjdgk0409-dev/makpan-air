import type { Overview } from '../shared/types.ts';
import { isKorea } from '../shared/places.ts';
import { inBudget } from './budget.ts';

/** 예산(만원) 안에서 갈 수 있는 곳을 종류마다 세요. 땡처리와 일반 항공권이 다 있는 도시는 total에서 한 번만 세요. 해외와 국내는 지금 갈 수 있는 곳을, 없으면 일반 항공권으로 갈 수 있는 곳을 나눈 것이에요. */
export function reach(info: Overview, budget: number) {
  const all = inBudget(info.cities, budget), normal = inBudget(info.normal, budget), shown = all.length ? all : normal, home = shown.filter((c) => isKorea(c.low.to)).length;
  return { total: all.length, bulk: inBudget(info.bulk, budget).length, normal: normal.length, abroad: shown.length - home, home, untimed: info.untimed.filter((n) => n <= budget * 10000).length };
}
