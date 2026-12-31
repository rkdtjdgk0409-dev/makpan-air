import type { Hit } from '../shared/types.ts';
import { cityOf } from '../shared/places.ts';
import { diffDays } from '../shared/dates.ts';
import { bySaving, isCheaper } from '../shared/search.ts';
import type { Sort } from './view.ts';

export interface Shelf { sort: Sort; name: string; hits: Hit[] }

/** 첫 화면에 바로 보여 주는 표. 도시마다 하나씩 다섯 개까지예요. 출발이 정해지고 예산(원) 안에서 살 수 있는 것만 골라서, 적힌 가격으로 정말 떠날 수 있어요. */
export function shelves(all: Hit[], cap: number, today: string, last?: string): Shelf[] {
  const ok = all.filter((h) => h.confirmed !== false && h.price <= cap);
  const five = (l: Hit[]) => {
    const seen = new Set<string>();
    return l.filter((h) => !seen.has(cityOf(h.to)) && seen.add(cityOf(h.to))).slice(0, 5);
  };
  const list: Shelf[] = [
    // 고른 기간 밖에서도 파는 표는 적힌 값이 다른 날의 값일 수 있어서 빼요.
    { sort: 'save', name: '많이 싼 표', hits: five(ok.filter((h) => isCheaper(h) && h.last === h.departTo).sort(bySaving)) },
    { sort: 'soon', name: '2주 안에 떠나는 표', hits: five(ok.filter((h) => diffDays(today, h.departTo) <= 14)).sort((a, b) => a.depart.localeCompare(b.depart) || a.price - b.price) },
    { sort: 'new', name: '새로 나온 표', hits: last ? five(newOnes(ok, last)) : [] },
  ];
  return list.filter((s) => s.hits.length);
}

/** last 뒤에 처음 나온 표, 늦게 나온 것부터 */
export const newOnes = (l: Hit[], last: string) => l.filter((h) => h.since && h.since > last).sort((a, b) => b.since!.localeCompare(a.since!) || a.price - b.price);
