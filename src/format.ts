import type { Hit, Leg, Query } from '../shared/types.ts';
import { short } from '../shared/dates.ts';
import { cityOf } from '../shared/places.ts';
import { homeward, saving } from '../shared/search.ts';
import { SOURCES } from '../shared/sources.ts';

export const won = (n: number) => n.toLocaleString('ko-KR') + '원';
/** 좁은 가격표에 쓰는 만원 단위. 실제보다 싸 보이지 않게 천원 자리에서 올려요. */
export const man = (n: number) => (Math.ceil(n / 1000) / 10).toLocaleString('ko-KR') + '만원';

/** 같은 날짜의 일반 항공권과 견준 말. 실제보다 싸 보이지 않게 싼 쪽은 내리고 비싼 쪽은 올려요. */
export function versus(save: number | undefined) {
  if (save === undefined) return '';
  const n = save > 0 ? Math.floor(save * 100) : Math.ceil(-save * 100);
  return n ? `일반보다 ${n}% ${save > 0 ? '싸요' : '비싸요'}` : '일반과 비슷해요';
}

/** 언제 떠나고 돌아오는지 한 줄씩. 날짜를 고르는 표는 파는 기간을 그대로 보여 줘요. */
export function whenLines(h: Hit, exact = false) {
  if (!exact && h.departFrom !== h.departTo) return [`${short(h.depart)} ~ ${short(h.departTo)} 출발`, h.stayDays && `${h.stayDays}일 일정`].filter(Boolean);
  const at = (day: string, leg?: Leg) => [short(day), leg?.dep].filter(Boolean).join(' ');
  return [`${at(h.depart, h.out)} 출발`, h.ret && `${at(h.ret, h.back)} ${homeward(h.to)}`].filter(Boolean);
}

/** 표 하나를 친구에게 보낼 때의 글 */
export function shareText(h: Hit) {
  const save = saving(h) ?? 0;
  return [`${cityOf(h.from)}에서 ${cityOf(h.to)}, ${h.trip === 'round' ? '왕복' : '편도'} ${won(h.price)}${h.priceIsFrom ? '부터' : ''}`, `${whenLines(h).join(', ')} (${h.airline})`,
    save >= 0.01 && `같은 날짜 ${versus(save).replace('일반', '일반 항공권')}`, `파는 곳: ${SOURCES[h.source].name}`].filter(Boolean).join('\n');
}

export function passengerLabel(q: Pick<Query, 'adult' | 'child' | 'infant'>) {
  if (!q.child && !q.infant) return `성인 ${q.adult}명`;
  return [`성인 ${q.adult}`, q.child && `소아 ${q.child}`, q.infant && `유아 ${q.infant}`].filter(Boolean).join(', ');
}
export function dateLabel(q: Query) {
  if (q.dateMode === 'exact' && q.trip === 'oneway') return short(q.start);
  return `${short(q.start)} ~ ${short(q.end)}`;
}
/** 수집 시각을 "12월 23일 22:46"처럼 한국 시간으로 */
export const seenAt = (iso: string) => new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
}).format(new Date(iso));
/** 하루가 지난 가격이면 그렇게 알려요. 서버는 하루가 지난 표를 안 보내서, 표를 담아 만든 파일을 나중에 열 때만 나와요. */
export const outdated = (iso?: string, now = Date.now()) => (iso && now - Date.parse(iso) > 24 * 3600_000 ? `${seenAt(iso)} 가격이라 지금은 다를 수 있어요` : '');
