import type { QuickAsk } from '../shared/quick.ts';
import type { CityDeal, Overview } from '../shared/types.ts';
import { isBulk } from '../shared/search.ts';

/** 가격 막대의 눈금은 만원이고, 100만원보다 비싼 곳은 막대 끝에 모아요. */
const TOP = 100;
const up = (won: number) => Math.ceil(won / 10000);

/** 막대의 양 끝. 가장 싼 표의 가격에서 시작해요. 이미 고른 금액(keep)이 그 밖에 있으면 거기까지 늘려서, 고른 금액이 저절로 바뀌지 않아요. */
export function priceRange(list: { price: number }[], keep?: number) {
  if (!list.length) return { min: keep ?? 0, max: keep ?? 0 };
  const all = list.map((x) => x.price), min = up(Math.min(...all)), max = Math.max(min, Math.min(TOP, up(Math.max(...all))));
  return { min: Math.min(min, keep ?? min), max: Math.max(max, keep ?? max) };
}
export const inBudget = (cities: CityDeal[], budget: number) => cities.filter((c) => c.price <= budget * 10000);
/** 정말 떠날 수 있는 표가 있는 도시부터. 인원이 모여야 떠나는 표는 뒤에 둬요. */
export const sureFirst = (cities: CityDeal[]) => [...cities.filter((c) => !c.unsure), ...cities.filter((c) => c.unsure)];

/** 처음 보여 줄 예산. 여섯 곳 이상 갈 수 있는 가장 낮은 금액이에요. */
export function firstBudget(cities: CityDeal[]) {
  const { min, max } = priceRange(cities);
  const b = [20, 30, 35, 40, 50, 60, 80].find((n) => inBudget(cities, n).length >= 6) ?? max;
  return Math.max(min, Math.min(b, max));
}

/** 예산 막대가 재는 도시. 땡처리만 보는데 하나도 없으면 일반 항공권으로 갈 수 있는 곳이에요. */
export const pool = (info: Pick<Overview, 'cities' | 'normal'>) => (info.cities.length ? info.cities : info.normal);
/** 첫 화면에 처음 놓는 예산. 땡처리로 여섯 곳 이상 갈 수 있으면 땡처리를 먼저 보여 줘요. */
export const startBudget = (info: Overview) => firstBudget(info.bulk.length >= 6 ? info.bulk : pool(info));

/** 첫 화면에 스티커로 붙일 도시. 출발이 정해진 땡처리, 일반 항공권 순서예요. 그 안에서는 예산에 가까운 도시 중 표가 많은 순이라서, 예산을 조금만 옮겨도 보이는 도시가 바뀌어요. */
export function showcase(cities: CityDeal[], budget: number, n: number) {
  const ok = inBudget(cities, budget), near = budget * 10000 * 0.75;
  const list = [
    ...ok.filter((c) => c.price > near).sort((a, b) => b.count - a.count),
    ...ok.filter((c) => c.price <= near).sort((a, b) => b.price - a.price),
  ];
  return sureFirst([...list.filter((c) => isBulk(c.low)), ...list.filter((c) => !isBulk(c.low))]).slice(0, n);
}

/** 바로가기의 숫자와 검색 주소를 한 번에 계산합니다. 한도를 풀려면 별도 버튼을 눌러야 해요. */
export function budgetShortcuts(asks: QuickAsk[], info: Overview, budget: number) {
  const limit = budget * 10000;
  return asks.flatMap((a, i) => {
    if (a.max && a.max >= limit) return [];
    const max = a.max || limit, prices = info.quickPrices?.[i];
    const n = prices?.filter((price) => price <= max).length;
    if (!info.quick[i] || (a.max && !n)) return [];
    return [{ ...a, max, n, ...(i === 0 && n !== undefined && info.quick[i] > n ? { more: info.quick[i] } : {}) }];
  });
}
