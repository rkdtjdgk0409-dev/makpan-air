import type { Deal, Leg } from '../../shared/types.ts';
import { SOURCES } from '../../shared/sources.ts';
import { addDays, diffDays, todayKST } from '../../shared/dates.ts';
import { loadFares, saveFares, type Day, type Fares } from '../fares.ts';
import { askAll, callTool } from '../mcp.ts';
import { airlineOf } from './airline.ts';
import { abroad, type Route } from './routes.ts';

/** 마이리얼트립이 프로그램이 쓰라고 공개한 검색 도구예요. 오래 이어서 물으면 1분에 대여섯 번만 받아 줘요(2026-12-24 확인). */
const MCP = 'https://mcp-servers.myrealtrip.com/mcp', GAP = 10_000;
/** 그래서 한 번 돌 때 날짜별 최저가와 실제 가격을 이만큼씩만 묻고, 오래된 노선부터 돌아가며 채워요. */
const PER_RUN = 80, HOUR = 3600_000;
const age = (at?: string) => (at ? Date.now() - Date.parse(at) : Infinity);

interface Row { departureDate: string; airline: string; totalPrice: number; cardCode?: string | null; departureAirport: string; arrivalAirport: string }
/** 직항끼리 견주려고 직항만 찾아요. 먼 곳은 경유까지 찾아요. */
async function calendar(key: string, far: boolean) {
  const [from, to, days] = key.split('-');
  const { result } = await callTool<{ result?: { items?: Row[] } }>(MCP, 'flightsFareCalendar', { from, to, departureDate: addDays(todayKST(), 1), period: +days, transfer: far ? 1 : 0, maxResults: 180 }, GAP);
  const own = result?.items?.filter((r) => r.departureAirport === from && r.arrivalAirport === to) ?? [];
  return Object.fromEntries(own.map((r): [string, Day] => [r.departureDate, r.cardCode ? [r.totalPrice, r.airline, r.cardCode] : [r.totalPrice, r.airline]]));
}

interface Flight { origin: string; destination: string; departDate: string; departTime: string; arriveDate: string; arriveTime: string; isDirect: boolean; segments: { airlineCode: string; airlineName: string; flightNumber: string }[] }
export interface Item { legs: Flight[]; price: { total: number }; seatCount?: number; searchUrl: string }
const names = (...l: Flight[]) => [...new Set(l.flatMap((f) => f.segments.map((s) => airlineOf(s.airlineCode, s.airlineName))))].join(', ');
const numbers = (f: Flight) => f.segments.map((s) => s.airlineCode + s.flightNumber.replace(/^0+/, '')).join('·');
const leg = (f: Flight): Leg => ({ dep: f.departTime, arr: f.arriveTime, arrDayOffset: diffDays(f.departDate, f.arriveDate) || undefined, flight: `${names(f)} ${numbers(f)}` });

/** 항공사마다 가장 싼 일정이 싼 순서로 와요. 예약 화면 주소는 20분만 열려서, 계속 열리는 검색 결과 주소를 써요. */
export function parseMyrealtrip(items: Item[], collectedAt: string): Deal[] {
  // 뒤쪽에는 최저가의 몇 배나 하는 갈아타는 표도 와요. 싼 표를 찾는 앱이라 최저가의 1.5배까지만 담아요.
  return items.slice(0, 5).filter((i) => i.price.total <= items[0].price.total * 1.5).flatMap(({ legs: [go, come], price, seatCount, searchUrl: url }): Deal[] => {
    if (!go || !come || !(price.total > 0) || come.origin !== go.destination || come.destination !== go.origin) return [];
    return [{
      id: `myrealtrip-${go.origin}-${go.destination}-${go.departDate}-${come.departDate}-${numbers(go)}-${numbers(come)}`, source: 'myrealtrip', airline: names(go, come),
      from: go.origin, to: go.destination, departFrom: go.departDate, departTo: go.departDate, trip: 'round', stayDays: diffDays(go.departDate, come.departDate) + 1,
      out: leg(go), back: leg(come), direct: go.isDirect && come.isDirect, price: price.total,
      // 9석은 '9석 이상'이라는 뜻이라 남은 좌석으로 보여 주지 않아요.
      seats: seatCount && seatCount < 9 ? seatCount : undefined, notes: ['가격이 수시로 바뀌어서 예약할 때 달라질 수 있어요'], url, collectedAt,
    }];
  });
}

