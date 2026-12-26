import type { Deal } from '../../shared/types.ts';
import { diffDays } from '../../shared/dates.ts';
import { politeFetch } from '../fetch.ts';
import { askAll } from '../mcp.ts';
import { airlineName } from './airline.ts';
import { attr, isoDate, text } from './html.ts';

const SITE = 'https://www.ttang.com/ttangair/search/ttang', LIST = `${SITE}/list.do`;
/** 사이트의 지역 분류: 동남아, 일본, 중국, 남태평양, 호주, 미주, 유럽, 중동, 서남아 */
const AREAS = ['A2ALL', 'A1ALL', 'A3ALL', 'A4ALL', 'A5ALL', 'A6ALL', 'A7ALL', 'A8ALL', 'B1ALL'];
const SCALE = 100;

/** 목록의 한 줄은 여러 날짜를 묶은 표예요. 목록에 적힌 값은 가장 싼 날의 값이라 쓰지 않고, 날짜마다 값을 따로 물어요. */
export interface Group {
  master: string; kind: string; deal: Omit<Deal, 'id' | 'departFrom' | 'departTo' | 'price' | 'url' | 'collectedAt'>;
  /** 몇 명부터 파는지. 한 묶음에 인원과 기간이 다른 줄이 섞여 있어요. */
  people: { min: number; first: string; last: string }[];
}

export function parseTtang(html: string): Group[] {
  const groups: Group[] = [];
  for (const row of html.split(/<tr[\s>]/).slice(1)) {
    const a = row.match(/<a [^>]*data-masterId="[^"]+"[^>]*>/)?.[0];
    if (!a) continue;
    const from = attr(a, 'data-depCity'), to = attr(a, 'data-arrCity');
    const airline = airlineName(text(row.match(/class="[^"]*airlogo[^"]*">([\s\S]*?)<\/td>/)?.[1] ?? ''));
    const trip = /<td>\s*왕복\s*<\/td>/.test(row) ? 'round' : /<td>\s*편도\s*<\/td>/.test(row) ? 'oneway' : undefined;
    if (!from || !to || !airline || !trip) continue;
    groups.push({
      master: attr(a, 'data-masterId')!, kind: attr(a, 'data-gubun') ?? '',
      deal: { source: 'ttang', airline, from, to, trip, direct: attr(a, 'data-viaCnt') === '0', notes: ['목록에 있어도 이미 마감됐을 수 있어요', '결제 후 환불과 일정 변경이 안 되는 경우가 많아요'] },
      people: [{ min: Number(attr(a, 'data-minimumCnt')) || 1, first: isoDate(attr(a, 'data-fromSupplyDt')) ?? '', last: isoDate(attr(a, 'data-toSupplyDt')) ?? '9' }],
    });
  }
  return groups;
}

/**
 * 날짜마다 표 하나.
 * 예약 단추가 부르는 주소는 부르지 않아요. 목록 화면만 읽어요.
 */
export function parseTtangDates(html: string, { master, deal, people }: Group, collectedAt: string): Deal[] {
  const found = new Map<string, Deal>();
  for (const row of html.split('<tr class="listTit">').slice(1)) {
    const depart = isoDate(attr(row, 'data-departureDate')), ret = isoDate(attr(row, 'data-arrivalDate'));
    const price = Number(row.match(/class="price">([\d,]+)원/)?.[1].replaceAll(',', '')), seats = Number(row.match(/<td>(\d+)석/)?.[1]);
    if (!depart || !(price > 0) || !(seats > 0) || (deal.trip === 'round' && !ret)) continue;
    // 그날 파는 줄이 여럿이면 어느 쪽인지 알 수 없어서, 남은 좌석으로 살 수 있는 가장 많은 인원을 써요.
    const min = Math.max(...people.filter((p) => p.first <= depart && depart <= p.last && p.min <= seats).map((p) => p.min));
    if (min < 1) continue;
    // 같은 날짜가 두 번 나오면 싼 쪽을 써요.
    const id = `ttang-${master}-${depart}`;
    if (found.has(id) && found.get(id)!.price <= price) continue;
    const link = new URLSearchParams({ arr0: deal.to, dep0: deal.from, srhCar: attr(row, 'data-car') ?? '', srhDepDate: depart.replaceAll('-', '.') });
    found.set(id, {
      ...deal, id, departFrom: depart, departTo: depart, stayDays: deal.trip === 'round' ? diffDays(depart, ret!) + 1 : undefined,
      price, seats, minPeople: min > 1 ? min : undefined, url: `${LIST}?${link}`, collectedAt,
    });
  }
  return [...found.values()];
}

let seen = new Map<string, Group>();

async function askDates(g: Group) {
  const ask = new URLSearchParams({ masterId: g.master, gubun: g.kind, adt: '1', chd: '0', inf: '0', exAirAvailStartDate: '' });
  return parseTtangDates(await (await politeFetch(`${SITE}/fare_detail.do?${ask}`)).text(), g, new Date().toISOString());
}

export async function collectTtang(): Promise<Deal[]> {
  const groups = new Map<string, Group>();
  for (const area of AREAS) {
    for (let page = 1; page <= 10; page++) {
      const html = await (await politeFetch(`${LIST}?arr0=${area}&page=${page}&scale=${SCALE}`)).text();
      for (const g of parseTtang(html)) {
        const old = groups.get(g.master);
        if (old) old.people.push(...g.people); else groups.set(g.master, g);
      }
      const total = Number(html.match(/총\s*(?:<[^>]*>\s*)*([\d,]+)/)?.[1].replaceAll(',', '') ?? 0);
      if (page * SCALE >= total) break;
    }
  }
  seen = groups;
  const { found, failed } = await askAll([...groups.values()], askDates);
  // 표가 줄었을 때 원인을 실행 기록에서 볼 수 있게 해요.
  console.log(`땡처리닷컴: 묶음 ${groups.size}개 중 답 없음 ${failed.length}개, 날짜 없음 ${found.filter((d) => !d.length).length}개`);
  return found.flat();
}

/** 그 묶음의 날짜 화면만 다시 열어요. 켠 뒤 아직 한 바퀴를 안 돌았으면 알 수 없어요(undefined). */
export async function checkTtang(d: Deal): Promise<Deal | null | undefined> {
  const g = seen.get(d.id.slice('ttang-'.length, -'-2000-00-00'.length));
  if (!g) return undefined;
  const list = await askDates(g);
  return list.find((x) => x.id === d.id) ?? (list.length ? null : undefined);
}
