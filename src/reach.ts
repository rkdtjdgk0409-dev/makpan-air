import type { CityDeal, Overview, Query } from '../shared/types.ts';
import { addDays } from '../shared/dates.ts';
import { isKorea } from '../shared/places.ts';
import { inBudget } from './budget.ts';

/** 예산(만원) 안에서 갈 수 있는 곳을 종류마다 세요. 땡처리와 일반 항공권이 다 있는 도시는 total에서 한 번만 세요. 해외와 국내는 지금 갈 수 있는 곳을, 없으면 일반 항공권으로 갈 수 있는 곳을 나눈 것이에요. */
export function reach(info: Overview, budget: number) {
  const all = inBudget(info.cities, budget), normal = inBudget(info.normal, budget), shown = all.length ? all : normal, home = shown.filter((c) => isKorea(c.low.to)).length;
  return { total: all.length, bulk: inBudget(info.bulk, budget).length, normal: normal.length, abroad: shown.length - home, home, untimed: info.untimed.filter((n) => n <= budget * 10000).length };
}

/**
 * 첫 화면이 무엇을 말할지. all은 땡처리도 있음, normal은 일반 항공권만 있음, wait은 땡처리만 보기로 했는데 없고 일반 항공권은 있음,
 * low는 예산이 모자람, none은 이 조건의 표가 하나도 없음이에요.
 */
export function heroOf(info: Overview, budget: number): 'all' | 'normal' | 'wait' | 'low' | 'none' {
  if (inBudget(info.bulk, budget).length) return 'all';
  if (inBudget(info.cities, budget).length) return 'normal';
  return inBudget(info.normal, budget).length ? 'wait' : info.cities.length || info.normal.length ? 'low' : 'none';
}

/** 땡처리가 없을 때 하나씩만 바꿔 볼 조건 */
export function eased(q: Query, today: string): { label: string; q: Query }[] {
  const end = addDays(today, 60);
  return [
    ...(q.leave !== undefined ? [{ label: '연차 조건 풀기', q: { ...q, leave: undefined } }] : []),
    ...(q.directOnly ? [{ label: '직항 조건 풀기', q: { ...q, directOnly: false } }] : []),
    ...(q.end < end ? [{ label: '기간을 60일로 넓히기', q: { ...q, dateMode: 'within' as const, start: today, end } }] : []),
  ];
}
/** 예산(만원)을 얼마로 올리면 땡처리가 나오는지. 가장 싼 땡처리를 살 수 있는 만원 단위까지만 올려요. over는 한 사람이 더 낼 값이에요. */
export function raise(bulk: CityDeal[], budget: number) {
  const low = Math.min(...bulk.map((c) => c.price)), next = Math.ceil(low / 10000);
  return next > budget && low < Infinity ? { budget: next, cities: inBudget(bulk, next).length, over: low - budget * 10000 } : undefined;
}
