import type { Hit, Leg, Query } from '../shared/types.ts';
import { addDays, short } from '../shared/dates.ts';
import { cityOf, fromLabel } from '../shared/places.ts';
import { homeward, saving } from '../shared/search.ts';
import { SOURCES } from '../shared/sources.ts';
import { dawnIn, dawnOut, type Nights, type Split } from '../shared/stays.ts';

export const won = (n: number) => n.toLocaleString('ko-KR') + '원';
/** 좁은 가격표에 쓰는 만원 단위. 실제보다 싸 보이지 않게 천원 자리에서 올려요. */
export const man = (n: number) => (Math.ceil(n / 1000) / 10).toLocaleString('ko-KR') + '만원';

/** 같은 날짜의 일반 항공권과 견준 말. 실제보다 싸 보이지 않게 싼 쪽은 내리고 비싼 쪽은 올려요. */
export function versus(save: number | undefined) {
  if (save === undefined) return '';
  const n = save > 0 ? Math.floor(save * 100) : Math.ceil(-save * 100);
  return n ? `일반보다 ${n}% ${save > 0 ? '싸요' : '비싸요'}` : '일반과 비슷해요';
}

/** 새벽에 내리거나 떠나는 표면 현지 날짜로 알려 줘요. 숙소를 며칠로 잡을지가 달라져요. */
export const dawnNote = (h: Hit) => [
  dawnIn(h) && `${short(addDays(h.depart, h.out?.arrDayOffset ?? 0))} 새벽 도착`,
  h.ret && dawnOut(h) && `${short(h.ret)} 새벽 현지 출발`,
].filter(Boolean).join(' · ');

/** 숙소를 그 날짜로 잡은 까닭. 낮에 오가는 표에는 적을 것이 없어요. */
export const stayWhy = (n: Nights) => (n.unsure ? [`도착 시각을 몰라서 ${short(n.in)}에 내리는 것으로 봤어요. 판매처에서 시각을 확인한 다음 잡으세요.`] : [
  n.early && n.leave ? '새벽에 도착하고 새벽에 떠나서, 도착 전날 밤부터 떠나기 전날까지 잡았어요.' : n.early ? '새벽에 도착해서 전날 밤부터 잡았어요.' : n.leave && '새벽에 떠나서 그 전날까지 잡았어요.',
  n.early && '예약할 때 새벽에 도착한다고 적어 주세요.',
]).filter(Boolean).join(' ');

/** 항공권과 방값을 합쳐 한 사람이 내는 값. 방값은 모두가 똑같이 나눠요. */
export const perPerson = (flight: number, stay: number, people: number) => Math.round((flight + stay / people) / 100) * 100;
/** 숙소 카드에 나란히 적는 값. stay는 묵는 동안 모두의 방값, flight는 한 사람의 항공권이에요. 여럿이면 모두가 낼 값 아래에 한 사람 몫도 적어요. */
export function staySums(nights: number, stay: number, flight: number, people: number): { name: string; sum: string; each?: string }[] {
  const each = won(perPerson(flight, stay, people));
  return [
    { name: '1박', sum: won(Math.round(stay / nights)) }, ...(nights > 1 ? [{ name: `${nights}박`, sum: won(stay) }] : []),
    people > 1 ? { name: `항공권 합쳐 ${people}명`, sum: won(flight * people + stay), each: `1인 ${each}` } : { name: '항공권 합쳐 1인', sum: each },
  ];
}
/** 방을 어떻게 나누는지, '3인실 1개 + 2인실 1개' */
export const splitLabel = (split: Split) => (split.length === 1 && split[0][1] === 1 ? `객실 1개에 ${split[0][0]}명` : split.map(([size, count]) => `${size}인실 ${count}개`).join(' + '));
/** 숙소 값이 몇 명의 어떤 방 값인지 */
export const roomNote = (people: number) => (people > 2 ? `${people}명이 객실 1개에 묵거나 방을 나누는 것 가운데 더 싼 값이에요.` : `${people > 1 ? '둘이 함께' : '혼자'} 쓰는 객실 1개 값이에요.`);
/** 이 표로는 그 인원이 함께 못 가는 까닭. 갈 수 있으면 비어 있어요. */
export const cantSeat = (h: Pick<Hit, 'seats' | 'minPeople'>, people: number) =>
  h.seats !== undefined && h.seats < people ? `이 표는 ${h.seats}석만 남아서 ${people}명이 함께 탈 수 없어요.` : h.minPeople && people < h.minPeople ? `이 표는 ${h.minPeople}명부터 살 수 있어요.` : '';

