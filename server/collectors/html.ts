import type { Leg } from '../../shared/types.ts';
import { diffDays } from '../../shared/dates.ts';

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', '#39': "'", middot: '·' };
export const text = (s: string) =>
  s.replace(/<[^>]*>/g, ' ').replace(/&(#?\w+);/g, (m, k) => ENT[k] ?? m).replace(/\s+/g, ' ').trim();
export const attr = (tag: string, name: string) => tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1];
/** '20270103' 또는 '27/01/03' → '2027-01-03' */
export function isoDate(s?: string) {
  const d = (s ?? '').replace(/\D/g, '');
  const f = d.length === 6 ? '20' + d : d;
  return /^20\d\d(0[1-9]|1[0-2])([0-2]\d|3[01])$/.test(f) ? `${f.slice(0, 4)}-${f.slice(4, 6)}-${f.slice(6)}` : undefined;
}
const clock = (s = '') => s.replace(':', '').match(/^([01]\d|2[0-3])([0-5]\d)$/)?.slice(1).join(':');
/** '20270123', '20:55' 또는 '2055'처럼 온 출발과 도착을 한 편으로 묶어요. */
export function leg(depDate?: string, depTime?: string, arrDate?: string, arrTime?: string): Leg {
  const a = isoDate(depDate), b = isoDate(arrDate);
  return { dep: clock(depTime), arr: clock(arrTime), arrDayOffset: (a && b && diffDays(a, b)) || undefined };
}
