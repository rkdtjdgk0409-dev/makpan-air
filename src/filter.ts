import type { Hit, Query } from '../shared/types.ts';
import { addDays, short, weekday } from '../shared/dates.ts';
import { leaveDays } from '../shared/leave.ts';
import { byLow, bySaving } from '../shared/search.ts';
import { SOURCES } from '../shared/sources.ts';
import { byLabel, leaveLabel } from './format.ts';
import type { Sort } from './view.ts';

/** 여러 개를 고르는 조건. 주소에도 이 이름으로 담겨요. */
export const LISTS = ['dow', 'stay', 'time', 'airline', 'source', 'bag'] as const;
export type List = (typeof LISTS)[number];
/** day는 날짜별 최저가에서 고른 가는 날이에요. */
export type Filter = Record<List, string[]> & { day: string; maxPrice: number };
export const NO_FILTER: Filter = { dow: [], stay: [], time: [], airline: [], source: [], bag: [], day: '', maxPrice: 0 };
export const countFilter = (f: Filter) => LISTS.reduce((n, k) => n + f[k].length, 0) + (f.day ? 1 : 0) + (f.maxPrice ? 1 : 0);
/** 떠나는 날을 1일째로 센 일정 길이 */
export const STAYS: [string, string, number, number][] = [['3', '3일 이하', 1, 3], ['4', '4~5일', 4, 5], ['6', '6~8일', 6, 8], ['9', '9일 이상', 9, 999]];
export const TIMES: [string, string, number, number][] = [
  ['dawn', '새벽 0~6시', 0, 6], ['am', '오전 6~12시', 6, 12], ['pm', '오후 12~18시', 12, 18], ['night', '밤 18~24시', 18, 24],
];

/** 가는 편과 오는 편의 항공사가 다른 표는 둘 다로 찾을 수 있어요. */
export const airlines = (h: Hit) => h.airline.split(', ');

/** 부치는 짐이 값에 들어 있는지. Kiwi.com만 알려 주고, 다른 곳의 표는 몰라요. */
export const bagIn = (h: Hit) => (h.source === 'kiwi' ? !h.notes?.some((n) => n.startsWith('부치는 짐은')) : undefined);

/** 고른 요일에 떠날 수 있는지. 날짜를 고르는 표는 파는 기간에 그 요일이 하루라도 있으면 돼요. */
function leavesOn(h: Hit, dow: string[]) {
  for (let i = 0, d = h.depart; i < 7 && d <= h.last; d = addDays(h.depart, ++i)) if (dow.includes(weekday(d))) return true;
  return false;
}

export function applyFilter(hits: Hit[], f: Filter): Hit[] {
  return hits.filter((h) => {
    if (f.day && (f.day < h.depart || f.day > h.last)) return false;
    if (f.dow.length && !leavesOn(h, f.dow)) return false;
    if (f.stay.length && !STAYS.some(([k, , a, b]) => f.stay.includes(k) && h.stayDays && h.stayDays >= a && h.stayDays <= b)) return false;
    if (f.airline.length && !airlines(h).some((a) => f.airline.includes(a))) return false;
    if (f.source.length && !f.source.includes(h.source)) return false;
    if (f.maxPrice && h.price > f.maxPrice) return false;
    if (f.bag.length && !bagIn(h)) return false;
    if (f.time.length) {
      if (!h.out?.dep) return false;
      const hr = +h.out.dep.slice(0, 2);
      return TIMES.some(([k, , a, b]) => f.time.includes(k) && hr >= a && hr < b);
    }
    return true;
  });
}

/** 표 목록의 순서. 견줄 값을 모르는 표는 뒤로 가요. */
export function sorted(hits: Hit[], sort: Sort): Hit[] {
  if (sort === 'leave') {
    const days = new Map(hits.map((h) => [h, leaveDays(h) ?? 99]));
    return [...hits].sort((a, b) => days.get(a)! - days.get(b)! || byLow(a, b));
  }
  return [...hits].sort({
    price: byLow, save: bySaving, soon: (a: Hit, b: Hit) => a.depart.localeCompare(b.depart) || byLow(a, b),
    new: (a: Hit, b: Hit) => (b.since ?? '').localeCompare(a.since ?? '') || byLow(a, b),
  }[sort]);
}

/** 고른 조건 하나와, 그것만 푸는 방법 */
export interface Condition { label: string; q?: Partial<Query>; f?: Partial<Filter> }
/** 목록 위에 이름표로 보여 줄 조건. 고른 것만 나와요. */
export function conditions(q: Query, f: Filter): Condition[] {
  const names = (k: List, of: (v: string) => string, tail = ''): Condition[] => (f[k].length ? [{ label: f[k].map(of).join(', ') + tail, f: { [k]: [] } }] : []);
  const of = (l: [string, string, number, number][]) => (v: string) => l.find(([k]) => k === v)?.[1] ?? v;
  return [
    ...(f.maxPrice ? [{ label: `${f.maxPrice / 10000}만원 이하`, f: { maxPrice: 0 } }] : []),
    ...(f.day ? [{ label: `${short(f.day)} 출발`, f: { day: '' } }] : []),
    ...names('dow', (v) => v, ' 출발'), ...names('stay', of(STAYS)), ...names('time', of(TIMES)), ...names('airline', (v) => v), ...names('source', (v) => SOURCES[v as Hit['source']]?.name ?? v),
    ...(q.directOnly ? [{ label: '직항만', q: { directOnly: false } }] : []),
    ...(q.leave !== undefined ? [{ label: leaveLabel(q.leave), q: { leave: undefined } }] : []),
    ...(q.by ? [{ label: byLabel(q.by), q: { by: undefined } }] : []),
    ...(f.bag.length ? [{ label: '부치는 짐 포함', f: { bag: [] } }] : []),
    ...(q.sureOnly ? [{ label: '미확정 제외', q: { sureOnly: false } }] : []),
    ...(q.cheaperOnly ? [{ label: '일반보다 싼 표', q: { cheaperOnly: false } }] : []),
    ...(q.bulkOnly ? [{ label: '땡처리만', q: { bulkOnly: false } }] : []),
  ];
}
