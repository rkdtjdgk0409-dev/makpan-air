import type { Hit, Leg } from './types.ts';
import type { Party } from './seller.ts';

// 모아 둔 값은 어른 한 명으로 찾은 것이라, 여럿이 탈 때의 합계와 좌석은 판매처에 그 인원으로 다시 물어야 알 수 있어요.
// 검색 도구를 공개한 마이리얼트립과 Kiwi.com만 물을 수 있고, 묻는 곳은 숙소 창구(relay/worker.ts)예요.

/** 그 인원으로 다시 찾은 일정 하나. price는 모두의 합계(원)이고, bag은 부치는 짐이 값에 들어 있는지예요(Kiwi.com만 알려 줘요). */
export interface PartyTrip { key: string; price: number; airline: string; out: Leg; back: Leg; direct: boolean; seats?: number; bag?: boolean; url: string }
/** 그 노선과 날짜의 일정, 싼 순서. at은 물어본 시각이에요. */
export interface PartyFares { at: string; trips: PartyTrip[] }

/** 편명은 '에어서울 RS379'의 끝 낱말이고, 갈아타면 'KL856·KL1401'이에요. */
const normalize = (key: string) => key.replace(/(^|[·/])([A-Z0-9]{2})0+(?=\d)/g, '$1$2');
const number = (l?: Leg) => l?.flight?.trim().split(/\s+/).at(-1);
/** 가는 편과 오는 편의 편명, 'RS379/RS302'. 이것이 같으면 같은 표예요. */
export const flightKey = (h: { out?: Leg; back?: Leg }) => (number(h.out) && number(h.back) ? `${number(h.out)}/${number(h.back)}` : undefined);
/** 어른 둘이면 '2', 아이 하나와 유아 하나가 더 있으면 '2-1-1' */
export const partyCode = ({ adult, child, infant }: Party) => [adult, child, infant].slice(0, infant ? 3 : child ? 2 : 1).join('-');

/** 이 표를 지금 인원으로 다시 물을 주소. 물을 수 없는 표면 없어요. */
export const partyPath = (h: Hit, q: Party) => ((h.source === 'myrealtrip' || h.source === 'kiwi') && h.trip === 'round' && h.ret && h.departFrom === h.departTo && flightKey(h)
  ? `/fly/${h.source}/${h.from}/${h.to}/${h.depart}/${h.ret}/${partyCode(q)}` : undefined);

/** 다시 물은 답에서 이 표를 찾아요. 없으면 그 날짜의 가장 싼 일정(low)을 알려 줘요. 판매처가 싼 것부터 스무 개쯤만 주니까, 없다고 해서 마감된 것은 아니에요. */
export function matchParty(h: Hit, { trips }: PartyFares): { trip: PartyTrip; low?: undefined } | { trip?: undefined; low?: PartyTrip } {
  const key = flightKey(h), trip = key ? trips.find((t) => normalize(t.key) === normalize(key)) : undefined;
  return trip ? { trip } : { low: trips[0] };
}
/** 다시 물은 값으로 바꾼 표. price는 합계를 좌석에 앉는 사람 수로 나눈 1인 평균이에요. */
export const withParty = (h: Hit, { price, seats, url, bag }: PartyTrip, at: string, people: number): Hit => {
  const notes = bag === undefined ? h.notes : [
    ...(h.notes ?? []).filter((n) => !n.startsWith('부치는 짐은')),
    ...(bag ? [] : ['부치는 짐은 값에 들어 있지 않아요']),
  ];
  return { ...h, price: price / people, seats, url, collectedAt: at, priceIsFrom: undefined, notes };
};
