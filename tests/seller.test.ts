import test from 'node:test';
import assert from 'node:assert/strict';
import { compareLinks } from '../shared/search.ts';
import { sellerLink } from '../shared/seller.ts';
import type { Deal, SourceId } from '../shared/types.ts';

/** 2027-01-01에 모은 실제 표의 주소 */
const LINKS: [SourceId, Deal['trip'], string][] = [
  ['myrealtrip', 'round', 'https://air-web.myrealtrip.com/results?trip=A.PUS.A.TPE.2027-01-07%2FA.TPE.A.PUS.2027-01-10&adult=1&cabins=ECONOMY&tripType=ROUND_TRIP&airlines=ZE&utm_source=mcp-servers&utm_medium=ai'],
  ['jejudotcom', 'round', 'https://www.jeju.com/item/air_list.html?agt=jeju&flight_type=2&flight_scity=GMP&flight_ecity=CJU&flight_sdate=2027-01-02&flight_edate=2027-01-03&boarding_adult=1&boarding_junior=0&boarding_baby=0'],
  ['jejudotcom', 'oneway', 'https://www.jeju.com/item/air_list.html?agt=jeju&flight_type=1&flight_scity=CJU&flight_ecity=GMP&flight_sdate=2027-01-02&boarding_adult=1&boarding_junior=0&boarding_baby=0'],
  ['jejuair', 'round', 'https://www.jejuair.net/ko/ibe/booking/Availability.do?tripType=R&depStn=PUS&arrStn=TAG&depDate=2027-01-02&arrDate=2027-01-08'],
  ['jejuair', 'oneway', 'https://www.jejuair.net/ko/ibe/booking/Availability.do?tripType=O&depStn=PUS&arrStn=SIN&depDate=2027-01-15'],
  ['kiwi', 'round', 'https://kiwi.com/u/q4wnz35rmm'],
  ['ttang', 'round', 'https://www.ttang.com/ttangair/search/ttang/list.do?arr0=TPE&dep0=PUS&srhCar=LJ&srhDepDate=2027.01.27'],
  ['ybtour', 'round', 'https://fly.ybtour.co.kr/booking/findDiscountAir.lts?efcTpCode=INV&efcCode=INV&efcBannerCode=J1&efcCityCode=FUK'],
  ['hanatour', 'round', 'https://www.hanatour.com/trp/air/CHPC0AIR0233M200?cityTabCd=JP&cityId=KOJ&depPlcCd=PUS&depDt=20270109&arrDt=20270109&mktAlCd=7C'],
  ['onlinetour', 'round', 'https://www.onlinetour.co.kr/flight/w/international/dcair/dcairList?TabGubun=AS&nowYear=2027&nowMonth=01&nowDay=31&SelectedCityCd=KLO&airSect=ICN'],
];
const PEOPLE = ['adult', 'child', 'infant', 'boarding_adult', 'boarding_junior', 'boarding_baby'];
const of = (url: string) => new URL(url).searchParams;
/** 인원 말고 노선, 날짜, 항공사처럼 그대로여야 하는 것 */
const rest = (url: string) => [new URL(url).origin + new URL(url).pathname, ...[...of(url)].filter(([k]) => !PEOPLE.includes(k)).map(String)];

test('판매처 링크는 1, 2, 4명과 아이가 있을 때 모두 지금 인원으로 열리고, 노선과 날짜는 그대로다', () => {
  for (const [source, trip, url] of LINKS) for (const [adult, child, infant] of [[1, 0, 0], [2, 0, 0], [4, 0, 0], [2, 1, 1]]) {
    const at = `${source} ${trip} ${adult}-${child}-${infant}`, link = sellerLink({ source, url }, { adult, child, infant }), p = of(link.url);
    assert.deepEqual(rest(link.url), rest(url), at);
    const said = source === 'myrealtrip' ? [p.get('adult'), p.get('child') ?? '0', p.get('infant') ?? '0'] : source === 'jejudotcom' ? ['adult', 'junior', 'baby'].map((k) => p.get(`boarding_${k}`)) : undefined;
    if (said) assert.deepEqual([said, link.again], [[adult, child, infant].map(String), false], at);
    // 인원을 못 싣는 곳은 혼자일 때만 그대로 쓸 수 있고, 여럿이면 다시 골라야 한다고 알려요.
    else assert.deepEqual([link.url, link.again], [url, adult + child + infant > 1], at);
  }
});
test('아이가 없으면 마이리얼트립 주소에 빈 칸을 남기지 않는다', () => {
  const [, , url] = LINKS[0];
  assert.deepEqual(['child', 'infant'].map((k) => of(sellerLink({ source: 'myrealtrip', url }, { adult: 2, child: 0, infant: 0 }).url).has(k)), [false, false]);
});
test('비교 링크의 마이리얼트립도 아이까지 지금 인원으로 열린다', () => {
  const at = (q: { adult: number; child: number; infant: number }) => of(compareLinks({ from: 'PUS', to: 'TPE', depart: '2027-01-07', ret: '2027-01-10' }, q).find((l) => l.name === '마이리얼트립')!.url);
  assert.deepEqual(['adult', 'child', 'infant'].map((k) => at({ adult: 2, child: 1, infant: 1 }).get(k)), ['2', '1', '1']);
  assert.deepEqual(['adult', 'child', 'infant'].map((k) => at({ adult: 2, child: 0, infant: 0 }).get(k)), ['2', null, null]);
});