type Trip = Route & { depart: string; ret: string };
/** 날짜별 최저가에서 실제로 물어볼 날짜를 골라요. 많이 가는 도시는 한 달 안의 싼 날 둘을 더 봐요. */
export function cheapDays(r: Route, fares: Fares, today: string): Trip[] {
  const route = `${r.from}-${r.to}-`, picked = new Map<string, Trip>();
  const all = Object.entries(fares).filter(([k]) => k.startsWith(route))
    .flatMap(([k, f]) => Object.entries(f.days).map(([depart, [price]]) => ({ depart, price, ret: addDays(depart, +k.slice(route.length) - 1) })))
    .filter((x) => x.depart > today && x.depart <= addDays(today, 90)).sort((a, b) => a.price - b.price);
  for (const [list, n] of [[all, 1], [all.filter((x) => x.depart <= addDays(today, 30)), r.often ? 3 : 1]] as const) {
    for (const { depart, ret } of list) { if (picked.size >= n) break; if (!picked.has(depart)) picked.set(depart, { ...r, depart, ret }); }
  }
  return [...picked.values()];
}

export async function collectMyrealtrip(known: Deal[]): Promise<Deal[]> {
  const today = todayKST(), routes = abroad(known), fares = await loadFares(), count = new Map<string, number>();
  for (const d of known) if (SOURCES[d.source].bulk && d.trip === 'round' && d.stayDays) { const k = `${d.from}-${d.to}-${d.stayDays}`; count.set(k, (count.get(k) ?? 0) + 1); }
  // 땡처리 표가 없는 노선은 가까운 곳은 4박, 먼 곳은 8박으로 봐요.
  for (const r of routes) if (![...count.keys()].some((k) => k.startsWith(`${r.from}-${r.to}-`))) count.set(`${r.from}-${r.to}-${r.far ? 9 : 5}`, 0);
  // 날짜별 최저가는 원래 저장된 값이라 반나절에 한 번만 새로 받고, 땡처리 표가 많은 일정부터 물어요.
  const old = [...count].filter(([k]) => age(fares[k]?.at) > 12 * HOUR).sort((a, b) => b[1] - a[1]).slice(0, PER_RUN);
  const days = await askAll(old, async ([k]) => { fares[k] = { at: new Date().toISOString(), days: await calendar(k, routes.some((r) => r.far && k.startsWith(`${r.from}-${r.to}-`))) }; });
  await saveFares(fares);
  if (days.failed.length) console.warn(`마이리얼트립에서 날짜별 최저가를 못 찾은 노선: ${days.failed.map(([k]) => k).join(', ')}`);

  const mine = known.filter((d) => d.source === 'myrealtrip' && age(d.collectedAt) < 24 * HOUR);
  const key = (x: { from: string; to: string }, depart: string) => `${x.from}-${x.to}-${depart}`;
  const asked = new Map(mine.map((d) => [key(d, d.departFrom), d.collectedAt]));
  // 아직 안 물은 날짜, 노선에서 가장 싼 날, 많이 가는 도시 순서로 물어요.
  const trips = routes.flatMap((r) => cheapDays(r, fares, today).map((t, rank) => ({ ...t, rank, at: asked.get(key(t, t.depart)) ?? '' })))
    .sort((a, b) => a.at.localeCompare(b.at) || a.rank - b.rank || Number(b.often) - Number(a.often)).slice(0, PER_RUN);
  const live = await askAll(trips, async ({ from, to, depart, ret }) => {
    const { result } = await callTool<{ result?: { items?: Item[] } }>(MCP, 'searchInternationalFlights',
      { tripType: 'ROUND_TRIP', origin: from, destination: to, departDate: depart, returnDate: ret, passengers: { adults: 1, children: 0, infants: 0 }, directFlightOnly: false, maxResults: 20 }, GAP);
    return parseMyrealtrip(result?.items ?? [], new Date().toISOString());
  });
  if (live.failed.length) console.warn(`마이리얼트립에서 못 찾은 일정 ${live.failed.length}개: ${live.failed.map((t) => `${t.from}-${t.to} ${t.depart}`).join(', ')}`);
  const found = live.found.flat(), again = new Set(found.map((d) => key(d, d.departFrom)));
  return [...mine.filter((d) => !again.has(key(d, d.departFrom))), ...found];
}
