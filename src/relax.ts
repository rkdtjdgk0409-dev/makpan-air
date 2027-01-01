import type { Deal, Query } from '../shared/types.ts';
import { addDays } from '../shared/dates.ts';
import { cityOf } from '../shared/places.ts';
import { search } from '../shared/search.ts';
import { applyFilter, type Filter } from './filter.ts';

/** 조건 하나만 풀었을 때의 검색과, 그때 나오는 표와 도시의 수, 1인 최저가. over는 예산을 올려야 할 때 한 사람이 더 낼 값이에요. */
export interface Relaxed { label: string; q: Query; filter: Filter; count: number; cities: number; low: number; over?: number }

/** 조건을 이보다 더 넓힐 수 없게 푼 검색. relax에 줄 표를 한 번에 받을 때 써요. */
export const widest = (q: Query, today: string): Query => ({ ...q, from: '', dateMode: 'within', start: today, end: addDays(today, 180), directOnly: false, sureOnly: false, bulkOnly: false, cheaperOnly: false, leave: undefined, by: undefined });

/** 맞는 표가 없을 때 조건을 하나씩만 풀어 봐요. 조금 바꾸는 것부터 돌려줘요. 인원과 도착지는 바꾸지 않아요. */
export function relax(deals: Deal[], q: Query, f: Filter, today: string): Relaxed[] {
  const far = addDays(today, 60), all: [label: string, on: boolean, q: Partial<Query>, f: Partial<Filter>][] = [
    ['가는 날 조건 풀기', !!f.day, {}, { day: '' }],
    ['떠나는 요일 조건 풀기', f.dow.length > 0, {}, { dow: [] }],
    ['출발 시간 조건 풀기', f.time.length > 0, {}, { time: [] }],
    ['여행 일수 조건 풀기', f.stay.length > 0, {}, { stay: [] }],
    ['항공사 조건 풀기', f.airline.length > 0, {}, { airline: [] }],
    ['파는 곳 조건 풀기', f.source.length > 0, {}, { source: [] }],
    ['직항 조건 풀기', q.directOnly, { directOnly: false }, {}],
    ['연차 조건 풀기', q.leave !== undefined, { leave: undefined }, {}],
    ['돌아오는 시각 조건 풀기', !!q.by, { by: undefined }, {}],
    ['짐 조건 풀기', f.bag.length > 0, {}, { bag: [] }],
    ['일반보다 싼 표 조건 풀기', q.cheaperOnly, { cheaperOnly: false }, {}],
    ['출발 미확정 표까지 보기', q.sureOnly, { sureOnly: false }, {}],
    ['일반 항공권까지 보기', q.bulkOnly, { bulkOnly: false, cheaperOnly: false }, {}],
    ['앞뒤 3일까지 넓히기', q.dateMode === 'exact', { dateMode: 'within', start: [addDays(q.start, -3), today].sort()[1], end: addDays(q.end, 3) }, {}],
    ['기간을 60일로 넓히기', q.end < far, { dateMode: 'within', start: today, end: far }, { day: '' }],
  ];
  const tries: Pick<Relaxed, 'label' | 'q' | 'filter' | 'over'>[] = all.filter(([, on]) => on).map(([label, , dq, df]) => ({ label, q: { ...q, ...dq }, filter: { ...f, ...df } }));
  if (f.maxPrice) {
    // 가장 싼 표를 살 수 있는 만원 단위까지만 올려요.
    const [low] = applyFilter(search(deals, q, today), { ...f, maxPrice: 0 }), maxPrice = low && Math.ceil(low.price / 10000) * 10000;
    if (low) tries.push({ label: `예산을 ${maxPrice / 10000}만원으로 올리기`, q, filter: { ...f, maxPrice }, over: low.price - f.maxPrice });
  }
  if (q.from) tries.push({ label: '다른 출발지까지 보기', q: { ...q, from: '' }, filter: f });
  return tries.map((t) => {
    const hits = applyFilter(search(deals, t.q, today), t.filter);
    return { ...t, count: hits.length, cities: new Set(hits.map((h) => cityOf(h.to))).size, low: hits[0]?.price ?? 0 };
  }).filter((t) => t.count);
}
