import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { gunzipSync, gzipSync } from 'node:zlib';
import type { Deal, SourceId } from '../shared/types.ts';
import { SOURCES } from '../shared/sources.ts';
import { addDays } from '../shared/dates.ts';
import { airlineOf } from './collectors/airline.ts';

/** card가 있으면 그 카드로 결제할 때의 값이에요. source는 달력보다 싸게 파는 곳의 값을 넣을 때만 있어요. */
export type Day = [price: number, airline: string, card?: string, source?: SourceId];
/** '출발-도착-일수'마다, 가는 날짜별 일반 왕복 항공권 최저가 */
export type Fares = Record<string, { at: string; days: Record<string, Day> }>;

const DIR = process.env.DATA_DIR ?? 'data';
const FILE = `${DIR}/fares.json.gz`;

/** 하루가 지난 값은 버려요. */
export async function loadFares(): Promise<Fares> {
  try {
    const all: Fares = JSON.parse(gunzipSync(await readFile(FILE)).toString());
    return Object.fromEntries(Object.entries(all).filter(([, f]) => Date.now() - Date.parse(f.at) < 24 * 3600_000));
  } catch { return {}; }
}
export async function saveFares(fares: Fares) {
  await mkdir(DIR, { recursive: true });
  await writeFile(FILE + '.tmp', gzipSync(JSON.stringify(fares)));
  await rename(FILE + '.tmp', FILE);
}

const CARDS: Record<string, string> = { LOTTE: '롯데카드', SAMSUNG: '삼성카드', HYUNDAI: '현대카드', IBK: 'IBK기업은행 카드', KB: 'KB국민카드' };

/** 하루만 앞뒤 사흘보다 유난히 비싼 값은 빼요. 그날의 싼 항공사가 빠진 값일 수 있어서, 견주면 실제보다 많이 싸 보여요. */
const steady = (days: Record<string, Day>) => Object.fromEntries(Object.entries(days).filter(([day, [price]]) => {
  const near = [-3, -2, -1, 1, 2, 3].flatMap((n) => days[addDays(day, n)]?.[0] ?? []).sort((a, b) => a - b);
  return near.length < 3 || price <= near[near.length >> 1] * 1.5;
}));

/** 땡처리 표마다 같은 날짜에 떠나는 일반 항공권 최저가를 붙여요. 날짜를 고르는 표는 파는 기간에서 가장 싼 날을 써요. */
export function withUsual(deals: Deal[], fares: Fares): Deal[] {
  // 다른 곳에서 모은 일반 항공권이 달력보다 싸면 그 값을 써요. 우리 목록에 더 싼 표가 있는데 많이 싸다고 하면 안 돼요.
  const all = structuredClone(fares);
  for (const d of deals) {
    if (SOURCES[d.source].bulk || d.trip !== 'round' || !d.stayDays) continue;
    const { days } = (all[`${d.from}-${d.to}-${d.stayDays}`] ??= { at: d.collectedAt, days: {} });
    if (!(days[d.departFrom]?.[0] <= d.price)) days[d.departFrom] = [d.price, d.airline, undefined, d.source];
  }
  const keys = Object.keys(all);
  for (const k of keys) all[k].days = steady(all[k].days);
  return deals.map((d) => {
    if (!SOURCES[d.source].bulk || d.trip !== 'round') return d;
    const route = `${d.from}-${d.to}-`;
    // 며칠 일정인지 모르는 표는 그 노선에서 모은 일정을 모두 견줘요.
    const [best] = (d.stayDays ? [route + d.stayDays] : keys.filter((k) => k.startsWith(route)))
      .flatMap((k) => Object.entries(all[k]?.days ?? {}).filter(([day]) => day >= d.departFrom && day <= d.departTo).map(([day, fare]) => ({ day, fare, n: +k.slice(route.length) })))
      .sort((a, b) => a.fare[0] - b.fare[0]);
    // 지난번에 붙인 값이 남지 않게 지워요.
    if (!best) return { ...d, usual: undefined };
    const [price, code, card, source] = best.fare;
    return { ...d, usual: { price, source, airline: airlineOf(code), depart: best.day, ret: addDays(best.day, best.n - 1), card: card && (CARDS[card] ?? '정해진 카드') } };
  });
}
