import type { Deal } from '../../shared/types.ts';
import { addDays, todayKST } from '../../shared/dates.ts';
import { isKorea } from '../../shared/places.ts';
import { SOURCES } from '../../shared/sources.ts';
import { politeFetch } from '../fetch.ts';
import { askAll } from '../mcp.ts';

/** 첫 화면의 '추천 항공권'. 1인 편도 총액이고, 탑승 기간 안에서 가장 싼 값이에요. */
export function parseJejuair(html: string, collectedAt: string): Deal[] {
  const list = /\[(\{destinationAirportNm=[^\]]*)\]/.exec(html)?.[1] ?? '';
  return list.split('}, {').flatMap((row): Deal[] => {
    const v = (k: string) => new RegExp(`\\b${k}=([^,}]*(?:,\\d{3})*)`).exec(row)?.[1].trim();
    const from = v('startpointAirportCd'), to = v('destinationAirportCd'), start = v('boardingSdtp'), end = v('boardingEndtp'), path = v('linkUrlCont');
    const price = Number(v('itemPrice')?.replaceAll(',', ''));
    if (!from || !to || !start || !end || !path?.startsWith('/') || !(price > 0)) return [];
    return [{
      id: `jejuair-${from}-${to}-${start}`, source: 'jejuair', airline: '제주항공', from, to, departFrom: start, departTo: end, trip: 'oneway', direct: true,
      price, priceIsFrom: true, notes: ['제주항공 첫 화면의 추천 항공권이에요. 날짜마다 값이 달라요'], url: new URL(path, SOURCES.jejuair.home).href, collectedAt,
    }];
  });
}

/** 날짜별 최저가 달력. 한 번에 90일 치를 줘요. */
const CALENDAR = 'https://sec.jejuair.net/ko/ibe/booking/searchlowestFareCalendarInPeriod.json', DAYS = 90;
export interface Fare { origin: string; destination: string; departureDate: string; lowestFareAmount?: { fareAmount: number; taxesAndFeesAmount: number } | null; noFlights: boolean }
const CACHED = '제주항공 최저가 달력에 저장된 값이에요. 예약할 때 달라질 수 있어요';

function link(from: string, to: string, depart: string, ret?: string) {
  const p = new URLSearchParams({ tripType: ret ? 'R' : 'O', depStn: from, arrStn: to, depDate: depart, ...(ret && { arrDate: ret }) });
  return `https://www.jejuair.net/ko/ibe/booking/Availability.do?${p}`;
}

/** 날짜마다 편도 표 하나와, 가장 싸게 돌아오는 날을 고른 왕복 표 하나를 만들어요. */
export function parseCalendar(fares: Fare[], collectedAt: string): Deal[] {
  const rows = fares.flatMap(({ origin, destination, departureDate, lowestFareAmount: won, noFlights }) => (noFlights || !won || !(won.fareAmount > 0) ? []
    : [{ way: `${origin}-${destination}`, day: departureDate.slice(0, 10), won: won.fareAmount + won.taxesAndFeesAmount }]));
  // 가끔 하루만 현지 돈으로 섞여 와요(방콕 출발 7,980바트). 같은 방향 중앙값의 4분의 1이 안 되는 값은 빼요.
  const usual = new Map([...new Set(rows.map((r) => r.way))].map((way) => { const all = rows.filter((r) => r.way === way).map((r) => r.won).sort((x, y) => x - y); return [way, all[all.length >> 1]]; }));
  const price = new Map(rows.filter((r) => r.won * 4 > usual.get(r.way)!).map((r) => [`${r.way}-${r.day}`, r.won]));
  const base = { source: 'jejuair', airline: '제주항공', direct: true, collectedAt } as const;
  return [...price].flatMap(([key, go]): Deal[] => {
    const [from, to] = key.split('-'), depart = key.slice(8);
    if (!isKorea(from)) return [];
    const one: Deal = { ...base, id: `jejuair-${key}`, from, to, departFrom: depart, departTo: depart, trip: 'oneway', price: go, notes: [CACHED], url: link(from, to, depart) };
    // 국내선은 1~4박, 국제선은 2~6박 중에서 골라요.
    const [night, sum] = (isKorea(to) ? [1, 2, 3, 4] : [2, 3, 4, 5, 6]).map((n) => [n, go + (price.get(`${to}-${from}-${addDays(depart, n)}`) ?? Infinity)]).sort((a, b) => a[1] - b[1])[0];
    if (sum === Infinity) return [one];
    return [one, { ...one, id: `${one.id}-${night}`, trip: 'round', stayDays: night + 1, price: sum, notes: ['가는 편과 오는 편의 최저가를 더한 값이에요', CACHED], url: link(from, to, depart, addDays(depart, night)) }];
  });
}

