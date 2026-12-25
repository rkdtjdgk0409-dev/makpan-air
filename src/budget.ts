import type { CityDeal } from '../shared/types.ts';

/** 가격 막대의 눈금은 만원이고, 100만원보다 비싼 곳은 막대 끝에 모아요. */
const TOP = 100;
const up = (won: number) => Math.ceil(won / 10000);

/** 막대의 양 끝. 가장 싼 표의 가격에서 시작해서 결과가 0개인 자리가 없어요. */
export function priceRange(list: { price: number }[]) {
  if (!list.length) return { min: 0, max: 0 };
  const all = list.map((x) => x.price), min = up(Math.min(...all));
  return { min, max: Math.max(min, Math.min(TOP, up(Math.max(...all)))) };
}
export const inBudget = (cities: CityDeal[], budget: number) => cities.filter((c) => c.price <= budget * 10000);

/** 처음 보여 줄 예산. 여섯 곳 이상 갈 수 있는 가장 낮은 금액이에요. */
export function firstBudget(cities: CityDeal[]) {
  const { min, max } = priceRange(cities);
  const b = [20, 30, 35, 40, 50, 60, 80].find((n) => inBudget(cities, n).length >= 6) ?? max;
  return Math.max(min, Math.min(b, max));
}

/** 예산에 가까운 도시 중 표가 많은 순. 예산을 조금만 옮겨도 보이는 도시가 바뀌게 해요. */
export function showcase(cities: CityDeal[], budget: number, n: number) {
  const ok = inBudget(cities, budget), near = budget * 10000 * 0.75;
  return [
    ...ok.filter((c) => c.price > near).sort((a, b) => b.count - a.count),
    ...ok.filter((c) => c.price <= near).sort((a, b) => b.price - a.price),
  ].slice(0, n);
}
