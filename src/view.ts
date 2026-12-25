import type { Query } from '../shared/types.ts';
import { parseQuery, toParams } from '../shared/query.ts';
import { LISTS, NO_FILTER, type Filter } from './filter.ts';

export const SORTS = { price: '가격 낮은순', save: '일반보다 많이 싼순', soon: '출발 빠른순' };
export type Sort = keyof typeof SORTS;
/** 검색 결과 화면 하나의 상태. 방문 기록마다 따로 두어서 뒤로 가도 정렬과 필터가 남아 있어요. */
export interface ResultsView { name: 'results'; q: Query; filter: Filter; sort: Sort; shown: number; grouped: boolean }
export const PAGE = 30;
export const newResults = (q: Query, maxPrice = 0, sort: Sort = 'price'): ResultsView =>
  ({ name: 'results', q, filter: { ...NO_FILTER, maxPrice }, sort, shown: PAGE, grouped: true });

/** 정렬과 필터까지 주소에 담아서, 새로고침하거나 주소를 보내도 같은 목록이 열려요. */
export function toUrl({ q, filter, sort, grouped }: ResultsView) {
  const p = toParams(q);
  if (sort !== 'price') p.set('sort', sort);
  if (!grouped) p.set('list', 'all');
  if (filter.maxPrice) p.set('max', String(filter.maxPrice));
  if (filter.day) p.set('day', filter.day);
  for (const k of LISTS) for (const v of filter[k]) p.append(k, v);
  return `?${p}`;
}
export function fromUrl(p: URLSearchParams): ResultsView | undefined {
  const q = parseQuery(p);
  if (!q) return;
  const max = Number(p.get('max')), day = p.get('day') ?? '', sort = p.get('sort') ?? '';
  const filter = { ...NO_FILTER, maxPrice: max > 0 && max < 1e8 ? max : 0, day: /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : '' };
  for (const k of LISTS) filter[k] = p.getAll(k);
  return { ...newResults(q), sort: Object.hasOwn(SORTS, sort) ? sort as Sort : 'price', grouped: p.get('list') !== 'all', filter };
}
