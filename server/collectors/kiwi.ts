import type { Deal, Leg } from '../../shared/types.ts';
import { addDays, diffDays, todayKST } from '../../shared/dates.ts';
import { askAll, callTool } from '../mcp.ts';
import { airlineOf } from './airline.ts';
import { abroad, type Route } from './routes.ts';

/** Kiwi.com이 프로그램이 쓰라고 공개한 검색 도구예요. 설명: https://www.kiwi.com/ag/pages/mcp/ */
const MCP = 'https://mcp.kiwi.com/';

interface Flight { from: string; to: string; departureTime: string; arrivalTime: string; stops: number; segments: { carrier: string; carrierName: string; flightNumber: string }[] }
export interface Itinerary { price: number; bookingUrl: string; baggage: { checkedBag: number }; outbound: Flight; inbound?: Flight }

const day = (time: string) => time.slice(0, 10);
const names = (...l: Flight[]) => [...new Set(l.flatMap((f) => f.segments.map((s) => airlineOf(s.carrier, s.carrierName))))];
const leg = (f: Flight): Leg => ({
  dep: f.departureTime.slice(11, 16), arr: f.arrivalTime.slice(11, 16), arrDayOffset: diffDays(day(f.departureTime), day(f.arrivalTime)) || undefined,
  flight: `${names(f).join(', ')} ${f.segments.map((s) => s.flightNumber).join('·')}`,
});

/** 싼 순서로 오니까, 가는 날과 오는 날이 같은 일정은 첫 줄만 남겨요. */
export function parseKiwi(list: Itinerary[], collectedAt: string): Deal[] {
  const best = new Map<string, Deal>();
  for (const { price, bookingUrl: url, baggage, outbound: go, inbound: come } of list) {
    if (!come || !(price > 0) || come.from !== go.to || come.to !== go.from) continue;
    const depart = day(go.departureTime), ret = day(come.departureTime), id = `kiwi-${go.from}-${go.to}-${depart}-${ret}`;
    if (best.has(id)) continue;
    best.set(id, {
      id, source: 'kiwi', airline: names(go, come).join(', '), from: go.from, to: go.to, departFrom: depart, departTo: depart, trip: 'round', stayDays: diffDays(depart, ret) + 1,
      out: leg(go), back: leg(come), direct: !go.stops && !come.stops, price: Math.round(price),
      notes: ['해외 여행사예요. 카드에 따라 해외 결제 수수료가 나올 수 있어요', ...(baggage.checkedBag ? [] : ['부치는 짐은 값에 들어 있지 않아요'])], url, collectedAt,
    });
  }
  return [...best.values()];
}

type Job = Route & { start: string; end: string };
/** 한 번에 15개까지만 줘서, 많이 가는 도시는 한 주씩 넉 주를 나눠 묻고 나머지는 한 달을 한 번에 물어요. 먼 곳은 두 달을 봐요. */
const jobs = (known: Deal[]) => abroad(known).flatMap((r): Job[] => {
  const first = addDays(todayKST(), 1), step = r.often && !r.far ? 7 : 30;
  return Array.from({ length: r.far ? 2 : r.often ? 4 : 1 }, (_, i) => ({ ...r, start: addDays(first, i * step), end: addDays(first, (i + 1) * step - 1) }));
});

export async function collectKiwi(known: Deal[]): Promise<Deal[]> {
  const dmy = (iso: string) => iso.split('-').reverse().join('/');
  const { found, failed } = await askAll(jobs(known), ({ from, to, far, start, end }) => callTool<{ itineraries?: Itinerary[] }>(MCP, 'search-flight', {
    flyFrom: from, flyTo: to, departureDate: dmy(start), departureDateTo: dmy(end), nights_in_dst_from: far ? 5 : 2, nights_in_dst_to: far ? 12 : 6,
    max_sector_stopovers: far ? 1 : 0, allow_self_transfer: false, currency: 'KRW', locale: 'ko', sort: 'price',
  }));
  if (failed.length) console.warn(`Kiwi.com에서 못 찾은 노선 ${failed.length}개: ${failed.map((j) => `${j.from}-${j.to} ${j.start}`).join(', ')}`);
  return parseKiwi(found.flatMap((f) => f.itineraries ?? []), new Date().toISOString());
}
