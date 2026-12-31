import { randomUUID } from 'node:crypto';
import type { Deal } from '../../shared/types.ts';
import { addDays, diffDays, todayKST } from '../../shared/dates.ts';
import { SOURCES } from '../../shared/sources.ts';
import { politeFetch } from '../fetch.ts';
import { airlineName } from './airline.ts';
import { isoDate, leg } from './html.ts';

const API = 'https://gw.hanatour.com/air-search/air/api/service/sch/cbc/schAirApi/inventory/schAirFar/v1.00?_siteId=hanatour';
/** 공동구매 항공권 화면의 지역 탭: 일본, 동남아, 중국, 대양주, 그 외 */
const MARKETS = ['JP', 'SEA', 'CN', 'OCE', 'ETC'];
/** 화면에서 한 번에 고를 수 있는 기간이 열흘이라 90일을 아홉 번에 나눠 물어요. */
const SPAN = 10, DAYS = 90;

interface Itinerary {
  depAptCode: string; arrAptCode: string; depDate: string; depTime: string; arrDate: string; arrTime: string;
  fltLst: { mktAlCd: string; mktAlNm: string; availCnt: number }[];
}
interface Fare {
  fareId: string; itnrLst: Itinerary[]; /** 출발 확정 */ depFixYn: 'Y' | 'N'; /** 최소 출발 인원. 한 번에 예약해야 하는 인원이 아니에요. */ minDepNop?: number;
  dtcmAdtDcAplSaleAmt: number; adtQchrgAmt: number; adtFuelExchgAmt: number; adtTaxAmt: number; dtcmAdtIsueFeeAmt: number;
}

export function parseHanatour(json: { data?: { farLst?: Fare[] | null } }, market: string, collectedAt: string): Deal[] {
  const deals: Deal[] = [];
  for (const f of json.data?.farLst ?? []) {
    const confirmed = f.depFixYn === 'Y';
    const [go, back] = f.itnrLst ?? [], first = go?.fltLst?.[0];
    const depart = isoDate(go?.depDate), ret = isoDate(back?.depDate), airline = airlineName(first?.mktAlNm);
    const seats = Math.min(...(f.itnrLst ?? []).flatMap((i) => i.fltLst).map((x) => x.availCnt));
    // 화면에 나오는 1인 총액과 같은 계산이에요. adtTamt 값은 화면 가격과 달라요.
    const price = f.dtcmAdtDcAplSaleAmt + f.adtQchrgAmt + f.adtFuelExchgAmt + f.adtTaxAmt + f.dtcmAdtIsueFeeAmt;
    if (!first || !depart || !airline || !(seats > 0) || !(price > 0) || (back && !ret)) continue;
    const from = go.depAptCode, to = go.arrAptCode, day = go.depDate;
    const link = new URLSearchParams({ cityTabCd: market, cityId: to, depPlcCd: from, depDt: day, arrDt: day, mktAlCd: first.mktAlCd });
    deals.push({
      // 무작위 글자는 압축이 안 돼서 앞 12자리만 써요. 표가 만 개여도 겹칠 일이 거의 없어요.
      id: `hanatour-${f.fareId.slice(0, 13)}`, source: 'hanatour', airline, from, to, departFrom: depart, departTo: depart,
      trip: ret ? 'round' : 'oneway', stayDays: ret ? diffDays(depart, ret) + 1 : undefined, out: leg(go.depDate, go.depTime, go.arrDate, go.arrTime),
      back: back && leg(back.depDate, back.depTime, back.arrDate, back.arrTime), direct: f.itnrLst.every((i) => i.fltLst.length === 1),
      price, seats, confirmed,
      notes: [...(confirmed ? [] : ['인원이 모여 출발이 확정된 뒤에 결제할 수 있어요', ...((f.minDepNop ?? 0) > 1 ? [`최소 출발 인원은 ${f.minDepNop}명이에요`] : [])]),
        '환불과 일정 변경 조건은 하나투어에서 확인해야 해요'],
      url: `${SOURCES.hanatour.home}?${link}`, collectedAt,
    });
  }
  return deals;
}

async function ask(marketCd: string, day: string, range: number) {
  const body = JSON.stringify({
    header: { guId: randomUUID() }, bizCom: { memcSiteCd: 'C00002S001', saleChnlCd: 'DPC', resPathCd: 'DCP', langCode: 'ko-KR' },
    systemTypeCd: 'A', firstDepDt: day.replaceAll('-', ''), depRangeDays: range, depAptCd: null, marketCd, seatGradCd: 'Y',
    psngrCntLst: [{ header: null, ageDvCd: 'A', psngrCnt: 1 }],
  });
  const res = await politeFetch(API, { method: 'POST', body, headers: { 'content-type': 'application/json', prgmId: 'CHPC0AIR0233M200' } });
  return parseHanatour(await res.json(), marketCd, new Date().toISOString());
}

export async function collectHanatour(): Promise<Deal[]> {
  const out: Deal[] = [], today = todayKST();
  for (const marketCd of MARKETS) {
    for (let d = 0; d < DAYS; d += SPAN) out.push(...await ask(marketCd, addDays(today, d), SPAN - 1));
  }
  return out;
}

/** 그 지역의 그날 표만 다시 물어요. 목록이 왔는데 없으면 마감(null), 목록이 비면 알 수 없어요(undefined). */
export async function checkHanatour(d: Deal): Promise<Deal | null | undefined> {
  const list = await ask(new URL(d.url).searchParams.get('cityTabCd')!, d.departFrom, 0);
  return list.find((x) => x.id === d.id) ?? (list.length ? null : undefined);
}
