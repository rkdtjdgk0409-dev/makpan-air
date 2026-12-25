import type { Hit } from '../shared/types.ts';
import { addDays, weekday } from '../shared/dates.ts';

/** 여러 개를 고르는 조건. 주소에도 이 이름으로 담겨요. */
export const LISTS = ['dow', 'stay', 'time', 'airline', 'source'] as const;
export type List = (typeof LISTS)[number];
/** day는 날짜별 최저가에서 고른 가는 날이에요. */
export type Filter = Record<List, string[]> & { day: string; maxPrice: number };
export const NO_FILTER: Filter = { dow: [], stay: [], time: [], airline: [], source: [], day: '', maxPrice: 0 };
export const countFilter = (f: Filter) => LISTS.reduce((n, k) => n + f[k].length, 0) + (f.day ? 1 : 0) + (f.maxPrice ? 1 : 0);
/** 떠나는 날을 1일째로 센 일정 길이 */
export const STAYS: [string, string, number, number][] = [['3', '3일 이하', 1, 3], ['4', '4~5일', 4, 5], ['6', '6~8일', 6, 8], ['9', '9일 이상', 9, 999]];
export const TIMES: [string, string, number, number][] = [
  ['dawn', '새벽 0~6시', 0, 6], ['am', '오전 6~12시', 6, 12], ['pm', '오후 12~18시', 12, 18], ['night', '밤 18~24시', 18, 24],
];

/** 가는 편과 오는 편의 항공사가 다른 표는 둘 다로 찾을 수 있어요. */
export const airlines = (h: Hit) => h.airline.split(', ');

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
    if (f.time.length) {
      if (!h.out?.dep) return false;
      const hr = +h.out.dep.slice(0, 2);
      return TIMES.some(([k, , a, b]) => f.time.includes(k) && hr >= a && hr < b);
    }
    return true;
  });
}