/** 이번에 왕복 값이 안 온 노선은 하루 안에 모아 둔 왕복 표를 이어 써요. 어느 노선이 빌지는 물을 때마다 달라요. */
export function keepRound(now: Deal[], known: Deal[]): Deal[] {
  const round = (d: Deal) => d.source === 'jejuair' && d.trip === 'round', got = new Set(now.filter(round).map((d) => `${d.from}-${d.to}`));
  return [...now, ...known.filter((d) => round(d) && !got.has(`${d.from}-${d.to}`) && Date.now() - Date.parse(d.collectedAt) < 24 * 3600_000)];
}

/** 두 방향을 함께 물어야 오는 편도 원화로 와요. 한 방향만 물으면 떠나는 나라의 돈으로 와요. */
async function calendar(route: string, both: boolean): Promise<Fare[]> {
  const [from, to] = route.split('-'), searchStartDate = addDays(todayKST(), 1), searchEndDate = addDays(searchStartDate, DAYS - 1);
  const way = (originAirport: string, destinationAirport: string) => ({ searchStartDate, searchEndDate, originAirport, destinationAirport });
  const body = JSON.stringify({ tripRoute: both ? [way(from, to), way(to, from)] : [way(from, to)], passengers: [{ type: 'ADT', count: '1' }] });
  const { data } = await (await politeFetch(CALENDAR, { method: 'POST', headers: { 'content-type': 'application/json', 'channel-code': 'WPC' }, body })).json();
  if (data?.lowfares?.currencyCode !== 'KRW') throw new Error(data?.lowfares ? `원화가 아니에요: ${data.lowfares.currencyCode}` : '빈 답이에요');
  return data.lowfares.lowFareDateMarkets;
}

/** 노선은 지금까지 모은 제주항공 표에서 찾아요. */
export async function collectJejuair(known: Deal[]): Promise<Deal[]> {
  const first = parseJejuair(await (await politeFetch(SOURCES.jejuair.home)).text(), new Date().toISOString()), fares: Fare[] = [];
  let left = [...new Set([...known, ...first].filter((d) => d.airline.includes('제주항공')).map((d) => (isKorea(d.to) ? [d.from, d.to].sort() : [d.from, d.to]).join('-')))];
  // 처음 묻는 노선은 빈 답이 오고, 10초쯤 뒤부터 잠깐 동안만 값이 나와요. 그래서 여섯 노선씩 묻고 바로 다시 물어요.
  // 세 번 물어도 빈 노선은 한국에서 떠나는 편만 물어요. 그러면 원화로 오지만, 국제선은 편도 표만 만들 수 있어요.
  for (let round = 0; round < 4 && left.length; round++) {
    const both = round < 3, failed: string[] = [];
    if (!both) left = left.flatMap((r) => [r, r.split('-').reverse().join('-')]).filter((r) => isKorea(r.slice(0, 3)));
    for (let i = 0; i < left.length; i += 6) { const got = await askAll(left.slice(i, i + 6), (r) => calendar(r, both)); fares.push(...got.found.flat()); failed.push(...got.failed); }
    left = failed;
  }
  if (!fares.length) throw new Error('최저가 달력이 비어 있어요');
  if (left.length) console.warn(`제주항공 달력에서 못 찾은 노선: ${left.join(', ')}`);
  return keepRound([...first, ...parseCalendar(fares, new Date().toISOString())], known);
}
