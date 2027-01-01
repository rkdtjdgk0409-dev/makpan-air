import type { Hit, Query } from './types.ts';
import { AIRPORT_AT } from './airports.ts';
import { addDays, diffDays } from './dates.ts';
import { CITIES, cityOf, place } from './places.ts';

/** 지도 위의 한 점 */
export type Spot = [lat: number, lng: number];
/** 지도에 이름을 적는 곳. query는 구글 지도에서 찾을 이름이고, far는 숙소에서 멀어 처음 보이는 곳에는 담지 않는 곳이에요. */
export interface Place { name: string; at: Spot; query: string; far?: true }
/** 공항과 함께 숙소 지도에 표시할 명소. 넣은 순서대로 자리를 잡아서 많이 가는 곳을 앞에 둬요. 없는 도시에서는 구글 지도가 아는 명소를 보여 줘요. */
export const SIGHTS: Record<string, Place[]> = {
  다낭: [
    { name: '한시장', at: [16.0682, 108.2242], query: 'Han Market, Da Nang' },
    { name: '용다리', at: [16.0611, 108.2275], query: 'Dragon Bridge, Da Nang' },
    { name: '미케 비치', at: [16.0615, 108.2465], query: 'My Khe Beach, Da Nang' },
    { name: '오행산', at: [16.004, 108.2628], query: 'Marble Mountains, Da Nang', far: true },
    { name: '린응사', at: [16.1, 108.2778], query: 'Linh Ung Pagoda, Son Tra, Da Nang', far: true },
  ],
};
/** 지도에 표시할 공항. 지도에서는 '국제'를 빼서 짧게 적고, 구글 지도에서는 작은 공항도 찾게 공항 코드를 붙여요. */
export const airportOf = (code: string): Place => ({ name: place(code)!.name.replace('국제공항', '공항'), at: AIRPORT_AT[code], query: `${place(code)!.name} ${code}` });

/** 두 곳 사이의 직선거리(km) */
export function distance([a, b]: Spot, [c, d]: Spot) {
  const r = Math.PI / 180, h = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2;
  return Math.round(12742 * Math.asin(Math.sqrt(h)) * 10) / 10;
}

/** 지도에 찍을 숙소의 자리와, 구글 지도에서 찾을 주소, 정규 입실 시각 'HH:mm' */
export interface Where { at: Spot; address: string; checkIn?: string }
/** 숙소 하나. total은 세금을 더한 객실 합계(원), free는 무료로 취소되는 방이 있는지예요. where는 자리를 미리 알아 둔 숙소에만 있어요(relay/spots.json). */
export interface Room { gid: number; name: string; grade: string; area: string; rating: number; reviews: number; total: number; free: boolean; where?: Where }
/** 한 도시에서 그 날짜에 묵을 수 있는 숙소. at은 값을 물어본 시각이에요. */
export interface Found { at: string; rooms: Room[] }
/** 숙소 창구(relay/worker.ts)에 물을 주소. 공항이 둘인 도시는 첫 공항으로 모아요. */
export const stayPath = (to: string, from: string, until: string) => `/${CITIES.find((c) => c.city === cityOf(to))?.codes[0] ?? to}/${from}/${until}`;

/** 방을 잡을 날. early는 새벽에 내려서 전날 밤부터, leave는 새벽에 떠나서 전날까지 잡은 것이고, unsure는 내리는 시각을 몰라요. */
export interface Nights { in: string; out: string; nights: number; early: boolean; leave: boolean; unsure: boolean }
type Trip = Pick<Hit, 'trip' | 'depart' | 'ret' | 'out' | 'back'>;
const DAWN = '06:00';
export const dawnIn = (h: Trip) => !!h.out?.arr && h.out.arr < DAWN;
export const dawnOut = (h: Trip) => !!h.back?.dep && h.back.dep < DAWN;
/** 이보다 일찍 내리면 전날 밤 방이 있어야 눈을 붙이고, 이보다 일찍 떠나면 자정 무렵에 공항으로 가서 그날 밤 방은 거의 못 써요. 현지 시각이에요. */
const SLEEP_BEFORE = '05:00', LEAVE_BEFORE = '04:00';

/** 비행기가 내리고 뜨는 현지 시각에 맞춰 방을 잡을 날. 묵을 밤이 없거나, 떠날 날을 손님이 고르는 표면 없어요. */
export function nightsOf(h: Trip & Pick<Hit, 'departFrom' | 'departTo'>): Nights | undefined {
  if (h.trip === 'oneway' || !h.ret || h.departFrom !== h.departTo) return;
  const arr = h.out?.arr, early = !!arr && arr < SLEEP_BEFORE, leave = !!h.back?.dep && h.back.dep < LEAVE_BEFORE;
  const from = addDays(h.depart, (arr ? h.out!.arrDayOffset ?? 0 : 0) - +early), to = addDays(h.ret, -leave), nights = diffDays(from, to);
  return nights > 0 ? { in: from, out: to, nights, early, leave, unsure: !arr } : undefined;
}

/** 두 명에 방 하나 */
export const roomsFor = (q: Pick<Query, 'adult' | 'child'>) => Math.ceil((q.adult + q.child) / 2);

export interface Choice extends Room { why: 'low' | 'most' | 'best' }
/** 평이 좋은 방 가운데 싼 열 곳에서 가장 싼 곳, 후기가 많은 곳, 평이 좋은 곳을 하나씩. 출발이 정해지지 않은 표에는 무료취소 되는 방만 골라요(free). */
export function pickStays(rooms: Room[], free = false): Choice[] {
  const all = rooms.filter((r) => !free || r.free), good = all.filter((r) => r.rating >= 4.3 && r.reviews >= 30);
  // 작은 도시에는 평점 4.3, 후기 30개를 넘는 곳이 거의 없어서, 창구가 보내 준 것(평점 4, 후기 10개)을 모두 봐요.
  const left = (good.length < 3 ? all : good).sort((a, b) => a.total - b.total).slice(0, 10);
  const take = (why: Choice['why'], order: (a: Room, b: Room) => number) => left.sort(order).splice(0, 1).map((r) => ({ why, ...r }));
  return [...take('low', (a, b) => a.total - b.total), ...take('most', (a, b) => b.reviews - a.reviews), ...take('best', (a, b) => b.rating - a.rating || b.reviews - a.reviews)];
}

/** 날짜와 인원을 채운 마이리얼트립 숙소 화면. 검색 도구가 돌려주는 주소와 같은 형식이에요. */
export const stayLink = (gid: number, from: string, to: string, q: Pick<Query, 'adult' | 'child'>) =>
  `https://accommodation.myrealtrip.com/union/products/${gid}?${new URLSearchParams({ checkIn: from, checkOut: to, adultCount: String(q.adult), childCount: String(q.child) })}`;
