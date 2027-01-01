import test from 'node:test';
import assert from 'node:assert/strict';
import { compareLinks, compareReturn, overview, regularTrip, search, searchAll, tradeoffs } from '../shared/search.ts';
import { parseQuery, toParams } from '../shared/query.ts';
import { quickAsks } from '../shared/quick.ts';
import type { Deal, Query } from '../shared/types.ts';

const today = '2026-12-23';
const deal = (o: Partial<Deal> = {}): Deal => ({
  id: 'a', source: 'ttang', airline: '진에어', from: 'ICN', to: 'HAN', departFrom: '2027-01-02', departTo: '2027-01-02',
  trip: 'round', stayDays: 4, price: 200000, direct: true, url: 'https://example.com', collectedAt: '2026-12-23T00:00:00Z', ...o,
});
const q = (o: Partial<Query> = {}): Query => ({
  trip: 'round', from: 'SEL', to: 'HAN', start: '2027-01-02', end: '2027-01-05', dateMode: 'exact', adult: 1, child: 0, infant: 0, directOnly: false, sureOnly: false, bulkOnly: false, cheaperOnly: false, ...o,
});
const n = (d: Deal, x: Query) => search([d], x, today).length;

test('정확한 날짜: 가는 날과 오는 날이 모두 맞아야 한다', () => {
  assert.equal(n(deal(), q()), 1);
  assert.equal(n(deal(), q({ end: '2027-01-06' })), 0);
  assert.equal(n(deal({ stayDays: 3 }), q()), 0);
});
test('기간 안에서: 귀국일까지 기간 안에 들어와야 한다', () => {
  assert.equal(n(deal(), q({ dateMode: 'within', start: '2027-01-01', end: '2027-01-05' })), 1);
  assert.equal(n(deal(), q({ dateMode: 'within', start: '2027-01-01', end: '2027-01-04' })), 0);
});
test('출발 기간이 있는 표는 조건에 맞는 첫 날짜를 고른다', () => {
  const [h] = search([deal({ departFrom: '2026-12-01', departTo: '2027-02-01' })], q({ dateMode: 'within', start: '2026-12-01', end: '2027-01-30' }), today);
  assert.equal(h.depart, today);
  assert.equal(h.ret, '2026-12-26');
});
test('이미 떠난 표는 나오지 않는다', () => {
  assert.equal(n(deal({ departFrom: '2026-12-20', departTo: '2026-12-22' }), q({ dateMode: 'within', start: '2026-12-01', end: '2027-01-30' })), 0);
});
test('출발지, 지역, 어디든지', () => {
  assert.equal(n(deal(), q({ to: 'region:동남아' })), 1);
  assert.equal(n(deal(), q({ to: 'region:일본' })), 0);
  assert.equal(n(deal(), q({ to: '', from: '' })), 1);
  assert.equal(n(deal({ from: 'PUS' }), q()), 0);
});
test('좌석은 성인과 소아 수만큼 필요하고 유아는 세지 않는다', () => {
  assert.equal(n(deal({ seats: 2 }), q({ adult: 2, infant: 1 })), 1);
  assert.equal(n(deal({ seats: 2 }), q({ adult: 2, child: 1 })), 0);
  assert.equal(n(deal(), q({ adult: 9 })), 1);
});
test('편도와 왕복은 섞이지 않고, 직항 여부를 모르면 직항만 보기에서 빠진다', () => {
  assert.equal(n(deal({ trip: 'oneway', stayDays: undefined }), q()), 0);
  assert.equal(n(deal({ trip: 'oneway', stayDays: undefined }), q({ trip: 'oneway' })), 1);
  assert.equal(n(deal({ direct: undefined }), q({ directOnly: true })), 0);
});
test('출발 미확정 제외는 출발이 정해지지 않았다고 알려진 표만 뺀다', () => {
  assert.deepEqual([undefined, true, false].map((confirmed) => n(deal({ confirmed }), q({ sureOnly: true }))), [1, 1, 0]);
  assert.equal(n(deal({ confirmed: false }), q()), 1);
});
test('감수할 점은 아는 사실에서만 만든다', () => {
  const [h] = search([deal({ stayDays: 3, out: { dep: '21:10' }, back: { dep: '02:30' } })], q({ end: '2027-01-04' }), '2026-12-30');
  assert.deepEqual(tradeoffs(h, '2026-12-30'), ['3일 뒤 출발', '밤 출발', '심야 귀국', '짧은 일정']);
  const [m] = search([deal()], q(), today);
  assert.deepEqual(tradeoffs(m, today), []);
  assert.deepEqual(tradeoffs({ ...m, confirmed: false }, today), ['출발 미확정']);
  assert.deepEqual(tradeoffs({ ...m, to: 'CJU', back: { dep: '22:10' } }, today), ['심야 복귀']);
});
test('비교 링크에 검색 조건이 들어간다', () => {
  const l = compareLinks({ from: 'ICN', to: 'HAN', depart: '2027-01-02', ret: '2027-01-05' }, { adult: 2, child: 0, infant: 0 });
  assert.equal(l[0].url, 'https://flight.naver.com/flights/international/ICN:airport-HAN:airport-20270102/HAN:airport-ICN:airport-20270105?adult=2&fareType=Y');
  assert.equal(l[1].url, 'https://www.skyscanner.co.kr/transport/flights/icn/han/270102/270105/?adultsv2=2');
  assert.equal(l[2].url, 'https://www.kayak.co.kr/flights/ICN-HAN/2027-01-02/2027-01-05/2adults');
  assert.equal(l[4].url, 'https://air-web.myrealtrip.com/results?trip=A.ICN.A.HAN.2027-01-02%2FA.HAN.A.ICN.2027-01-05&adult=2&cabins=ECONOMY&tripType=ROUND_TRIP');
});
test('귀국일을 모르는 표는 화면에 견준 일정과 같은 날짜로 비교 링크를 연다', () => {
  const usual = { price: 1, airline: '진에어', depart: '2027-01-02', ret: '2027-01-04' }, [hit] = search([deal({ stayDays: undefined, usual })], q({ dateMode: 'within', start: today, end: '2027-01-22' }), today);
  const ret = (o: Partial<typeof hit>, end: string, dateMode: Query['dateMode'] = 'within') => compareReturn({ ...hit, ...o }, { dateMode, end });
  assert.deepEqual([ret({}, '2027-01-22'), ret({}, '2027-01-05', 'exact'), ret({ usual: undefined }, '2027-01-22'), ret({ ret: '2027-01-09' }, '2027-01-22')], ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-09']);
});
test('트립닷컴은 도시 코드로 찾고, 국내선은 네이버 국제선 주소로 보내지 않는다', () => {
  const at = (h: Parameters<typeof compareLinks>[0]) => compareLinks(h, { adult: 1, child: 0, infant: 0 });
  assert.equal(at({ from: 'ICN', to: 'NRT', depart: '2027-01-02', ret: '2027-01-05' }).find((l) => l.name === '트립닷컴')?.url,
    'https://kr.trip.com/flights/showfarefirst?dcity=sel&acity=tyo&dairport=icn&aairport=nrt&ddate=2027-01-02&rdate=2027-01-05&triptype=rt&class=y&quantity=1&locale=ko-KR&curr=KRW');
  assert.deepEqual(at({ from: 'GMP', to: 'CJU', depart: '2027-01-02' }).filter((l) => l.sameTrip).map((l) => l.name), ['스카이스캐너', '카약', '트립닷컴']);
  assert.equal(regularTrip(q({ dateMode: 'within', start: today, end: '2027-01-22' }), 'CJU', today).from, 'GMP');
});
test('땡처리만 보면 일반 항공권이 빠진다', () => {
  assert.deepEqual([false, true].map((bulkOnly) => n(deal({ source: 'jejuair' }), q({ bulkOnly }))), [1, 0]);
  assert.equal(n(deal(), q({ bulkOnly: true })), 1);
  const usual = (price: number) => deal({ usual: { price, airline: '진에어', depart: '2027-01-02', ret: '2027-01-05' } });
  assert.deepEqual([deal(), usual(1), usual(1e7)].map((d) => n(d, q({ cheaperOnly: true }))), [0, 0, 1]);
});
test('표가 없는 도시의 일반 항공권 일정은 고른 기간을 벗어나지 않는다', () => {
  const trip = (o: Partial<Query>, to = 'CDG') => Object.values(regularTrip(q({ dateMode: 'within', start: today, end: '2027-01-22', ...o }), to, today));
  assert.deepEqual(trip({}), ['ICN', 'CDG', '2026-12-30', '2027-01-06']);
  assert.deepEqual(trip({ from: 'PUS' }, 'PVG'), ['PUS', 'PVG', '2026-12-30', '2027-01-03']);
  assert.deepEqual(trip({ end: '2027-01-02' }), ['ICN', 'CDG', '2026-12-26', '2027-01-02']);
  assert.deepEqual(trip({ end: '2026-12-25' }), ['ICN', 'CDG', '2026-12-23', '2026-12-25']);
  assert.deepEqual(trip({ trip: 'oneway', from: '' }), ['ICN', 'CDG', '2026-12-30', undefined]);
  assert.deepEqual(trip({ dateMode: 'exact', start: '2027-01-02', end: '2027-01-05' }), ['ICN', 'CDG', '2027-01-02', '2027-01-05']);
});
test('일수를 모르는 왕복은 가는 날로 찾고 귀국일은 비워 둔다', () => {
  const [h] = search([deal({ stayDays: undefined, departTo: '2027-01-10' })], q({ start: '2027-01-04', end: '2027-01-08' }), today);
  assert.equal(h.depart, '2027-01-04');
  assert.equal(h.ret, undefined);
  assert.deepEqual(tradeoffs(h, today), ['귀국일 확인 필요']);
});
test('최소 예약 인원보다 적으면 나오지 않는다', () => {
  assert.equal(n(deal({ minPeople: 2 }), q()), 0);
  assert.equal(n(deal({ minPeople: 2 }), q({ adult: 1, child: 1 })), 1);
});

/** 한 달 안에서 찾는 조건 */
const month = (o: Partial<Query> = {}) => q({ to: '', dateMode: 'within', start: today, end: '2027-01-22', ...o });
const fly = (arr: string, arrDayOffset?: number): Partial<Deal> => ({ out: { dep: '21:30', arr: '23:50' }, back: { dep: '18:00', arr, arrDayOffset } });
test('돌아오는 날 몇 시까지 도착하는지 정하면 더 늦게 내리거나 자정을 넘기는 표가 빠지고, 조건은 주소에 남는다', () => {
  const l = [deal({ id: '낮', ...fly('17:40') }), deal({ id: '저녁', ...fly('20:30') }), deal({ id: '밤', ...fly('23:00') }), deal({ id: '자정 넘어', ...fly('00:30', 1) }), deal({ id: '새벽', ...fly('05:50') }), deal({ id: '모름' })];
  const ids = (by?: string) => search(l, month({ by }), today).map((h) => h.id);
  assert.deepEqual([ids('18:00'), ids('21:00'), ids('23:00'), ids().length], [['낮', '새벽'], ['낮', '저녁', '새벽'], ['낮', '저녁', '밤', '새벽'], 6]);
  assert.deepEqual([parseQuery(toParams(month({ by: '21:00' })))?.by, parseQuery(new URLSearchParams(`${toParams(month())}&by=25:00`)), toParams(month({ by: undefined })).has('by')], ['21:00', undefined, false]);
});
test('연차나 귀국 시각 조건에서 비행 시각을 몰라 뺀 표는 따로 돌려준다', () => {
  const l = [deal({ id: '맞음', ...fly('05:50') }), deal({ id: '연차 많음', stayDays: 9, ...fly('05:50') }), deal({ id: '시각 모름' }), deal({ id: '시각 모르고 자리 없음', seats: 1 }), deal({ id: '가는 시각만 앎', out: { dep: '21:30' } })];
  const at = (o: Partial<Query>) => { const { hits, untimed } = searchAll(l, month({ adult: 2, ...o }), today); return [hits.map((h) => h.id), untimed.map((h) => h.id)]; };
  assert.deepEqual(at({ leave: 2 }), [['맞음'], ['시각 모름', '가는 시각만 앎']]);
  assert.deepEqual(at({ by: '18:00' }), [['맞음', '연차 많음'], ['시각 모름', '가는 시각만 앎']]);
  assert.deepEqual(at({}), [['맞음', '연차 많음', '시각 모름', '가는 시각만 앎'], []]);
});
test('편도를 찾을 때는 골라 뒀던 연차와 귀국 시각을 따지지 않는다', () => {
  assert.equal(n(deal({ trip: 'oneway', stayDays: undefined }), month({ trip: 'oneway', leave: 0, by: '18:00' })), 1);
});
test('첫 화면 요약은 땡처리와 일반 항공권으로 갈 수 있는 도시를 따로 세고, 땡처리만 골라도 일반 항공권이 몇 곳인지 안다', () => {
  const normal = (o: Partial<Deal>) => deal({ source: 'kiwi', ...o });
  const l = [deal({ to: 'HAN', price: 300000 }), normal({ to: 'HAN', price: 250000 }), normal({ to: 'KIX', price: 200000 }), deal({ to: 'GUM', price: 500000, usual: { price: 9e5, airline: '진에어', depart: '2027-01-02', ret: '2027-01-05' } }), deal({ to: 'GUM', price: 450000, ...fly('05:50') })];
  const at = (o: Partial<Query> = {}) => { const v = overview(l, month({ to: 'city:다낭', ...o }), today, []); return [v.cities, v.bulk, v.normal].map((c) => c.map((x) => [x.city, x.price, x.bulk])); };
  // 도시마다 가장 싼 표가 대표예요. 하노이는 일반 항공권이 더 싸요.
  assert.deepEqual(at(), [[['오사카', 200000, false], ['하노이', 250000, true], ['괌', 450000, true]], [['하노이', 300000, true], ['괌', 450000, true]], [['오사카', 200000, false], ['하노이', 250000, false]]]);
  assert.deepEqual(at({ bulkOnly: true }), [[['하노이', 300000, true], ['괌', 450000, true]], [['하노이', 300000, true], ['괌', 450000, true]], [['오사카', 200000, false], ['하노이', 250000, false]]]);
  assert.deepEqual(at({ cheaperOnly: true })[0], [['괌', 500000, true]]);
  const rest = overview(l, month({ leave: 2 }), today, []);
  assert.deepEqual([rest.cities.map((c) => c.city), rest.untimed], [['괌'], [200000, 250000, 300000, 500000]]);
});
test('첫 화면의 바로 가기는 고른 출발지와 인원을 그대로 두고, 눌렀을 때 나올 도시 수를 미리 센다', () => {
  const asks = quickAsks(month({ adult: 2, to: 'city:다낭' }), today);
  assert.deepEqual(asks.map((a) => [a.name, a.q.from, a.q.to, a.q.adult, a.q.start, a.q.end, a.q.leave, a.max]), [
    ['다음 주말', 'SEL', '', 2, '2027-01-01', '2027-01-04', undefined, 0], ['연차 0일', 'SEL', '', 2, today, '2027-01-22', 0, 0], ['20만원 이하', 'SEL', '', 2, today, '2027-01-22', undefined, 200000],
  ]);
  const weekend = { departFrom: '2027-01-01', departTo: '2027-01-01', stayDays: 3, out: { dep: '21:30' }, back: { dep: '18:00', arr: '22:00' } };
  const l = [deal({ to: 'KIX', price: 300000, ...weekend }), deal({ to: 'GUM', price: 200000 }), deal({ to: 'HAN', price: 190000, seats: 1 })];
  assert.deepEqual(overview(l, month({ adult: 2 }), today, []).quick, [1, 1, 1]);
  // 편도에는 연차가 없어요.
  assert.deepEqual(quickAsks(month({ trip: 'oneway' }), today).map((a) => a.name), ['다음 주말', '20만원 이하']);
});
