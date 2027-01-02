import type { Hit, Query } from '../shared/types.ts';
import { cityOf } from '../shared/places.ts';
import { addDays } from '../shared/dates.ts';
import { weekendOf } from '../shared/leave.ts';
import { parseQuery, toParams } from '../shared/query.ts';
import { LISTS, NO_FILTER, type Filter } from './filter.ts';

export const SORTS = { price: '가격 낮은순', save: '참고가보다 싼순', leave: '연차 적은순', soon: '출발 빠른순', new: '새로 나온순' };
export type Sort = keyof typeof SORTS;
/** 검색 결과 화면 하나의 상태. 방문 기록마다 따로 두어서 뒤로 가도 정렬과 필터가 남아 있어요. */
export interface ResultsView {
  name: 'results'; q: Query; filter: Filter; sort: Sort; shown: number; grouped: boolean;
  /** 탭을 지정하지 않으면 일반·땡처리를 함께 가격순으로 열어요. */
  tab?: 'normal' | 'bulk';
  /** 예산이 넘는 표까지 펼쳐 뒀는지 */
  over?: boolean;
  /** 링크에 담긴 날짜가 지나서 오늘부터로 바꿨으면 true */
  moved?: boolean;
  /** 넓은 화면에서 목록 옆에 펼치려고 고른 표의 번호. 목록에서 빠지면 첫 표를 펼쳐요(list.ts). */
  peek?: string;
}
/** 처음에는 몇 줄만 보여 주고, 더 보기를 누르면 이만큼씩 늘려요. */
export const FIRST = 5, PAGE = 30;
/** 한 번에 견줄 수 있는 표 */
export const MAX_COMPARE = 3;
/** 기간을 정하지 않았을 때 찾는 날수 */
export const SPAN = 30;
/** 아무것도 고르지 않았을 때의 조건 */
export const plainQuery = (today: string): Query => ({
  trip: 'round', from: 'SEL', to: '', start: today, end: addDays(today, SPAN), dateMode: 'within', adult: 1, child: 0, infant: 0, directOnly: false, sureOnly: false, bulkOnly: false, cheaperOnly: false,
});
export const newResults = (q: Query, maxPrice = 0, sort: Sort = 'price'): ResultsView =>
  ({ name: 'results', q, filter: { ...NO_FILTER, maxPrice }, sort, shown: FIRST, grouped: true });

/** 정렬과 필터까지 주소에 담아서, 새로고침하거나 주소를 보내도 같은 목록이 열려요. */
export function toUrl({ q, filter, sort, grouped, tab }: ResultsView) {
  const p = toParams(q);
  if (sort !== 'price') p.set('sort', sort);
  if (!grouped) p.set('list', 'all');
  if (tab) p.set('tab', tab);
  if (filter.maxPrice) p.set('max', String(filter.maxPrice));
  if (filter.day) p.set('day', filter.day);
  for (const k of LISTS) for (const v of filter[k]) p.append(k, v);
  return `?${p}`;
}

/** when=weekend는 다가오는 주말, when=30은 오늘부터 30일. 언제 열어도 살 수 있는 날짜가 나와서 글에 붙여 두는 링크에 써요. */
function dated(p: URLSearchParams, today: string) {
  const when = p.get('when'), days = Number(when);
  if (!when) return p;
  const { start, end } = when === 'weekend' ? weekendOf(today) : { start: today, end: days > 0 && days <= 180 ? addDays(today, days) : '' };
  const next = new URLSearchParams(p);
  next.set('start', start);
  next.set('end', end);
  return next;
}
export function fromUrl(params: URLSearchParams, today: string): ResultsView | undefined {
  const p = dated(params, today), asked = parseQuery(p);
  if (!asked) return;
  const max = Number(p.get('max')), day = p.get('day') ?? '', sort = p.get('sort') ?? '';
  const filter = { ...NO_FILTER, maxPrice: max > 0 && max < 1e8 ? max : 0, day: /^\d{4}-\d{2}-\d{2}$/.test(day) && day >= today ? day : '' };
  for (const k of LISTS) filter[k] = p.getAll(k);
  // 지난 날짜가 담긴 링크도 지금 살 수 있는 표로 열어요.
  const late = asked.start < today, moved = late && (asked.dateMode === 'exact' || asked.end <= today);
  const q: Query = moved ? { ...asked, dateMode: 'within', start: today, end: addDays(today, SPAN) } : late ? { ...asked, start: today } : asked;
  return { ...newResults(q), sort: Object.hasOwn(SORTS, sort) ? sort as Sort : 'price', grouped: p.get('list') !== 'all', filter, ...(p.get('tab') === 'normal' && { tab: 'normal' as const }), ...(p.get('tab') === 'bulk' && { tab: 'bulk' as const }), ...(moved && { moved }) };
}

