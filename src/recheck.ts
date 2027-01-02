import type { Hit } from '../shared/types.ts';
import { matchParty, partyPath, withParty, type PartyFares, type PartyTrip } from '../shared/party.ts';
import type { Party } from '../shared/seller.ts';
import { SOURCES } from '../shared/sources.ts';
import { checked, won } from './format.ts';

/** 지금 인원으로 판매처에 다시 물은 결과. found의 hit은 그 인원의 값과 좌석, 링크로 바꾼 표이고, missing의 low는 같은 날짜의 가장 싼 일정이에요. bag은 부치는 짐이 그 값에 들어 있는지(Kiwi.com만), none은 물을 수 없는 판매처예요. */
export interface Recheck { state: 'none' | 'idle' | 'asking' | 'failed' | 'expired' | 'found' | 'missing'; hit?: Hit; bag?: boolean; low?: PartyTrip; at?: string }

/** fares는 창구의 답. 기다리는 중이면 undefined, 받지 못했으면 null이에요. */
export function recheck(h: Hit, q: Party, fares: PartyFares | null | undefined, asked: boolean): Recheck {
  if (!partyPath(h, q)) return { state: 'none' };
  if (!asked || !fares) return { state: !asked ? 'idle' : fares === null ? 'failed' : 'asking' };
  const { trip, low } = matchParty(h, fares), { at } = fares;
  return trip ? { state: 'found', hit: withParty(h, trip, at, q.adult + q.child), bag: trip.bag, at } : { state: 'missing', low, at };
}

/** 숫자를 소리 내어 읽을 때 받침이 있는 것. '3을 곱한', '2를 곱한' */
const eul = (n: number) => `${n}${[0, 1, 3, 6, 7, 8].includes(n % 10) ? '을' : '를'}`;

/** 값이 어떻게 나온 것인지, 다시 물었더니 어땠는지. 적을 것이 없으면 비어 있어요. cap은 1인 예산(원)이에요. */
export function recheckText(h: Hit, q: Party, r: Recheck, cap = 0, now = Date.now()): string {
  const people = q.adult + q.child, seller = SOURCES[h.source].name, who = people > 1 ? `${people}명 ` : '', as = people > 1 ? `${people}명으로 ` : '';
  const when = r.at && (now - Date.parse(r.at) < 3 * 60_000 ? '방금' : `${checked(r.at).replace(' 확인', '에')}`), total = h.price * people;
  const many = `${people}명 합계는 1인 최저가에 ${eul(people)} 곱한 값이에요.${q.infant ? ' 유아 운임은 빠져 있어요.' : ''} 실제 합계${h.seats === undefined ? '와 남은 자리는' : '는'} `;
  switch (r.state) {
    case 'none': return people > 1 ? `${many}${seller}에서 확인하세요.` : '';
    case 'idle': return people > 1 ? `${many}판매처에 물어봐야 알 수 있어요.` : `${checked(h.collectedAt).replace(' 확인', '에 확인한')} 값이에요.`;
    case 'asking': return `${seller}에 ${who}값을 다시 묻고 있어요`;
    case 'failed': return `${seller}에서 ${who}값을 받지 못했어요.`;
    case 'expired': return '이전 조회 가격이에요. 현재 인원으로 다시 확인해 주세요.';
    case 'missing': return `${when} ${as}다시 찾아보니 ${r.low ? `이 왕복편은 자동 확인하지 못했어요. 같은 날짜의 다른 표 중 ${r.low.airline} ${who}${won(r.low.price)}이 가장 싸요.` : '이 날짜의 가격을 자동 확인하지 못했어요.'}`;
  }
  const next = r.hit!.price * people, same = Math.round(next) === total;
  return [
    same ? `${when} ${seller}에서 ${as}다시 확인한 값이에요.` : `${when} ${as}다시 확인하니 ${people > 1 ? '합계가 ' : ''}${won(total)}에서 ${won(next)}으로 바뀌었어요.`,
    q.infant > 0 && '유아 운임까지 더한 값이에요.', r.hit!.seats !== undefined && `${r.hit!.seats}석 남았어요.`, cap > 0 && r.hit!.price > cap && `1인 예산 ${cap / 10000}만원을 넘어요.`,
  ].filter(Boolean).join(' ');
}
