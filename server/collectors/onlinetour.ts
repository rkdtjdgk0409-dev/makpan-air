import type { Deal } from '../../shared/types.ts';
import { diffDays, todayKST } from '../../shared/dates.ts';
import { SOURCES } from '../../shared/sources.ts';
import { politeFetch } from '../fetch.ts';
import { airlineName } from './airline.ts';
import { isoDate, leg } from './html.ts';

const API = 'https://api.onlinetour.co.kr/v2/flight/international/dcair/list';
/** 땡처리 항공권 화면의 지역 탭: 동남아, 중국, 일본, 유럽, 남태평양, 미주, 괌·사이판 */
const TABS = ['AS', 'CH', 'JA', 'EU', 'HN', 'US', 'GS'];
const MONTHS = 4;

/** 값이 모두 글자로 와요. dep_은 가는 편, arr_은 오는 편이고 start와 end는 그 편의 출발과 도착이에요. */
type Row = Record<string, string | undefined>;

export function parseOnlinetour(json: { data?: { list?: Row[] | null } | null }, tab: string, collectedAt: string): Deal[] {
  const deals: Deal[] = [];
  for (const r of json.data?.list ?? []) {
    const from = r.start_city_code, to = r.start_city_code2, day = r.dep_start_date;
    const depart = isoDate(day), ret = r.arr_pyun ? isoDate(r.arr_start_date) : undefined;
    const price = Number(r.adult_price), seats = Number(r.res_cnt), airline = airlineName(r.transport_detail_name);
    // '00'이 예약 가능이고, 나머지는 대기와 마감이에요.
    if (r.event_status_code !== '00' || !(seats > 0) || !(price > 0) || !from || !to || !day || !depart || !airline || (r.arr_pyun && !ret)) continue;
    // 날짜 앞에 0을 붙이면 사이트가 0을 한 번 더 붙여서 못 찾아요.
    const link = new URLSearchParams({ TabGubun: tab, nowYear: day.slice(0, 4), nowMonth: day.slice(4, 6), nowDay: String(+day.slice(6)), SelectedCityCd: to, airSect: from });
    deals.push({
      id: `onlinetour-${r.event_code}`, source: 'onlinetour', airline, from, to, departFrom: depart, departTo: depart, trip: ret ? 'round' : 'oneway',
      stayDays: ret ? diffDays(depart, ret) + 1 : undefined, out: leg(day, r.dep_start_time, r.dep_end_date, r.dep_end_time),
      back: ret ? leg(r.arr_start_date, r.arr_start_time, r.arr_end_date, r.arr_end_time) : undefined,
      direct: r.start_multy_way_cnt === '0' && (!ret || r.end_multy_way_cnt === '0'), price, seats,
      notes: ['여행사가 좌석을 확인한 뒤에 예약이 확정돼요', '환불과 일정 변경 조건은 온라인투어에서 확인해야 해요'],
      url: `${SOURCES.onlinetour.home}?${link}`, collectedAt,
    });
  }
  return deals;
}

async function ask(tab: string, from: string, to: string, month: string, size: number) {
  const p = new URLSearchParams({ transportStartCity: from, transportEndCity: to, eventStartMonth: month, areaCode: tab, order: 'LOW', pageNo: '1', pageSize: String(size), pageYn: 'Y', useYn: 'N' });
  return (await politeFetch(`${API}?${p}`)).json() as Promise<{ data?: { list?: unknown[] | null } | null }>;
}

export async function collectOnlinetour(): Promise<Deal[]> {
  const out: Deal[] = [], [y, m] = todayKST().split('-').map(Number);
  for (const tab of TABS) {
    const html = await (await politeFetch(`${SOURCES.onlinetour.home}?TabGubun=${tab}&SelectedCityCd=`)).text();
    for (const [, to, from] of html.matchAll(/goSelectedCity\('([A-Z]{3})','\d*','([A-Z]{3})'\)/g)) {
      for (let i = 0; i < MONTHS; i++) {
        const month = new Date(Date.UTC(y, m - 1 + i)).toISOString().slice(0, 7).replace('-', '');
        // shortcut: 도시마다 한 달에 싼 순서로 20개까지만 줘요. 더 필요하면 searchStartDate로 하루씩 물어야 해요.
        out.push(...parseOnlinetour(await ask(tab, from, to, month, 20) as Parameters<typeof parseOnlinetour>[0], tab, new Date().toISOString()));
      }
    }
  }
  return out;
}

/** 그 노선의 그 달을 다시 물어요. 목록을 다 받았는데 없으면 마감(null)이고, 다 못 받았거나 비면 알 수 없어요. */
export async function checkOnlinetour(d: Deal): Promise<Deal | null | undefined> {
  const tab = new URL(d.url).searchParams.get('TabGubun')!, size = 200;
  const json = await ask(tab, d.from, d.to, d.departFrom.slice(0, 7).replace('-', ''), size);
  const found = parseOnlinetour(json as Parameters<typeof parseOnlinetour>[0], tab, new Date().toISOString()).find((x) => x.id === d.id);
  const all = json.data?.list?.length;
  return found ?? (all && all < size ? null : undefined);
}
