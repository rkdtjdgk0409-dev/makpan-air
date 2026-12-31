import type { Hit } from '../shared/types.ts';
import { addDays } from '../shared/dates.ts';

/** 날짜가 정해진 표에서 가는 날마다 가장 싼 값. 날짜를 고르는 표는 어느 날의 가격인지 몰라서 빼요. */
export function dayPrices(hits: Hit[]) {
  const low = new Map<string, number>();
  for (const h of hits) if (h.departFrom === h.departTo) low.set(h.depart, Math.min(low.get(h.depart) ?? Infinity, h.price));
  return [...low].sort(([a], [b]) => a.localeCompare(b));
}

export interface Shift { day: string; stay: number; price: number; before?: number; after?: number }
/** 고른 날(없으면 가장 싼 날)의 최저가 표를 하루 앞당기거나 늦추면 얼마나 달라지는지. 여행 일수가 같은 표끼리만 견줘요. */
export function shiftDay(hits: Hit[], day = ''): Shift | undefined {
  const fixed = hits.filter((h) => h.departFrom === h.departTo && h.stayDays), low = (l: Hit[]) => l.reduce<Hit | undefined>((a, h) => (a && a.price <= h.price ? a : h), undefined);
  const base = low(day ? fixed.filter((h) => h.depart === day) : fixed);
  if (!base) return;
  const [before, after] = [-1, 1].map((n) => {
    const near = low(fixed.filter((h) => h.stayDays === base.stayDays && h.depart === addDays(base.depart, n)));
    return near && near.price - base.price;
  });
  return before === undefined && after === undefined ? undefined : { day: base.depart, stay: base.stayDays!, price: base.price, before, after };
}
