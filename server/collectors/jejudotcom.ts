import type { Deal } from '../../shared/types.ts';
import { addDays, todayKST } from '../../shared/dates.ts';
import { askAll, callTool } from '../mcp.ts';
import { airlineName } from './airline.ts';

/** 제주닷컴이 프로그램이 쓰라고 공개한 검색 도구예요. 설명: https://www.jeju.com/llms.txt */
const MCP = 'https://www.jeju.com/mcp';
/** [출발, 도착, 며칠 치]. 요청 한 번이 실시간 조회라서 사람이 많이 타는 노선만 길게 봐요. */
const ROUTES: [from: string, to: string, days: number][] = [
  ['GMP', 'CJU', 30], ['PUS', 'CJU', 30], ['CJJ', 'CJU', 14], ['TAE', 'CJU', 14], ['KWJ', 'CJU', 14], ['GMP', 'PUS', 14],
  ['ICN', 'CJU', 7], ['RSU', 'CJU', 7], ['USN', 'CJU', 7], ['KPO', 'CJU', 7], ['HIN', 'CJU', 7], ['KUV', 'CJU', 7], ['WJU', 'CJU', 7], ['YNY', 'CJU', 7],
  ['GMP', 'KWJ', 7], ['GMP', 'RSU', 7], ['GMP', 'USN', 7], ['GMP', 'HIN', 7],
];
/** 1분에 서른 번 가까이 물으면 한동안 답을 주지 않아서 다른 사이트보다 천천히 물어요. */
const GAP = 3000;
const NIGHTS = [1, 2, 3, 4];

interface Flight { carrier: string; flight: string; dep_time: string; arr_time: string; seats: string; total: number; bookable: boolean }
interface Leg { from: string; to: string; date: string; flights: Flight[] }
export interface Found { legs?: Leg[] }

/** 같은 편이 좌석 등급마다 따로 오고 싼 순서라서, 편마다 첫 줄만 남겨요. */
const flights = (l: Leg) => [...l.flights.filter((f) => f.bookable && f.total > 0).reduce((m, f) => (m.has(f.flight) ? m : m.set(f.flight, f)), new Map<string, Flight>()).values()];
/** 9석은 '9석 이상'이라는 뜻이라 남은 좌석으로 보여 주지 않아요. */
const left = (...l: Flight[]) => { const n = Math.min(...l.map((f) => +f.seats)); return n < 9 ? n : undefined; };
const hour = (f: Flight) => +f.dep_time.slice(0, 2);
const NOTE = '발권한 뒤에는 날짜와 이름을 바꿀 수 없고, 취소하면 수수료가 나와요';

export function link(from: string, to: string, depart: string, ret?: string) {
  const p = new URLSearchParams({ agt: 'jeju', flight_type: ret ? '2' : '1', flight_scity: from, flight_ecity: to, flight_sdate: depart });
  if (ret) p.set('flight_edate', ret);
  return `https://www.jeju.com/item/air_list.html?${p}&boarding_adult=1&boarding_junior=0&boarding_baby=0`;
}

/** 날짜마다 찾은 결과를 편도 표와 왕복 표로 바꿔요. 왕복은 가는 편과 오는 편을 따로 팔아서 두 값을 더해요. */
export function parseJeju(found: Found[], collectedAt: string): Deal[] {
  const legs = found.flatMap((f) => f.legs ?? []), deals: Deal[] = [];
  const base = { source: 'jejudotcom', direct: true, collectedAt } as const;
  const leg = (f: Flight) => ({ dep: f.dep_time, arr: f.arr_time, flight: `${airlineName(f.carrier)} ${f.flight}` });
  for (const l of legs) {
    for (const f of flights(l)) {
      deals.push({
        ...base, id: `jejudotcom-${l.from}-${l.date}-${f.flight}`, airline: airlineName(f.carrier), from: l.from, to: l.to, departFrom: l.date, departTo: l.date,
        trip: 'oneway', out: leg(f), price: f.total, seats: left(f), notes: [NOTE], url: link(l.from, l.to, l.date),
      });
    }
    for (const n of NIGHTS) {
      const day = addDays(l.date, n), back = legs.find((b) => b.from === l.to && b.to === l.from && b.date === day);
      if (!back) continue;
      const go = flights(l), come = flights(back);
      // 가장 싼 조합과, 오전에 가서 오후에 돌아오는 조합 중 가장 싼 것
      for (const [a, b] of [[go[0], come[0]], [go.find((f) => hour(f) < 12), come.find((f) => hour(f) >= 15)]]) {
        const id = `jejudotcom-${l.from}-${l.date}-${a?.flight}-${day}-${b?.flight}`;
        if (!a || !b || deals.some((d) => d.id === id)) continue;
        deals.push({
          ...base, id, airline: [...new Set([a, b].map((f) => airlineName(f.carrier)))].join(', '), from: l.from, to: l.to, departFrom: l.date, departTo: l.date,
          trip: 'round', stayDays: n + 1, out: leg(a), back: leg(b), price: a.total + b.total, seats: left(a, b),
          notes: [`가는 편 ${a.total.toLocaleString('ko-KR')}원과 오는 편 ${b.total.toLocaleString('ko-KR')}원을 더한 값이에요. 제주닷컴에서 두 편을 골라야 해요`, NOTE], url: link(l.from, l.to, l.date, day),
        });
      }
    }
  }
  return deals;
}

type Job = [from: string, to: string, date: string];
const ask = ([from, to, date]: Job) => callTool<Found>(MCP, 'search_flights', { from, to, departure_date: date, return_date: addDays(date, 1), limit: 30 }, GAP);

export async function collectJeju(): Promise<Deal[]> {
  const today = todayKST();
  const { found, failed } = await askAll(ROUTES.flatMap(([from, to, days]) => Array.from({ length: days }, (_, i): Job => [from, to, addDays(today, i)])), ask);
  // 팔 표가 없는 날도 실패로 와서, 다시 물어도 안 되면 비워 둬요.
  if (failed.length) console.warn(`제주닷컴에서 못 찾은 날짜 ${failed.length}개: ${failed.map((j) => j.join(' ')).join(', ')}`);
  return parseJeju(found, new Date().toISOString());
}
