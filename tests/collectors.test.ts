import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseHanatour } from '../server/collectors/hanatour.ts';
import { keepRound, parseCalendar, parseJejuair } from '../server/collectors/jejuair.ts';
import { parseJeju } from '../server/collectors/jejudotcom.ts';
import { parseKiwi } from '../server/collectors/kiwi.ts';
import { cheapDays, parseMyrealtrip } from '../server/collectors/myrealtrip.ts';
import { parseOnlinetour } from '../server/collectors/onlinetour.ts';
import { parseTtang, parseTtangDates } from '../server/collectors/ttang.ts';
import { addTimes, parseYbtour, parseYbtourDates } from '../server/collectors/ybtour.ts';
import { airlineName } from '../server/collectors/airline.ts';
import { withUsual, type Fares } from '../server/fares.ts';
import { dropCopies } from '../server/store.ts';
import type { Deal } from '../shared/types.ts';

const read = (n: string, ext = 'html') => readFileSync(new URL(`fixtures/${n}.${ext}`, import.meta.url), 'utf8');

test('땡처리닷컴은 묶음마다 날짜별 가격과 남은 좌석을 읽는다', () => {
  const [g, h] = parseTtang(read('ttang'));
  assert.deepEqual([g.master, g.kind, g.deal.airline, g.deal.from, g.deal.to, g.deal.trip, g.deal.direct, h.deal.airline], ['TW0055ICNPQC-G5', 'VV', '트리니티항공', 'ICN', 'PQC', 'round', true, '이스타항공']);
  assert.deepEqual(g.people, [{ min: 1, first: '2027-01-03', last: '2027-01-10' }]);
  const one = { min: 1, first: '2027-01-08', last: '2027-01-15' }, two = { min: 2, first: '2027-02-05', last: '2027-03-24' };
  const dates = (people: typeof g.people) => parseTtangDates(read('ttang-dates'), { ...g, master: 'ICN-PQC-RT-1-5D-TW', people }, 'now');
  // 3월 5일은 두 번 나오지만 표는 하나만 만들어요.
  assert.deepEqual(dates([one, two]).map((d) => [d.id, d.departFrom, d.departTo, d.stayDays, d.price, d.priceIsFrom, d.seats, d.minPeople]), [
    ['ttang-ICN-PQC-RT-1-5D-TW-2027-01-08', '2027-01-08', '2027-01-08', 5, 399000, undefined, 1, undefined],
    ['ttang-ICN-PQC-RT-1-5D-TW-2027-03-05', '2027-03-05', '2027-03-05', 5, 565600, undefined, 4, 2]]);
  assert.equal(dates([one])[0].url, 'https://www.ttang.com/ttangair/search/ttang/list.do?arr0=PQC&dep0=ICN&srhCar=TW&srhDepDate=2027.01.08');
  // 1월 8일은 한 자리만 남아서 둘부터 파는 줄로는 살 수 없어요. 여러 줄이 겹치는 3월 5일은 살 수 있는 가장 많은 인원을 써요.
  const all = { first: '2027-01-01', last: '2027-03-31' };
  assert.deepEqual(dates([{ ...all, min: 2 }]).map((d) => d.departFrom), ['2027-03-05']);
  assert.deepEqual(dates([1, 2, 4, 6].map((min) => ({ ...all, min }))).map((d) => d.minPeople), [undefined, 4]);
});
test('땡처리닷컴에 올라온 하나투어 표는 하나투어 것만 남긴다', () => {
  const [hana] = parseHanatour(JSON.parse(read('hanatour', 'json')), 'JP', 'now'), copy: Deal = { ...hana, id: 'copy', source: 'ttang', out: undefined, confirmed: undefined };
  const others: Deal[] = [{ ...copy, id: '값이 다름', price: hana.price - 1000 }, { ...copy, id: '날짜가 다름', departFrom: '2027-01-03' }, { ...copy, id: '다른 여행사', source: 'ybtour' }];
  assert.deepEqual(dropCopies([copy, hana, ...others]).map((d) => d.id), [hana.id, ...others.map((d) => d.id)]);
});
test('노랑풍선은 한국에 도착하는 날을 현지에서 떠나는 날로 바꾸고, 비행 시각을 날짜마다 담는다', () => {
  const [g] = parseYbtour(read('ybtour'), 'J1');
  assert.deepEqual([g.id, g.deal.airline, g.deal.from, g.deal.to, g.deal.trip], ['LJ0513PUSFUK-T1', '진에어', 'PUS', 'FUK', 'round']);
  assert.match(g.deal.url, /&efcBannerCode=J1&efcCityCode=FUK$/);
  const dates = parseYbtourDates(read('ybtour-dates'), g, 'now'), l = addTimes(dates, read('ybtour-times'));
  assert.deepEqual(l.map((d) => [d.id, d.departFrom, d.stayDays, d.price, d.seats, d.direct]), [['ybtour-LJ0513PUSFUK-T1-707526', '2027-01-02', 4, 601000, 4, true], ['ybtour-LJ0513PUSFUK-T1-707527', '2027-01-03', 4, 601000, 4, true]]);
  assert.deepEqual([l[1].out, l[1].back], [{ dep: '23:50', arr: '02:55', arrDayOffset: 1 }, { dep: '23:40', arr: '06:00', arrDayOffset: 1 }]);
  const via = addTimes(dates, read('ybtour-times-via'))[0];
  assert.deepEqual([via.direct, via.out?.arr, via.out?.arrDayOffset, via.back?.dep, via.back?.arrDayOffset], [false, '12:40', 1, '15:30', 1]);
  // 해를 넘기는 일정
  const [first] = dates, eve = { ...first, home: '2027-01-02', deal: { ...first.deal, departFrom: '2026-12-30' } };
  assert.equal(addTimes([eve], '<td>12/30(수) 09:00</td><td>12/30(수) 11:00</td><td>귀국</td><td>01/02(토) 12:00</td><td>01/02(토) 14:00</td>')[0].stayDays, 4);
  // 비행 시각을 못 읽으면 귀국일을 지어내지 않아요.
  assert.deepEqual([addTimes(dates, '')[0].stayDays, addTimes(dates, '')[0].direct], [undefined, undefined]);
});
test('하나투어 목록을 읽고, 출발이 확정되지 않은 표를 구분한다', () => {
  const [d, e, f, ...rest] = parseHanatour(JSON.parse(read('hanatour', 'json')), 'JP', 'now');
  assert.deepEqual([d.airline, d.from, d.to, d.departFrom, d.departTo, d.trip, d.stayDays, d.price, d.seats, d.direct, d.confirmed],
    ['제주항공', 'PUS', 'KIX', '2027-01-02', '2027-01-02', 'round', 3, 419900, 1, true, true]);
  assert.deepEqual([d.out?.dep, d.out?.arr, d.back?.dep, d.back?.arr], ['08:20', '09:40', '19:15', '20:40']);
  assert.equal(d.url, 'https://www.hanatour.com/trp/air/CHPC0AIR0233M200?cityTabCd=JP&cityId=KIX&depPlcCd=PUS&depDt=20270102&arrDt=20270102&mktAlCd=7C');
  assert.deepEqual([e, f].map((x) => [x.to, x.price, x.confirmed]), [['KOJ', 357900, false], ['KIX', 391000, false]]);
  assert.deepEqual([d.notes?.length, f.notes?.length, f.notes?.[1], rest], [1, 3, '최소 출발 인원은 2명이에요', []]);
  // 한 명부터면 알려 줄 것이 없어요.
  assert.equal(e.notes?.some((n) => n.startsWith('최소 출발 인원')), false);
});
test('온라인투어에서 예약할 수 있는 표만 읽는다', () => {
  const [d, ...rest] = parseOnlinetour(JSON.parse(read('onlinetour', 'json')), 'AS', 'now');
  assert.deepEqual([d.airline, d.from, d.to, d.departFrom, d.departTo, d.trip, d.stayDays, d.price, d.seats, d.direct, rest],
    ['세부퍼시픽항공', 'ICN', 'CEB', '2027-01-05', '2027-01-05', 'round', 4, 579000, 4, true, []]);
  assert.deepEqual([d.out, d.back?.dep], [{ dep: '21:35', arr: '01:30', arrDayOffset: 1 }, '14:50']);
  assert.match(d.url, /nowYear=2027&nowMonth=01&nowDay=5&SelectedCityCd=CEB&airSect=ICN$/);
});
test('제주닷컴은 편마다 가장 싼 좌석만 읽고, 왕복은 두 편을 더한다', () => {
  const all = parseJeju([JSON.parse(read('jejudotcom', 'json'))], 'now'), round = all.filter((d) => d.trip === 'round'), [d] = all;
  assert.deepEqual(all.filter((x) => x.trip === 'oneway' && x.to === 'CJU').map((x) => [x.out?.flight, x.price, x.seats]), [['이스타항공 ZE283', 26000, undefined], ['에어서울 RS6347', 30400, undefined], ['에어서울 RS6419', 30400, 5]]);
  assert.deepEqual([d.from, d.to, d.departFrom, d.out?.dep, d.direct], ['GMP', 'CJU', '2027-01-05', '18:35', true]);
  assert.match(d.url, /flight_type=1&flight_scity=GMP&flight_ecity=CJU&flight_sdate=2027-01-05&boarding_adult=1/);
  assert.deepEqual(round.map((x) => [x.airline, x.out?.dep, x.back?.dep, x.stayDays, x.price]), [['이스타항공, 파라타항공', '18:35', '21:10', 3, 55900], ['에어서울, 파라타항공', '06:00', '21:10', 3, 60300]]);
  assert.match(round[0].url, /flight_type=2.*&flight_sdate=2027-01-05&flight_edate=2027-01-07&/);
});
test('제주항공 첫 화면의 추천 항공권을 읽는다', () => {
  const l = parseJejuair(read('jejuair'), 'now');
  assert.deepEqual(l.map((d) => [d.from, d.to, d.departFrom, d.departTo, d.trip, d.price, d.priceIsFrom]),
    [['ICN', 'BKI', '2027-01-15', '2027-02-15', 'oneway', 178700, true], ['PUS', 'SIN', '2026-12-15', '2027-01-15', 'oneway', 286100, true]]);
  assert.match(l[0].url, /^https:\/\/www\.jejuair\.net\/ko\/ibe\/booking\/Availability\.do\?tripType=R&depStn=ICN&arrStn=BKI&/);
});
test('제주항공 달력에서 날짜마다 편도와 가장 싼 왕복을 만든다', () => {
  const l = parseCalendar(JSON.parse(read('jejucalendar', 'json')), 'now');
  assert.deepEqual(l.map((d) => [d.trip, d.departFrom, d.stayDays, d.price]), [['oneway', '2027-02-02', undefined, 177200], ['round', '2027-02-02', 6, 376300], ['oneway', '2027-02-03', undefined, 167200], ['round', '2027-02-03', 5, 366300]]);
  assert.match(l[1].url, /tripType=R&depStn=ICN&arrStn=NRT&depDate=2027-02-02&arrDate=2027-02-07$/);
  // 다른 나라 돈으로 섞여 온 하루(7,980바트 같은 값)는 왕복 최저가로 고르지 않아요.
  const fares = JSON.parse(read('jejucalendar', 'json')), odd = { ...fares.at(-1), departureDate: '2027-02-08T00:00:00', lowestFareAmount: { fareAmount: 3000, taxesAndFeesAmount: 4980 }, noFlights: false };
  assert.deepEqual(parseCalendar([...fares, odd], 'now'), l);
});
test('제주항공 왕복 값이 안 온 노선은 하루 안에 모은 왕복 표를 이어 쓴다', () => {
  const deal = (id: string, to: string, trip: Deal['trip'], hours: number) => ({ id, source: 'jejuair', from: 'ICN', to, trip, collectedAt: new Date(Date.now() - hours * 3600_000).toISOString() }) as Deal;
  const now = [deal('a', 'KIX', 'round', 0), deal('b', 'TPE', 'oneway', 0)], known = [deal('c', 'KIX', 'round', 3), deal('d', 'TPE', 'round', 3), deal('e', 'TPE', 'oneway', 3), deal('f', 'MNL', 'round', 25)];
  assert.deepEqual(keepRound(now, known).map((d) => d.id), ['a', 'b', 'd']);
});
test('Kiwi.com은 날짜가 같은 일정 중 가장 싼 것만 읽는다', () => {
  const l = parseKiwi(JSON.parse(read('kiwi', 'json')), 'now');
  assert.deepEqual(l.map((d) => [d.airline, d.to, d.departFrom, d.stayDays, d.direct, d.price]),
    [['트리니티항공, 피치항공', 'KIX', '2027-01-01', 6, true, 291213], ['KLM네덜란드항공', 'CDG', '2026-12-29', 8, false, 828487]]);
  assert.deepEqual([l[0].out, l[1].out?.arrDayOffset, l[1].out?.flight], [{ dep: '20:20', arr: '22:10', arrDayOffset: undefined, flight: '트리니티항공 TW307' }, 1, 'KLM네덜란드항공 KL856·KL1401']);
});
test('마이리얼트립은 계속 열리는 주소를 쓰고, 넉넉한 좌석 수는 숨긴다', () => {
  const l = parseMyrealtrip(JSON.parse(read('myrealtrip', 'json')), 'now');
  assert.deepEqual(l.map((d) => [d.airline, d.departFrom, d.stayDays, d.price, d.seats, d.out?.flight, d.back?.dep]),
    [['에어서울', '2027-01-01', 6, 307500, 7, '에어서울 RS379', '10:00'], ['대한항공, 제주항공', '2027-01-01', 6, 326000, undefined, '대한항공 KE739', '09:50']]);
  assert.match(l[0].url, /^https:\/\/air-web\.myrealtrip\.com\/results\?/);
  const [low, next] = JSON.parse(read('myrealtrip', 'json'));
  assert.equal(parseMyrealtrip([low, { ...next, price: { total: low.price.total * 2 } }], 'now').length, 1);
});
test('실제 가격을 물어볼 날은 가장 싼 날과 한 달 안의 싼 날을 고른다', () => {
  const at = 'now', fares = { 'ICN-KIX-4': { at, days: { '2027-01-05': [300, 'BX'], '2027-03-02': [100, 'BX'], '2027-08-01': [1, 'BX'] } }, 'ICN-KIX-5': { at, days: { '2027-01-05': [200, 'BX'], '2027-01-09': [400, 'BX'] } } } as Fares;
  const days = (often: boolean) => cheapDays({ from: 'ICN', to: 'KIX', often, far: false }, fares, '2026-12-24').map((t) => `${t.depart}~${t.ret}`);
  assert.deepEqual([days(false), days(true)], [['2027-03-02~2027-03-05'], ['2027-03-02~2027-03-05', '2027-01-05~2027-01-09', '2027-01-09~2027-01-13']]);
});
test('땡처리 표에 같은 날짜의 일반 항공권 최저가를 붙인다', () => {
  const fares: Fares = {
    'ICN-KIX-4': { at: 'now', days: { '2027-01-05': [300000, 'BX', 'LOTTE'], '2027-01-06': [250000, '7C'] } },
    'ICN-KIX-5': { at: 'now', days: { '2027-01-06': [200000, 'LJ'] } },
  };
  const deal = (p: Partial<Deal>) => ({ source: 'hanatour', from: 'ICN', to: 'KIX', trip: 'round', departFrom: '2027-01-05', departTo: '2027-01-05', stayDays: 4, ...p }) as Deal;
  const usual = (p: Partial<Deal>) => withUsual([deal(p)], fares)[0].usual;
  assert.deepEqual(usual({}), { price: 300000, source: undefined, airline: '에어부산', depart: '2027-01-05', ret: '2027-01-08', card: '롯데카드' });
  assert.deepEqual([usual({ departTo: '2027-01-31' })?.price, usual({ departTo: '2027-01-31', stayDays: undefined })?.ret], [250000, '2027-01-10']);
  assert.deepEqual([usual({ source: 'kiwi' }), usual({ stayDays: 9, usual: usual({}) }), usual({ trip: 'oneway' })], [undefined, undefined, undefined]);
  const kiwi = (price: number, stayDays = 4) => withUsual([deal({ stayDays }), deal({ source: 'kiwi', airline: '진에어, 제주항공', price, stayDays })], fares)[0].usual;
  assert.deepEqual(kiwi(280000), { price: 280000, source: 'kiwi', airline: '진에어, 제주항공', depart: '2027-01-05', ret: '2027-01-08', card: undefined });
  assert.deepEqual([kiwi(310000)?.source, kiwi(500000, 7)?.price, usual({})?.price], [undefined, 500000, 300000]);
  // 하루만 유난히 비싼 값은 견주지 않고, 며칠 이어서 비싼 값은 그대로 견줘요.
  const week = (...won: number[]) => won.map((_, i) => withUsual([deal({ departFrom: `2027-01-0${i + 1}`, departTo: `2027-01-0${i + 1}` })],
    { 'ICN-KIX-4': { at: 'now', days: Object.fromEntries(won.map((n, j) => [`2027-01-0${j + 1}`, [n, 'BX']])) } } as Fares)[0].usual?.price);
  assert.deepEqual(week(300, 310, 900, 320, 300), [300, 310, undefined, 320, 300]);
  assert.deepEqual(week(300, 800, 900, 850, 300), [300, 800, 900, 850, 300]);
});
test('모르는 화면에서는 빈 목록을 돌려준다', () => {
  assert.deepEqual([parseJeju([{}], 'now'), parseJejuair('<html></html>', 'now'), parseCalendar([], 'now'), parseKiwi([], 'now'), parseMyrealtrip([], 'now')], [[], [], [], [], []]);
  const [g] = parseTtang(read('ttang')), [y] = parseYbtour(read('ybtour'), 'J1');
  assert.deepEqual([parseTtang('<html></html>'), parseTtangDates('<html></html>', g, 'now'), parseYbtour('<html></html>', 'J1'), parseYbtourDates('<html></html>', y, 'now')], [[], [], [], []]);
  assert.deepEqual([parseHanatour({}, 'JP', 'now'), parseHanatour({ data: { farLst: null } }, 'JP', 'now'), parseOnlinetour({ data: null }, 'AS', 'now')], [[], [], []]);
});
test('판매처마다 다른 항공사 이름을 하나로 맞춘다', () => {
  assert.deepEqual(['젯스타', '젯스타항공', '진에어', '홍콩익스프레스항공'].map(airlineName), ['젯스타항공', '젯스타항공', '진에어', '홍콩익스프레스']);
  assert.equal(parseTtang(read('ttang').replaceAll('이스타항공', '싱가폴항공'))[1].deal.airline, '싱가포르항공');
});
