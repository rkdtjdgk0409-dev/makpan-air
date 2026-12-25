import type { Deal } from '../../shared/types.ts';
import { cityOf, DESTINATIONS, FAR, isKorea, place, POPULAR } from '../../shared/places.ts';

/** often은 많이 가는 도시, far는 오래 머무는 먼 곳이에요. */
export interface Route { from: string; to: string; often: boolean; far: boolean }
const OFTEN = new Set(Object.values(POPULAR).flat());
/** 김포에서 국제선이 다니는 도심 가까운 공항 */
const FROM_GIMPO = ['HND', 'KIX', 'TSA', 'SHA', 'PEK', 'PKX'];

/** 일반 항공권을 찾아볼 국제선. 인천에서는 목록에 있는 모든 곳을, 다른 공항에서는 지금까지 모은 표에 나온 곳만 물어요. */
export function abroad(known: Deal[]): Route[] {
  const pairs = new Set([...DESTINATIONS.map((d) => `ICN-${d.code}`), ...FROM_GIMPO.map((to) => `GMP-${to}`), ...known.map((d) => `${d.from}-${d.to}`)]);
  return [...pairs].map((p) => p.split('-')).filter(([, to]) => place(to) && !isKorea(to))
    .map(([from, to]) => ({ from, to, often: OFTEN.has(cityOf(to)), far: FAR.includes(place(to)!.region) }));
}
