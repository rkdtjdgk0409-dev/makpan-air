import type { Leg } from '../shared/types.ts';
import { diffDays } from '../shared/dates.ts';
import { flightKey, type PartyFares, type PartyTrip } from '../shared/party.ts';
import { FAR, place } from '../shared/places.ts';
import type { Party } from '../shared/seller.ts';
import { airlineOf } from './collectors/airline.ts';
import { callTool } from './mcp.ts';

// 마이리얼트립과 Kiwi.com의 검색 도구가 준 왕복 일정을 우리 모양으로 바꿔요. 표를 모을 때와, 숙소 창구가 지금 인원으로 다시 물을 때 같이 써요.

/** 마이리얼트립이 프로그램이 쓰라고 공개한 검색 도구예요. 오래 이어서 물으면 1분에 대여섯 번만 받아 줘요(2026-12-24 확인). */
export const MYREALTRIP = 'https://mcp-servers.myrealtrip.com/mcp';
/** Kiwi.com이 프로그램이 쓰라고 공개한 검색 도구예요. 설명: https://www.kiwi.com/ag/pages/mcp/ */
export const KIWI = 'https://mcp.kiwi.com/';
export const dmy = (iso: string) => iso.split('-').reverse().join('/');

export interface Trip extends PartyTrip { from: string; to: string; depart: string; ret: string }

interface MrtFlight { origin: string; destination: string; departDate: string; departTime: string; arriveDate: string; arriveTime: string; isDirect: boolean; segments: { airlineCode: string; airlineName: string; flightNumber: string }[] }
export interface Item { legs: MrtFlight[]; price: { total: number }; seatCount?: number; searchUrl: string }
/** 예약 화면 주소는 20분만 열려서, 계속 열리는 검색 결과 주소를 써요. */
export function fromMyrealtrip({ legs: [go, come], price, seatCount, searchUrl: url }: Item): Trip[] {
  if (!go || !come || !(price.total > 0) || come.origin !== go.destination || come.destination !== go.origin) return [];
  const names = (...l: MrtFlight[]) => [...new Set(l.flatMap((f) => f.segments.map((s) => airlineOf(s.airlineCode, s.airlineName))))].join(', ');
  const leg = (f: MrtFlight): Leg => ({
    dep: f.departTime, arr: f.arriveTime, arrDayOffset: diffDays(f.departDate, f.arriveDate) || undefined,
    flight: `${names(f)} ${f.segments.map((s) => s.airlineCode + s.flightNumber.replace(/^0+/, '')).join('·')}`,
  });
  const out = leg(go), back = leg(come);
  return [{
    key: flightKey({ out, back })!, from: go.origin, to: go.destination, depart: go.departDate, ret: come.departDate, airline: names(go, come), out, back, direct: go.isDirect && come.isDirect,
    // 9석은 '9석 이상'이라는 뜻이라 남은 좌석으로 보여 주지 않아요.
    price: price.total, seats: seatCount && seatCount < 9 ? seatCount : undefined, url,
  }];
}

interface KiwiFlight { from: string; to: string; departureTime: string; arrivalTime: string; stops: number; segments: { carrier: string; carrierName: string; flightNumber: string }[] }
export interface Itinerary { price: number; bookingUrl: string; baggage: { checkedBag: number }; outbound: KiwiFlight; inbound?: KiwiFlight }
export function fromKiwi({ price, bookingUrl: url, baggage, outbound: go, inbound: come }: Itinerary): Trip[] {
  if (!come || !(price > 0) || come.from !== go.to || come.to !== go.from) return [];
  const names = (...l: KiwiFlight[]) => [...new Set(l.flatMap((f) => f.segments.map((s) => airlineOf(s.carrier, s.carrierName))))].join(', '), day = (time: string) => time.slice(0, 10);
  const leg = (f: KiwiFlight): Leg => ({
    dep: f.departureTime.slice(11, 16), arr: f.arrivalTime.slice(11, 16), arrDayOffset: diffDays(day(f.departureTime), day(f.arrivalTime)) || undefined,
    flight: `${names(f)} ${f.segments.map((s) => s.flightNumber).join('·')}`,
  });
  const out = leg(go), back = leg(come);
  return [{
    key: flightKey({ out, back })!, from: go.from, to: go.to, depart: day(go.departureTime), ret: day(come.departureTime), airline: names(go, come), out, back, direct: !go.stops && !come.stops,
    price: Math.round(price), bag: !!baggage.checkedBag, url,
  }];
}

/** 그 노선과 날짜를 이 인원으로 다시 찾아요. 두 곳 모두 모두의 합계를 줘요(2027-01-01 확인). */
export async function findParty(source: string, from: string, to: string, depart: string, ret: string, { adult: adults, child: children, infant: infants }: Party): Promise<PartyFares> {
  const trips = source === 'kiwi'
    ? ((await callTool<{ itineraries?: Itinerary[] }>(KIWI, 'search-flight', {
      flyFrom: from, flyTo: to, departureDate: dmy(depart), returnDate: dmy(ret), adults, children, infants,
      max_sector_stopovers: FAR.includes(place(to)!.region) ? 1 : 0, allow_self_transfer: false, currency: 'KRW', locale: 'ko', sort: 'price',
    }, 0)).itineraries ?? []).flatMap(fromKiwi)
    : ((await callTool<{ result?: { items?: Item[] } }>(MYREALTRIP, 'searchInternationalFlights', {
      tripType: 'ROUND_TRIP', origin: from, destination: to, departDate: depart, returnDate: ret, passengers: { adults, children, infants }, directFlightOnly: false, maxResults: 20,
    }, 0)).result?.items ?? []).flatMap(fromMyrealtrip);
  return { at: new Date().toISOString(), trips: trips.map(({ key, price, airline, out, back, direct, seats, bag, url }) => ({ key, price, airline, out, back, direct, seats, bag, url })) };
}
