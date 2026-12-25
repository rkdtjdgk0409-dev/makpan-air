import type { Query } from './types.ts';

/** 검색 조건을 주소에 담는 형식. 서버 API와 화면 주소가 같이 써요. */
export const toParams = (q: Query) => new URLSearchParams(Object.entries(q).map(([k, v]) => [k, String(v)]));

export function parseQuery(p: URLSearchParams): Query | undefined {
  const date = /^\d{4}-\d{2}-\d{2}$/, code = /^([A-Z]{3})?$/;
  const int = (k: string, lo: number, hi: number) => { const n = Number(p.get(k) ?? lo); return Number.isInteger(n) && n >= lo && n <= hi ? n : NaN; };
  const q = {
    trip: p.get('trip') === 'oneway' ? 'oneway' : 'round', from: p.get('from') ?? '', to: p.get('to') ?? '',
    start: p.get('start') ?? '', end: p.get('end') ?? '', dateMode: p.get('dateMode') === 'exact' ? 'exact' : 'within',
    adult: int('adult', 1, 9), child: int('child', 0, 8), infant: int('infant', 0, 9), directOnly: p.get('directOnly') === 'true', sureOnly: p.get('sureOnly') === 'true', bulkOnly: p.get('bulkOnly') === 'true', cheaperOnly: p.get('cheaperOnly') === 'true',
  } satisfies Query;
  const real = (d: string) => date.test(d) && !Number.isNaN(Date.parse(d));
  const ok = real(q.start) && real(q.end) && q.start <= q.end && code.test(q.from) && (code.test(q.to) || /^(region|city):.{1,20}$/.test(q.to))
    && ![q.adult, q.child, q.infant].some(Number.isNaN);
  return ok ? q : undefined;
}
