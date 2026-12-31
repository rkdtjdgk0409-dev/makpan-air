import type { Hit, Query } from './types.ts';
import { addDays, diffDays } from './dates.ts';

/** 숙소 가격을 모으는 도시와 공항 위치. 한 줄을 더하면 그 도시도 모아요. 물어볼 수 있는 횟수가 적어서(server/stays.ts) 도시마다 하루에 40분쯤 더 걸려요. */
export const STAY_CITIES: Record<string, { airport: [lat: number, lng: number] }> = { 다낭: { airport: [16.0439, 108.199] } };

export interface Hotel {
  name: string; grade: string; area: string; rating: number; reviews: number;
  /** 공항에서 잰 직선거리 */
  km?: number;
  /** 정규 입실 시각 'HH:mm' */
  checkIn?: string;
}
/** 숙소 번호, 세금을 더한 객실 합계(원), 무료로 취소되는 방이 있으면 1 */
export type Offer = [gid: number, total: number, free: 0 | 1];
export interface StayCity { hotels: Record<string, Hotel>; dates: Record<string, { at: string; offers: Offer[] }> }
export type Stays = Record<string, StayCity>;
export const spanOf = (from: string, to: string) => `${from}~${to}`;

/** save 첫날 밤은 안 잡아요, rest 내리자마자 쉬어요, early 새벽에 떠나기 전날 나와요, last 떠나는 밤까지 써요, plain 고를 것이 없어요, unknown 비행 시각을 몰라요 */
export interface Nights { kind: 'save' | 'rest' | 'early' | 'last' | 'plain' | 'unknown'; in: string; out: string; nights: number }
type Trip = Pick<Hit, 'trip' | 'depart' | 'ret' | 'out' | 'back'>;
/** 현지 시각으로 자정부터 이때까지면, 전날 밤 방이 있어야 쉴 수 있는 새벽이에요. */
const DAWN = '06:00';
export const dawnIn = (h: Trip) => !!h.out?.arr && h.out.arr < DAWN;
export const dawnOut = (h: Trip) => !!h.back?.dep && h.back.dep < DAWN;

/** 비행기가 내리고 뜨는 현지 시각에 맞춰 방을 잡을 날. 적게 자는 것부터예요. */
export function nightsOf(h: Trip): Nights[] {
  if (h.trip === 'oneway' || !h.ret) return [];
  const land = addDays(h.depart, h.out?.arr ? h.out.arrDayOffset ?? 0 : 0), eve = addDays(land, -1), ret = h.ret, before = addDays(ret, -1);
  const [a, b] = [dawnIn(h), dawnOut(h)];
  const all: [Nights['kind'], string, string][] = !h.out?.arr ? [['unknown', land, ret]]
    : a && b ? [['save', land, before], ['rest', eve, before], ['last', eve, ret]]
    : a ? [['save', land, ret], ['rest', eve, ret]]
    : b ? [['early', land, before], ['last', land, ret]]
    : [['plain', land, ret]];
  return all.map(([kind, from, to]) => ({ kind, in: from, out: to, nights: diffDays(from, to) })).filter((n) => n.nights > 0);
}
/** 처음 골라 둘 것. 새벽에 내리는데 방이 없으면 낮까지 기다려야 해서, 내리자마자 쉬는 쪽을 먼저 골라 둬요. */
export const firstNights = (l: Nights[]) => l.find((n) => n.kind === 'rest') ?? l[0];

/** 두 명에 방 하나 */
export const roomsFor = (q: Pick<Query, 'adult' | 'child'>) => Math.ceil((q.adult + q.child) / 2);

export interface Pick3 { why: 'low' | 'near' | 'best'; gid: number; hotel: Hotel; total: number; free: boolean }
/** 싼 곳, 공항에서 가까운 곳, 평이 좋은 곳을 하나씩. 출발이 정해지지 않은 표에는 무료취소 되는 방만 골라요(free). */
export function pickStays(city: StayCity | undefined, from: string, to: string, free = false) {
  const found = city?.dates[spanOf(from, to)];
  if (!found) return;
  const left = found.offers.filter((o) => !free || o[2]).map(([gid, total, f]) => ({ gid, total, free: !!f, hotel: city.hotels[gid] })).filter((o) => o.hotel);
  const take = (why: Pick3['why'], order: (a: typeof left[0], b: typeof left[0]) => number, ok = (_: typeof left[0]) => true): Pick3[] => {
    const [one] = left.filter(ok).sort(order);
    if (!one) return [];
    left.splice(left.indexOf(one), 1);
    return [{ why, ...one }];
  };
  return { at: found.at, picks: [
    ...take('low', (a, b) => a.total - b.total),
    ...take('near', (a, b) => a.hotel.km! - b.hotel.km! || a.total - b.total, (o) => o.hotel.km !== undefined),
    ...take('best', (a, b) => b.hotel.rating - a.hotel.rating || b.hotel.reviews - a.hotel.reviews),
  ] };
}

/** 날짜와 인원을 채운 마이리얼트립 숙소 화면. 검색 도구가 돌려주는 주소와 같은 형식이에요. */
export const stayLink = (gid: number, from: string, to: string, q: Pick<Query, 'adult' | 'child'>) =>
  `https://accommodation.myrealtrip.com/union/products/${gid}?${new URLSearchParams({ checkIn: from, checkOut: to, adultCount: String(q.adult), childCount: String(q.child) })}`;