/** 판매처 화면이 어디까지 맞춰져 열리는지, 거기서 무엇을 골라야 하는지 */
export function guide(h: Hit) {
  const open = h.departFrom !== h.departTo, day = open ? `${short(h.depart)} ~ ${short(h.departTo)} 가운데 떠날 날` : `${short(h.depart)} 출발편`;
  return {
    list: open ? `열린 목록에서 ${day}을 고르세요` : `열린 목록에서 ${short(h.depart)} 출발 ${h.airline} 표를 고르세요`,
    dates: `여러 날짜가 함께 나와요. ${day}을 고르세요`,
    city: `${cityOf(h.to)} 표가 모두 나와요. ${cityOf(h.from)} 출발, ${short(h.depart)}, ${h.airline} 표를 찾으세요`,
    trip: `${short(h.depart)}${h.ret ? ` ~ ${short(h.ret)}` : ''}로 맞춰서 열려요. ${h.airline} 표를 고르세요`,
    ticket: '이 표를 예약하는 화면이 바로 열려요',
  }[SOURCES[h.source].opens];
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
/** 요일 없이 짧은 날짜, '1.6' */
export const md = (iso: string) => `${+iso.slice(5, 7)}.${+iso.slice(8)}`;
/** 지금 조건을 한 줄로. '서울 출발 · 1.1 ~ 1.31 · 성인 1명'. 노선이 제목에 있으면 출발지는 빼요(route). */
export const condLine = (q: Query, route = false) => [
  !route && (q.from ? `${fromLabel(q.from)} 출발` : '전국 출발'), q.dateMode === 'exact' && q.trip === 'oneway' ? short(q.start) : `${md(q.start)} ~ ${md(q.end)}`, passengerLabel(q),
  q.trip === 'oneway' ? '편도' : route && '왕복', q.directOnly && '직항만', q.leave !== undefined && (q.leave ? `연차 ${q.leave}일까지` : '연차 없이'), q.sureOnly && '미확정 제외', q.cheaperOnly && '일반보다 싼 표',
].filter(Boolean).join(' · ');
/** '둘이 갈 수 있어요'의 앞말. 혼자면 '떠날 수 있어요'가 되게 비워요. */
export const together = (q: Pick<Query, 'adult' | 'child'>) => { const n = q.adult + q.child; return n === 1 ? '' : n === 2 ? '둘이' : `${n}명이`; };
/** 수집 시각을 "12월 23일 22:46"처럼 한국 시간으로 */
export const seenAt = (iso: string) => new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
}).format(new Date(iso));
/** 목록 줄에 쓰는 짧은 확인 시각, '12.31 21:10 확인' */
export const checked = (iso: string) => { const t = new Date(Date.parse(iso) + 9 * 3600_000).toISOString(); return `${+t.slice(5, 7)}.${+t.slice(8, 10)} ${t.slice(11, 16)} 확인`; };
/** 하루가 지난 가격이면 그렇게 알려요. 서버는 하루가 지난 표를 안 보내서, 표를 담아 만든 파일을 나중에 열 때만 나와요. */
export const outdated = (iso?: string, now = Date.now()) => (iso && now - Date.parse(iso) > 24 * 3600_000 ? `${seenAt(iso)} 가격이라 지금은 다를 수 있어요` : '');