/** 표 하나를 여는 주소. 표가 마감된 뒤에도 같은 노선과 인원, 예산의 지금 목록이 나오게 조건을 함께 담아요. */
export function dealUrl(h: Pick<Hit, 'id' | 'from' | 'to' | 'trip'>, q: Query, maxPrice = 0) {
  const list = toUrl(newResults({ ...q, trip: h.trip, from: q.from || h.from, to: `city:${cityOf(h.to)}` }, maxPrice));
  return `?${new URLSearchParams({ deal: h.id })}&${list.slice(1)}`;
}

/** 표를 견주는 화면 */
export interface CompareView {
  name: 'compare'; ids: string[]; q: Query;
  /** 항공과 숙소를 합친 모두의 총예산(원) */
  cap?: number;
  /** 표를 찾을 때의 1인 항공권 예산(원). 마감된 표 대신 볼 것을 찾을 때 써요. */
  max?: number;
  /** 부치는 짐이 꼭 필요한지 */
  bag?: true;
  /** 동행에게 골라 달라고 보낸 링크로 열었는지 */
  ask?: true;
  /** 동행이 고른 표 */
  pick?: string;
}
/** 견준 표를 함께 여는 주소 */
export function compareUrl({ ids, q, cap, max, bag, ask, pick }: Omit<CompareView, 'name'>) {
  const p = new URLSearchParams(ids.map((id) => ['compare', id]));
  for (const [k, v] of Object.entries({ total: cap, max, bag: bag && 'in', ask: ask && '1', pick })) if (v) p.set(k, String(v));
  return `?${p}&${toParams(q)}`;
}
export function compareFrom(p: URLSearchParams, today: string): CompareView | undefined {
  const ids = p.getAll('compare').slice(0, MAX_COMPARE), cap = Number(p.get('total')), pick = p.get('pick') ?? '', list = fromUrl(p, today), max = list?.filter.maxPrice;
  return ids.length ? {
    name: 'compare', ids, q: list?.q ?? plainQuery(today),
    ...(cap > 0 && cap < 1e9 && { cap }), ...(max && { max }), ...(p.get('bag') === 'in' && { bag: true as const }), ...(p.get('ask') === '1' && { ask: true as const }), ...(ids.includes(pick) && { pick }),
  } : undefined;
}
type Need = Pick<Query, 'leave' | 'by'>;
/** 두 사람 모두 갈 수 있는 조건 */
export const stricter = (a: Need, b: Need): Need => ({ leave: [a.leave, b.leave].filter((n) => n !== undefined).sort()[0], by: [a.by, b.by].filter(Boolean).sort()[0] });

/** 토스의 주요 기능이 여는 주소(?open=). 지난번에 고른 출발지와 인원, 예산(만원)으로 찾아요. 예산별 항공권은 첫 화면이 그 화면이라 따로 열지 않아요. */
export const openedAs = (what: string | null, q: Query, budget = 0): ResultsView | 'picks' | undefined =>
  (what === 'saved' ? 'picks' : what === 'leave' ? newResults({ ...q, leave: 1 }, budget * 10000) : undefined);
