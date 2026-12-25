import type { Deal } from '../../shared/types.ts';
import { diffDays } from '../../shared/dates.ts';
import { SOURCES } from '../../shared/sources.ts';
import { politeFetch } from '../fetch.ts';
import { askAll } from '../mcp.ts';
import { airlineName } from './airline.ts';
import { attr, isoDate, leg, text } from './html.ts';

const SITE = 'https://fly.ybtour.co.kr/booking';
/** 일본, 중화권, 동남아 등 사이트의 지역 탭 */
const TABS = ['J1', 'C1', 'A0/A3', 'P1', 'P0', 'E0/B1/F0'];

/** 목록의 한 줄은 여러 날짜를 묶은 표예요. 목록에 적힌 값은 가장 싼 날의 값이라 쓰지 않고, 날짜마다 값을 따로 물어요. */
export interface Group { id: string; deal: Omit<Deal, 'id' | 'departFrom' | 'departTo' | 'price' | 'collectedAt'> }
const hidden = (html: string, name: string) => html.match(new RegExp(`name="${name}" value="([^"]*)"`))?.[1] ?? '';

export function parseYbtour(html: string, tab: string): Group[] {
  const groups: Group[] = [];
  for (const row of html.split(/<tr[^>]*id="fareListSeq_\d+"[^>]*>/).slice(1)) {
    const id = hidden(row, 'efmAffFareGroupId'), from = hidden(row, 'depCity'), to = hidden(row, 'arrCity');
    const airline = airlineName(attr(row.match(/<img [^>]*carrier_logo[^>]*>/)?.[0] ?? '', 'alt'));
    const kind = text(row.match(/<td class="[^"]*tft_pan[^"]*"[^>]*>([\s\S]*?)<\/td>/)?.[1] ?? '');
    const trip = kind === '왕복' ? 'round' : kind === '편도' ? 'oneway' : undefined;
    if (!id || !from || !to || !airline || !trip) continue;
    groups.push({ id, deal: {
      source: 'ybtour', airline, from, to, trip, notes: ['결제 후 환불과 일정 변경이 안 돼요', '사전 좌석 지정과 마일리지 적립이 안 돼요'],
      url: `${SOURCES.ybtour.home}&${new URLSearchParams({ efcBannerCode: tab, efcCityCode: to })}`,
    } });
  }
  return groups;
}

/** 날짜 하나의 표. home은 한국에 도착하는 날이고, ask는 비행 시각을 물을 때 보낼 값이에요. */
export interface Dated { deal: Deal; home?: string; ask: Record<string, string> }

export function parseYbtourDates(html: string, { id, deal }: Group, collectedAt: string): Dated[] {
  return html.split('<li class="li_').slice(1).flatMap((row): Dated[] => {
    const depart = isoDate(attr(row, 'dd')), home = isoDate(attr(row, 'rd')), seats = Number(attr(row, 'rs'));
    const price = Number(row.match(/totalFare">\s*([\d,]+)\s*원/)?.[1].replaceAll(',', '')), seq = hidden(row, 'inmSeqId');
    if (!depart || !seq || !(price > 0) || !(seats > 0)) return [];
    return [{
      deal: { ...deal, id: `ybtour-${id}-${seq}`, departFrom: depart, departTo: depart, price, seats, collectedAt }, home,
      ask: { inmInhId: id, inmSeqId: seq, inmInpId: hidden(row, 'inpId'), inmDepDate: hidden(row, 'depDate'), bookingCls: hidden(row, 'bookingCls'), skdLoc: '1', skdSeq: '1', remainingSeat: attr(row, 'rs')!, viewType: '' },
    }];
  });
}

/** 첫 날짜의 비행 시각을 묶음 전체에 담아요. 한 묶음은 날짜가 달라도 같은 편이라 시각이 같아요(2026-12-25 확인). */
export function addTimes(dates: Dated[], html: string): Deal[] {
  let day = dates[0].deal.departFrom;
  // 화면을 그리는 스크립트가 글자를 토막 내서 이어 붙여요. 날짜에는 해가 없어서 앞선 날의 뒤로 읽어요.
  const [go = [], come = []] = html.replaceAll("'+'", '').split('>귀국<').map((part) => [...part.matchAll(/>(\d\d)\/(\d\d)\([^)]*\) (\d\d:\d\d)/g)].map(([, m, d, time]) => {
    const iso = `${day.slice(0, 4)}-${m}-${d}`;
    day = iso < day ? `${+day.slice(0, 4) + 1}${iso.slice(4)}` : iso;
    return { day, time };
  }));
  const read = (l: typeof go) => (l.length ? leg(l[0].day, l[0].time, l.at(-1)!.day, l.at(-1)!.time) : undefined);
  // 목록에는 한국에 도착하는 날이 적혀 있어요. 다른 판매처처럼 현지에서 떠나는 날로 바꿔요.
  const late = come.length && dates[0].home ? diffDays(come[0].day, dates[0].home) : undefined;
  return dates.map(({ deal, home }) => ({
    ...deal, stayDays: deal.trip === 'round' && home && late !== undefined ? diffDays(deal.departFrom, home) + 1 - late : undefined,
    out: read(go), back: read(come), direct: go.length ? go.length === 2 && come.length <= 2 : undefined,
  }));
}

const get = async (page: string, p: Record<string, string>) => (await politeFetch(`${SITE}/${page}.lts?${new URLSearchParams(p)}`)).text();
const askDates = (inhId: string) => get('findListDscInvSkdFare', { inhId, loc: '1', depDate: '' });

/** 그 묶음의 날짜 목록만 다시 물어요. 비행 시각은 전에 읽은 것을 그대로 써요. */
export async function checkYbtour(d: Deal): Promise<Deal | null | undefined> {
  const id = d.id.slice('ybtour-'.length, d.id.lastIndexOf('-'));
  const list = parseYbtourDates(await askDates(id), { id, deal: d }, new Date().toISOString());
  return list.find((x) => x.deal.id === d.id)?.deal ?? (list.length ? null : undefined);
}

export async function collectYbtour(): Promise<Deal[]> {
  const list = (svcTpCode: 'CITY' | 'FARE', efcBannerCode: string, city = '') =>
    get('findDiscountAir', { isViewBfm: 'N', svcTpCode, efcTpCode: 'INV', efcCode: 'INV', efcBannerCode, sortDir: 'ASC', efcCodeList: 'INV', onePageCnt: '', ...(city && { efcCityCode: city }) });
  const groups = new Map<string, Group>();
  for (const tab of TABS) {
    const cities = [...(await list('CITY', tab)).matchAll(/id="cityCode_([A-Z]{3})"/g)].map((m) => m[1]);
    for (const city of new Set(cities)) for (const g of parseYbtour(await list('FARE', tab, city), tab)) groups.set(g.id, g);
  }
  const { found } = await askAll([...groups.values()], async (g) => {
    const dates = parseYbtourDates(await askDates(g.id), g, new Date().toISOString());
    return dates.length ? addTimes(dates, await get('findDscInvSkdDetail', dates[0].ask)) : [];
  });
  return found.flat();
}
