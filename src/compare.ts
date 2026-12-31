import type { Hit, Leg, Query } from '../shared/types.ts';
import { short } from '../shared/dates.ts';
import { leaveDays } from '../shared/leave.ts';
import { homeward, saving } from '../shared/search.ts';
import { SOURCES } from '../shared/sources.ts';
import { checked, versus, won } from './format.ts';

export const MAX_COMPARE = 3;
/** 한 칸에 두 줄이면 \n으로 나눠요. best는 그 줄에서 가장 나은 표예요. */
export interface CompareRow { name: string; cells: string[]; best?: boolean[] }

const NEXT: Record<number, string> = { [-1]: '전날 ', 1: '다음 날 ', 2: '이틀 뒤 ' };

/** 견줄 항목. 표마다 같은 순서로 놓고, 판매처가 안 알려 준 것은 지어내지 않고 어디서 확인할지(ask) 적어요. */
export function compareRows(hits: Hit[], q: Pick<Query, 'adult' | 'child'>, today: string, ask = (h: Hit) => `${SOURCES[h.source].name}에서 확인`): CompareRow[] {
  const people = q.adult + q.child;
  const row = (name: string, cell: (h: Hit) => string | undefined): CompareRow => ({ name, cells: hits.map((h) => cell(h) || ask(h)) });
  /** 가장 작은 값에만 표시해요. 모두 같거나, 견줄 다른 표의 값을 모르면 표시하지 않아요. */
  const least = (r: CompareRow, value: (h: Hit) => number | undefined): CompareRow => {
    const all = hits.map(value), known = all.filter((n) => n !== undefined), min = Math.min(...known), differ = known.some((n) => n !== min);
    return { ...r, best: all.map((n) => n === min && differ) };
  };
  const leg = (h: Hit, day: string | undefined, l: Leg | undefined, go: string, plain: string) => {
    if (h.departFrom !== h.departTo) return `${short(h.depart < today ? today : h.depart)} ~ ${short(h.departTo)}\n가운데 골라요`;
    if (!day) return;
    return l?.dep ? [`${short(day)} ${l.dep} ${go}`, l.arr && `${NEXT[l.arrDayOffset ?? 0] ?? ''}${l.arr} 도착`].filter(Boolean).join('\n') : `${short(day)} ${plain}\n시각은 ${ask(h)}`;
  };
  return [
    least(row(`${people}명 총액`, (h) => won(h.price * people) + (h.priceIsFrom ? '~' : '')), (h) => h.price),
    row('가는 편', (h) => leg(h, h.depart, h.out, '출발', '출발')),
    row('오는 편', (h) => (h.trip === 'oneway' ? '편도예요' : leg(h, h.ret, h.back, '현지 출발', homeward(h.to)))),
    least(row('쓰는 연차', (h) => { const n = leaveDays(h); return n === undefined ? '비행 시각을 몰라요' : `${n}일`; }), leaveDays),
    row('출발 확정', (h) => (h.confirmed === undefined ? undefined : h.confirmed ? '확정' : '인원이 모여야 확정')),
    row('남은 좌석', (h) => (h.seats === undefined ? undefined : `${h.seats}석`)),
    row('부치는 짐', (h) => (h.notes?.some((n) => n.startsWith('부치는 짐은')) ? '값에 없어요' : undefined)),
    row('환불과 변경', (h) => SOURCES[h.source].refund),
    row('일반 항공권과', (h) => versus(saving(h)) || '견줄 값이 없어요'),
    row('가격 확인', (h) => checked(h.collectedAt)),
  ];
}
