import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { byCity, byId, grouped, overview, search } from '../shared/search.ts';
import { CITIES, citiesIn, cityIn, POPULAR, toLabel } from '../shared/places.ts';
import { parseQuery, toParams } from '../shared/query.ts';
import { firstBudget, inBudget, priceRange, showcase, sureFirst } from '../src/budget.ts';
import { shelves } from '../src/shelves.ts';
import { applyFilter, bagIn, conditions, NO_FILTER, sorted } from '../src/filter.ts';
import { again, cantSeat, checked, dawnNote, guide, keyFacts, man, outdated, roomNote, shareText, splitLabel, staySums, stayWhy, whenLines, won } from '../src/format.ts';
import { change, condOf, lastVisit, loadConds, loadMe, loadPicks, saveMe, seeConds, toggleCond, togglePick } from '../src/kept.ts';
import { dealUrl, fromUrl, newResults, toUrl } from '../src/view.ts';
import { nightsOf } from '../shared/stays.ts';
import { relax } from '../src/relax.ts';
import { shiftDay } from '../src/daily.ts';
import { askText, caps, compareRows, fits, replyText, similar, stayTime, type Cost } from '../src/compare.ts';
import type { CityDeal, Deal, Query } from '../shared/types.ts';

const today = '2026-12-23';
let id = 0;
const deal = (o: Partial<Deal> = {}): Deal => ({
  id: String(id++), source: 'ttang', airline: '진에어', from: 'ICN', to: 'KIX', departFrom: '2027-01-02', departTo: '2027-01-02',
  trip: 'round', stayDays: 4, price: 300000, url: 'https://example.com', collectedAt: '2026-12-23T00:00:00Z', ...o,
});
const q = (o: Partial<Query> = {}): Query => ({
  trip: 'round', from: 'SEL', to: '', start: today, end: '2027-01-22', dateMode: 'within', adult: 1, child: 0, infant: 0, directOnly: false, sureOnly: false, bulkOnly: false, cheaperOnly: false, ...o,
});

test('공항이 둘인 도시는 하나로 묶고 최저가와 표 수를 센다', () => {
  const hits = search([deal({ to: 'NRT', price: 400000 }), deal({ to: 'HND', price: 350000, departFrom: '2027-01-05', departTo: '2027-01-05' }), deal()], q(), today);
  assert.deepEqual(byCity(hits), [
    { city: '오사카', count: 1, price: 300000, unsure: false, bulk: true, low: hits[0] },
    { city: '도쿄', count: 2, price: 350000, unsure: false, bulk: true, low: hits[1] },
  ]);
  // 값이 같으면 출발이 정해진 표를 대표로 보여 줘요.
  assert.equal(byCity(search([deal({ id: '미확정', confirmed: false }), deal({ id: '확정', confirmed: true })], q(), today))[0].low.id, '확정');
  const unsure = (...l: [number, boolean][]) => byCity(search(l.map(([price, confirmed]) => deal({ price, confirmed })), q(), today).reverse())[0].unsure;
  assert.deepEqual([unsure([1, false], [2, true]), unsure([1, true], [2, false]), unsure([1, false], [1, true])], [true, false, false]);
  assert.equal(search([deal({ to: 'HND' }), deal()], q({ to: 'city:도쿄' }), today).length, 1);
  assert.deepEqual([cityIn('city:도쿄'), cityIn('NRT'), cityIn('region:일본'), cityIn('')], ['도쿄', '도쿄', undefined, undefined]);
  assert.deepEqual(['city:도쿄', 'region:일본', ''].map(toLabel), ['도쿄', '일본 어디든지', '어디든지']);
});
test('도시별 목록은 고른 순서에서 처음 나온 표를 대표로 보여 준다', () => {
  const l = search([
    deal({ id: '싼 오사카', price: 200000, departFrom: '2027-01-15', departTo: '2027-01-15' }), deal({ id: '빠른 오사카', price: 300000, departFrom: '2026-12-26', departTo: '2026-12-26' }),
    deal({ id: '괌', to: 'GUM', price: 250000, departFrom: '2027-01-04', departTo: '2027-01-04' }),
  ], q(), today), at = (sort: 'price' | 'soon') => grouped(sorted(l, sort)).map((c) => [c.city, c.low.id, c.price, c.count]);
  assert.deepEqual(at('price'), [['오사카', '싼 오사카', 200000, 2], ['괌', '괌', 250000, 1]]);
  assert.deepEqual(at('soon'), [['오사카', '빠른 오사카', 300000, 2], ['괌', '괌', 250000, 1]]);
});
const shelf = (key: string, l: Deal[], cap = Infinity, last?: string) => shelves(overview(l, q(), today, []).hits, cap, today, last).find((s) => s.sort === key)?.hits ?? [];
test('첫 화면 요약은 도착지를 무시하고, 2주 안에만 떠나고 출발이 정해진 표를 도시마다 하나씩 고른다', () => {
  const l = [
    deal({ to: 'GUM', price: 500000 }), deal({ to: 'GUM', price: 450000, departFrom: '2027-01-04', departTo: '2027-01-04' }),
    deal({ price: 200000, departTo: '2027-03-01' }), deal({ to: 'FUK', price: 600000, departFrom: '2026-12-30', departTo: '2026-12-31' }),
    deal({ to: 'FUK', price: 700000, confirmed: false }),
  ], o = overview(l, q({ to: 'city:다낭' }), today, []);
  assert.equal(o.hits.length, 5);
  assert.deepEqual(o.cities.map((c) => c.city), ['오사카', '괌', '후쿠오카']);
  assert.deepEqual(shelf('soon', l).map((h) => [h.to, h.price]), [['FUK', 600000], ['GUM', 450000]]);
  assert.deepEqual(shelf('soon', l, 450000).map((h) => h.to), ['GUM']); // 예산을 넘는 표는 앞세우지 않아요
  assert.equal(shelf('soon', [deal({ confirmed: false })]).length, 0);
});
test('첫 화면 목록은 일반 항공권보다 싼 땡처리 표, 땡처리 표, 일반 항공권 순서로 있는 것만 보여 준다', () => {
  const jeju = deal({ source: 'jejudotcom', from: 'GMP', to: 'CJU', price: 55900 }), usual = (price: number) => ({ price, airline: '진에어', depart: '2027-01-05', ret: '2027-01-08' });
  const at = (...l: Deal[]) => byCity(overview(l, q(), today, []).hits).map((c) => c.city);
  const less = deal({ to: 'GUM', usual: usual(1e7) }), more = deal({ usual: usual(1) });
  assert.deepEqual([at(jeju, more, less), at(jeju, more), at(jeju), at()], [['괌'], ['오사카'], ['제주'], []]);
});
test('일수를 모르는 왕복도 기간 안에서 하룻밤은 자고 올 수 있어야 한다', () => {
  const last = deal({ stayDays: undefined, departFrom: '2027-01-22', departTo: '2027-02-27' });
  assert.equal(search([last], q(), today).length, 0);
  assert.equal(search([last], q({ end: '2027-01-23' }), today).length, 1);
  assert.equal(search([{ ...last, trip: 'oneway' }], q({ trip: 'oneway' }), today).length, 1);
  assert.equal(search([last], q({ dateMode: 'exact', start: '2027-01-25', end: '2027-01-25' }), today).length, 0);
});
test('도착지는 모든 지역이 인기 도시 여섯 곳 이하로 시작하고, 나라와 다른 이름으로도 찾는다', () => {
  assert.deepEqual(Object.keys(POPULAR), [...new Set(CITIES.map((c) => c.region))]);
  for (const [region, list] of Object.entries(POPULAR)) {
    assert.ok(list.length <= 6);
    for (const city of list) assert.equal(CITIES.find((c) => c.city === city)?.region, region, city);
  }
  const find = (w: string) => CITIES.filter((c) => c.words.includes(w)).map((c) => c.city);
  assert.deepEqual([find('하와이'), find('대만'), find(' la '), find('남미').length], [['호놀룰루'], ['타이베이', '가오슝', '타이중'], ['로스앤젤레스'], 8]);
});
test('국내 도착지는 떠나는 곳에서 비행기가 다니는 도시만 고를 수 있다', () => {
  assert.deepEqual(['SEL', 'PUS', 'KWJ', 'CJJ', 'ICN'].map((from) => citiesIn('국내', from)),
    [['제주', '부산', '광주', '여수', '울산', '진주'], ['제주', '김포'], ['제주', '김포'], ['제주'], ['제주']]);
  assert.deepEqual([citiesIn('국내', 'CJU').includes('제주'), citiesIn('국내', 'CJU').length, citiesIn('국내', '').length], [false, 12, 13]);
});
test('가는 편과 오는 편의 항공사가 다른 표는 두 항공사로 모두 찾는다', () => {
  const hits = search([deal({ airline: '이스타항공, 진에어' }), deal({ airline: '제주항공' })], q(), today);
  assert.deepEqual([['진에어'], ['이스타항공'], ['제주항공', '진에어'], ['대한항공']].map((airline) => applyFilter(hits, { ...NO_FILTER, airline }).length), [1, 1, 2, 0]);
});
test('검색 조건과 목록 상태가 주소를 거쳐도 그대로다', () => {
  const x = q({ to: 'city:오사카', adult: 2, child: 1, directOnly: true, sureOnly: true, bulkOnly: true, cheaperOnly: true });
  assert.deepEqual(parseQuery(toParams(x)), x);
  for (const bad of [{ start: '2027-02-30x' }, { start: '2027-02-01' }, { adult: 0 }, { to: '<b>' }]) assert.equal(parseQuery(toParams({ ...x, ...bad })), undefined);
  const v = { ...newResults(x, 350000, 'save'), grouped: false, tab: 'normal' as const };
  v.filter = { ...v.filter, airline: ['진에어', '제주항공'], source: ['ttang'], dow: ['금', '토'], stay: ['4'], day: '2027-01-02' };
  const open = (url: string) => fromUrl(new URLSearchParams(url), today);
  assert.deepEqual(open(toUrl(v)), v);
  assert.equal(open(''), undefined);
  const odd = open(`${toParams(x)}&sort=toString&day=내일`);
  assert.deepEqual([odd?.sort, odd?.filter], ['price', NO_FILTER]);
  // 보통값은 주소에서 빼서 보내는 링크가 짧아요. 예전 링크도 그대로 열려요.
  assert.equal(String(toParams(q({ from: 'PUS' }))), 'from=PUS&start=2026-12-23&end=2027-01-22&adult=1');
  assert.deepEqual(open('trip=round&from=SEL&to=&start=2026-12-23&end=2027-01-22&dateMode=within&adult=1&child=0&infant=0&directOnly=false&sureOnly=false&bulkOnly=false&cheaperOnly=false'), newResults(q()));
});
test('지난 날짜로 만든 링크는 지금 살 수 있는 날짜로 열고, 날짜를 바꿨다고 알린다', () => {
  const at = (o: Partial<Query>, more = '') => { const v = fromUrl(new URLSearchParams(`${toParams(q(o))}${more}`), today)!; return [v.q.start, v.q.end, v.q.dateMode, v.moved, v.filter.day]; };
  assert.deepEqual(at({ start: '2026-12-01', end: '2026-12-31' }, '&day=2026-12-20'), [today, '2026-12-31', 'within', undefined, '']);
  assert.deepEqual(at({ start: '2026-11-01', end: '2026-12-01' }), [today, '2027-01-22', 'within', true, '']);
  assert.deepEqual(at({ start: '2026-12-01', end: '2026-12-31', dateMode: 'exact' }), [today, '2027-01-22', 'within', true, '']);
});
test('주말 링크와 며칠 안 링크는 여는 날에 맞춰 날짜를 잡는다', () => {
  const at = (when: string, day = today) => { const v = fromUrl(new URLSearchParams(`from=SEL&adult=2&max=300000&when=${when}`), day); return v && [v.q.start, v.q.end, v.q.adult, v.filter.maxPrice]; };
  assert.deepEqual([at('weekend'), at('30'), at('weekend', '2027-01-04'), at('내일')], [['2027-01-01', '2027-01-04', 2, 300000], [today, '2027-01-22', 2, 300000], ['2027-01-08', '2027-01-11', 2, 300000], undefined]);
});
test('표 링크에는 마감됐을 때 같은 노선을 다시 찾을 조건이 함께 담긴다', () => {
  const [h] = byId([deal({ id: 'a b', from: 'ICN', to: 'HND' })], ['a b'], today), p = new URLSearchParams(dealUrl(h, q({ adult: 2 }), 300000));
  assert.equal(p.get('deal'), 'a b');
  assert.deepEqual(fromUrl(p, today), newResults(q({ adult: 2, to: 'city:도쿄' }), 300000));
  assert.equal(new URLSearchParams(dealUrl(h, q({ from: '' }))).get('from'), 'ICN');
});
test('맞는 표가 없으면 조건을 하나만 풀었을 때 나오는 표를 알려 준다', () => {
  const l = [deal({ id: '토', price: 399000 }), deal({ id: '토2', price: 450000, seats: 1 }), deal({ id: '월', departFrom: '2027-01-04', departTo: '2027-01-04', price: 280000, direct: true }), deal({ id: '부산', from: 'PUS', price: 200000 }), deal({ id: '늦게', departFrom: '2027-02-13', departTo: '2027-02-13', price: 250000 })];
  const at = (o: Partial<Query>, f: Partial<typeof NO_FILTER>) => relax(l, q(o), { ...NO_FILTER, ...f }, today).map((r) => [r.label, r.count, r.low]);
  assert.deepEqual(at({}, { dow: ['토'], maxPrice: 300000 }), [['떠나는 요일 조건 풀기', 1, 280000], ['기간을 60일로 넓히기', 1, 250000], ['예산을 40만원으로 올리기', 1, 399000], ['다른 출발지까지 보기', 1, 200000]]);
  // 둘이면 한 자리 남은 표는 세지 않아요.
  assert.deepEqual(at({ adult: 2, directOnly: true, from: 'ICN' }, { dow: ['토'] }), [['떠나는 요일 조건 풀기', 1, 280000], ['직항 조건 풀기', 1, 399000]]);
  // 정확한 날짜는 앞뒤 사흘까지 넓혀 봐요. 바꾼 조건을 그대로 열 수 있게 돌려줘요.
  const [near] = relax(l, q({ dateMode: 'exact', start: '2027-01-03', end: '2027-01-07' }), NO_FILTER, today);
  assert.deepEqual([near.label, near.count, near.q.dateMode, near.q.start, near.q.end], ['앞뒤 3일까지 넓히기', 3, 'within', '2026-12-31', '2027-01-10']);
  assert.deepEqual(relax([], q(), NO_FILTER, today), []);
});
test('비교표는 총액, 현지 시각, 연차, 짐, 환불을 같은 순서로 놓고, 모르는 것은 모른다고 적는다', () => {
  const [a, b] = byId([
    deal({ id: '가', source: 'hanatour', price: 399000, confirmed: true, seats: 3, direct: true, departFrom: '2027-01-08', departTo: '2027-01-08', stayDays: 3, out: { dep: '21:10', arr: '00:20', arrDayOffset: 1 }, back: { dep: '01:20', arr: '05:50' }, collectedAt: '2026-12-23T00:00:00Z' }),
    deal({ id: '나', price: 299000, departFrom: '2027-01-08', departTo: '2027-01-08', stayDays: 4 }),
  ], ['가', '나'], today);
  const rows = compareRows([a, b], q({ adult: 2 }), today), row = (name: string) => rows.find((r) => r.name === name);
  assert.deepEqual(rows.map((r) => r.name), ['항공 2명', '쓰는 연차', '가는 편', '오는 편', '현지 체류', '숙소 잡을 때', '출발 확정', '남은 좌석', '부치는 짐', '환불과 변경', '가격 확인']);
  // 1인 값에 사람 수를 곱한 값은 예약 전에 확인해야 해요.
  assert.deepEqual(row('항공 2명'), { name: '항공 2명', cells: ['798,000원\n예약 전 확인', '598,000원\n예약 전 확인'], best: [false, true] });
  assert.deepEqual(row('현지 체류')?.cells, ['25시간', '땡처리닷컴에서 확인']);
  assert.deepEqual(row('가는 편')?.cells, ['1.8(금)\n21:10 → 00:20\n다음 날 도착', '1.8(금) 출발\n시각은 땡처리닷컴에서 확인']);
  assert.deepEqual(row('오는 편')?.cells, ['1.10(일)\n01:20 → 05:50', '1.11(월) 귀국\n시각은 땡처리닷컴에서 확인']);
  // 다른 표의 값을 모르면 이쪽이 낫다고 하지 않아요.
  assert.deepEqual(row('쓰는 연차'), { name: '쓰는 연차', cells: ['0일', '비행 시각을 몰라요'], best: [false, false] });
  assert.deepEqual([row('출발 확정')?.cells, row('남은 좌석')?.cells, row('부치는 짐')?.cells], [['확정', '땡처리닷컴에서 확인'], ['3석', '땡처리닷컴에서 확인'], ['하나투어에서 확인', '땡처리닷컴에서 확인']]);
  assert.deepEqual(row('환불과 변경')?.cells, ['하나투어에서 확인', '안 되는 경우가 많아요']);
  // 폭이 좁은 비교표에서는 모르는 칸의 말을 짧게 바꿔요.
  const brief = compareRows([a, b], q(), today, { ask: () => '판매처 확인' }), said = (name: string) => brief.find((r) => r.name === name)?.cells[1];
  assert.deepEqual([said('가는 편'), said('출발 확정'), said('부치는 짐')], ['1.8(금) 출발\n시각은 판매처 확인', '판매처 확인', '판매처 확인']);
  // 값이 모두 같으면 어느 쪽이 낫다고 표시하지 않아요.
  assert.deepEqual(compareRows([a, a], q(), today)[0].best, [false, false]);
});
test('항공과 숙소를 합친 값은 숙소 값을 아는 표에만 적고, 모르면 왜 모르는지 적는다', () => {
  const day = { departFrom: '2027-01-08', departTo: '2027-01-08' }, [a, b, c] = byId([deal({ id: 'a', price: 280500, ...day }), deal({ id: 'b', price: 246900, ...day }), deal({ id: 'c', price: 200000, departTo: '2027-02-01' })], ['a', 'b', 'c'], today);
  const costs: Cost[] = [{ flight: 607000, fresh: true, stay: 184300, nights: 2, rooms: '객실 1개' }, { stay: 'asking', nights: 3 }, {}];
  const at = (l: Cost[], cap?: number) => { const rows = compareRows([a, b, c], q({ adult: 2 }), today, { costs: l, cap }); return (name: string) => rows.find((r) => r.name === name); };
  const row = at(costs, 800000);
  assert.deepEqual(row('항공·숙소 2명 합계'), { name: '항공·숙소 2명 합계', cells: ['791,300원', '숙소 요금 확인 중', '떠날 날을 골라야 나와요'], best: [false, false, false] });
  assert.deepEqual(row('항공 2명'), { name: '항공 2명', cells: ['607,000원\n방금 확인', '493,800원\n예약 전 확인', '400,000원\n예약 전 확인'], best: [false, false, true] });
  assert.deepEqual([row('숙소')?.cells, row('총예산 80만원까지')?.cells], [['184,300원\n객실 1개, 2박', '숙소 요금 확인 중', '떠날 날을 골라야 나와요'], ['8,700원 남아요', '아직 몰라요', '아직 몰라요']]);
  // 둘 다 알면 합계가 싼 쪽에 표시하고, 예산을 넘으면 얼마나 넘는지 적어요. 숙소가 없거나 못 받았을 때도 지어내지 않아요.
  const both = at([{ stay: 184300, nights: 2, rooms: '객실 1개' }, { stay: 400000, nights: 3, rooms: '2인실 2개' }, { stay: 'failed', nights: 1 }], 800000);
  assert.deepEqual([both('항공·숙소 2명 합계')?.cells, both('총예산 80만원까지')?.cells], [['745,300원', '893,800원', '숙소 요금 조회 불가'], ['54,700원 남아요', '93,800원 넘어요', '아직 몰라요']]);
  assert.equal(at([{ stay: 'none', nights: 1 }, {}, {}])('항공·숙소 2명 합계')?.cells[0], '맞는 숙소가 없어요');
  // 숙소를 찾을 표가 하나도 없으면 합친 값 줄을 만들지 않아요.
  assert.equal(at([{}, {}, {}], 800000)('항공·숙소 2명 합계'), undefined);
  // 그 인원으로 다시 찾았더니 안 보이는 표는 가장 싸다고 하지 않아요.
  const lost = at([{ stay: 184300, nights: 2, rooms: '객실 1개' }, { stay: 100000, nights: 3, rooms: '객실 1개', missing: true }, { missing: true }], 800000);
  assert.deepEqual([lost('항공·숙소 2명 합계'), lost('항공 2명'), lost('총예산 80만원까지')?.cells], [
    { name: '항공·숙소 2명 합계', cells: ['745,300원', '다시 찾으니 안 보여요', '다시 찾으니 안 보여요'], best: [false, false, false] },
    { name: '항공 2명', cells: ['561,000원\n예약 전 확인', '493,800원\n다시 찾으니 안 보여요', '400,000원\n다시 찾으니 안 보여요'], best: [false, false, false] }, ['54,700원 남아요', '아직 몰라요', '아직 몰라요']]);
});
test('부치는 짐은 아는 곳의 표에만 들어 있는지 적고, 짐이 꼭 필요하면 그 표끼리만 가장 싼 값을 견준다', () => {
  const day = { departFrom: '2027-01-08', departTo: '2027-01-08' }, no = ['부치는 짐은 값에 들어 있지 않아요'];
  const l = byId([deal({ id: 'a', source: 'kiwi', price: 300000, ...day }), deal({ id: 'b', source: 'kiwi', price: 250000, notes: no, ...day }), deal({ id: 'c', price: 200000, ...day })], ['a', 'b', 'c'], today);
  assert.deepEqual(l.map(bagIn), [true, false, undefined]);
  const at = (more: Parameters<typeof compareRows>[3]) => { const rows = compareRows(l, q(), today, more); return (name: string) => rows.find((r) => r.name === name); };
  assert.deepEqual(at({})('부치는 짐')?.cells, ['값에 들어 있어요', '값에 없어요', '땡처리닷컴에서 확인']);
  assert.deepEqual([at({})('항공 1명')?.best, at({ bag: true })('항공 1명')?.best], [[false, false, true], [false, false, false]]);
  // 지금 인원으로 다시 물은 답에 짐이 있으면 그 답을 적어요.
  assert.deepEqual(at({ costs: [{}, { bag: true }, {}] })('부치는 짐')?.cells[1], '값에 들어 있어요');
  assert.deepEqual(at({ bag: true, costs: [{}, { bag: true }, {}] })('항공 1명')?.best, [false, true, false]);
});
test('밤늦게 내리거나 저녁에 떠나는 표에는 숙소를 잡을 때 챙길 것을 적는다', () => {
  const at = (...l: Partial<Deal>[]) => compareRows(byId(l.map((o, i) => deal({ id: String(i), departFrom: '2027-01-07', departTo: '2027-01-07', ...o })), ['0', '1'], today), q(), today).find((r) => r.name === '숙소 잡을 때')?.cells;
  const late = { out: { dep: '21:55', arr: '23:55' }, back: { dep: '19:40', arr: '23:10' } }, noon = { out: { dep: '09:00', arr: '11:00' }, back: { dep: '12:00', arr: '14:00' } };
  assert.deepEqual(at(late, noon), ['23:55 도착, 늦은 입실 확인\n19:40 출발, 짐 맡길 곳 확인', '따로 챙길 것이 없어요']);
  assert.equal(at(noon, noon), undefined);
});
test('함께 보던 표가 마감되면, 남은 표와 떠나는 날이 가까운 다른 도시의 표로 채운다', () => {
  const at = (id: string, day: string, to: string, price: number, o: Partial<Deal> = {}) => deal({ id, departFrom: day, departTo: day, to, price, ...o });
  const l = search([at('남은', '2027-01-08', 'KIX', 300000), at('같은 도시', '2027-01-08', 'KIX', 100000), at('먼 날', '2027-01-15', 'FUK', 110000), at('가까운 날', '2027-01-09', 'TPE', 250000), at('더 싼 날', '2027-01-07', 'TPE', 200000), at('미확정', '2027-01-08', 'CEB', 1, { confirmed: false })], q(), today);
  const ids = (have: string[], n: number) => similar(l, l.filter((h) => have.includes(h.id)), n).map((h) => h.id);
  assert.deepEqual([ids(['남은'], 2), ids(['남은'], 1), ids([], 2)], [['더 싼 날', '먼 날'], ['더 싼 날'], ['같은 도시', '먼 날']]);
  // 한 도시의 표끼리 견주고 있었으면, 그 도시에서 떠나는 날이 다른 표로 채워요.
  const one = search([at('a', '2027-01-08', 'KIX', 300000), at('같은 날', '2027-01-08', 'KIX', 100000), at('다음 날', '2027-01-09', 'KIX', 200000)], q({ to: 'city:오사카' }), today);
  assert.deepEqual(similar(one, one.filter((h) => h.id === 'a'), 2).map((h) => h.id), ['다음 날']);
});
test('총예산은 사람 수에 맞춰 고르고, 링크에 담긴 금액은 목록에 없어도 남긴다', () => {
  assert.deepEqual(caps(2), [400000, 600000, 800000, 1000000, 1400000, 2000000, 3000000]);
  assert.deepEqual([caps(1).slice(0, 2), caps(1, 250000).slice(0, 3)], [[200000, 300000], [200000, 250000, 300000]]);
});
test('동행에게 보내는 글에는 표마다 날짜와 모두의 값을, 답장에는 고른 표와 내 조건을 적는다', () => {
  const day = { departFrom: '2027-01-07', departTo: '2027-01-07' }, [a, b] = byId([deal({ id: 'a', to: 'TPE', price: 280500, ...day }), deal({ id: 'b', price: 246900, ...day })], ['a', 'b'], today);
  assert.equal(askText([a, b], [{ stay: 184300, nights: 2 }, { stay: 'asking' }], 2), '어느 일정이 좋으세요?\n타이베이 1.7(목) → 1.10(일), 항공과 숙소 2명 745,300원\n오사카 1.7(목) → 1.10(일), 항공 2명 493,800원');
  assert.equal(askText([a], [{ flight: 300000, missing: true, stay: 184300 }], 1), '어느 일정이 좋으세요?\n타이베이 1.7(목) → 1.10(일), 항공 300,000원');
  assert.deepEqual([replyText(a, {}), replyText(a, { leave: 1, by: '21:00' })], ['타이베이 1.7(목) → 1.10(일) 일정이 좋아요', '타이베이 1.7(목) → 1.10(일) 일정이 좋아요\n제 조건: 연차 1일까지, 밤 9시까지 도착']);
});
test('현지에 머무는 시간은 내린 때부터 떠날 때까지 세고, 시각을 모르거나 날을 고르는 표는 비운다', () => {
  const at = (o: Partial<Deal>) => stayTime(byId([deal({ id: 'x', departFrom: '2027-01-07', departTo: '2027-01-07', ...o })], ['x'], today)[0]);
  const late = { out: { dep: '21:55', arr: '23:55' }, back: { dep: '02:40', arr: '06:10' } };
  assert.deepEqual([at(late), at({ ...late, out: { dep: '23:00', arr: '01:40', arrDayOffset: 1 } }), at({}), at({ ...late, departTo: '2027-02-01' }), at({ ...late, stayDays: 1 })], ['50시간 45분', '49시간', undefined, undefined, undefined]);
});
test('동행이 쓸 수 있는 연차와 돌아올 시각을 정하면, 맞지 않는 표와 그 까닭을 알려 준다', () => {
  const at = (o: Partial<Deal>, need: { leave?: number; by?: string }) => fits(byId([deal({ id: 'x', departFrom: '2027-01-07', departTo: '2027-01-07', ...o })], ['x'], today)[0], need);
  const late = { out: { dep: '21:55', arr: '23:55' }, back: { dep: '19:40', arr: '23:10' } }, next = { ...late, back: { dep: '23:30', arr: '02:50', arrDayOffset: 1 } };
  assert.deepEqual([at(late, {}), at(late, { leave: 1 }), at(late, { leave: 0 }), at(late, { by: '21:00' }), at(late, { leave: 0, by: '21:00' }), at(next, { by: '23:00' }), at({}, { leave: 1 }), at({}, { by: '21:00' })],
    ['', '', '연차가 1일 필요해요', '1.10(일) 23:10에 도착해요', '연차가 1일 필요해요', '1.11(월) 02:50에 도착해요', '비행 시각을 몰라요', '비행 시각을 몰라요']);
});
test('하루 앞당기거나 늦춘 값은 여행 일수가 같은 표끼리만 견준다', () => {
  const at = (day: string, price: number, stayDays = 4) => deal({ departFrom: day, departTo: day, price, stayDays });
  const l = search([at('2027-01-05', 260000, 5), at('2027-01-05', 291000), at('2027-01-06', 249000), at('2027-01-07', 230000, 3), at('2027-01-08', 200000)], q(), today);
  assert.deepEqual(shiftDay(l, '2027-01-06'), { day: '2027-01-06', stay: 4, price: 249000, before: 42000, after: undefined });
  assert.deepEqual(shiftDay(l, '2027-01-07'), undefined); // 앞뒤로 견줄 표가 없으면 말하지 않아요
  assert.equal(shiftDay(l)?.day, undefined); // 날을 고르지 않으면 가장 싼 표가 기준인데, 앞날에 같은 일수가 없어요
});
test('많이 싼 표는 일반 항공권보다 싼 비율로 도시마다 하나씩 고르고, 적힌 가격으로 떠날 수 있는 표만 넣는다', () => {
  const at = (price: number, normal: number, o: Partial<Deal> = {}) => deal({ price, usual: { price: normal, airline: '진에어', depart: '2027-01-02', ret: '2027-01-05' }, ...o });
  const l = [at(300000, 400000), at(500000, 1000000, { to: 'GUM' }), at(450000, 500000, { to: 'GUM' }), at(100000, 1000000, { to: 'DAD', confirmed: false }), at(100000, 1000000, { to: 'HAN', departTo: '2027-03-01' }), at(200000, 100000, { to: 'CEB' })];
  assert.deepEqual(shelf('save', l).map((h) => [h.to, h.price]), [['GUM', 500000], ['KIX', 300000]]);
  assert.deepEqual(shelf('save', l, 300000).map((h) => h.to), ['KIX']);
  assert.deepEqual(grouped(sorted(search(l, q(), today), 'save')).map((c) => [c.city, c.price]), [['하노이', 100000], ['다낭', 100000], ['괌', 500000], ['오사카', 300000], ['세부', 200000]]);
});
test('새로 나온 표는 지난번에 다녀간 뒤에 처음 보인 표를 늦게 나온 것부터 고른다', () => {
  const l = [deal({ to: 'GUM', since: '2026-12-22T05:00:00Z' }), deal({ to: 'FUK', since: '2026-12-22T09:00:00Z' }), deal({ to: 'DAD', since: '2026-12-21T00:00:00Z' }), deal()];
  assert.deepEqual(shelf('new', l, Infinity, '2026-12-22T00:00:00Z').map((h) => h.to), ['FUK', 'GUM']);
  assert.deepEqual([shelf('new', l), shelf('new', l, 1, '2026-12-22T00:00:00Z')], [[], []]);
});
test('표마다 값 가까이에 모두의 합계, 출발 미확정, 연차, 돌아오는 시각을 같은 순서로 적는다', () => {
  const one = (o: Partial<Deal>) => byId([deal({ id: 'x', price: 299000, departFrom: '2027-01-07', departTo: '2027-01-07', ...o })], ['x'], today)[0];
  const night = { out: { dep: '21:45', arr: '23:20' }, back: { dep: '02:40', arr: '06:10' } }; // 1.7(목) ~ 1.10(일)
  assert.deepEqual([keyFacts(one(night), 2), keyFacts(one(night), 1)], [['2명 598,000원', '연차 1일', '06:10 귀국'], ['연차 1일', '06:10 귀국']]);
  // 모두의 합계를 크게 보여 줄 때는 1인 값을 적어요.
  assert.deepEqual([keyFacts(one(night), 2, false, true)[0], keyFacts(one(night), 1, false, true)[0]], ['1인 299,000원', '연차 1일']);
  assert.deepEqual(keyFacts(one({ ...night, to: 'CJU' }), 2, true), ['2명 598,000원', '연차 1일', '1.10(일) 06:10 복귀']);
  // 자정을 넘겨 내리면 목록에 적힌 날짜의 다음 날이라, 날짜도 적어요.
  assert.deepEqual(keyFacts(one({ ...night, back: { dep: '23:30', arr: '04:50', arrDayOffset: 1 } }), 1), ['연차 1일', '1.11(월) 04:50 귀국']);
  assert.deepEqual([keyFacts(one({ confirmed: false }), 2), keyFacts(one({ out: { dep: '21:45' } }), 1), keyFacts(one({ trip: 'oneway', out: { dep: '21:45' } }), 1)], [['2명 598,000원', '출발 미확정', '시간 미확인'], ['시간 미확인'], []]);
  // 떠날 날을 고르는 표는 연차와 시각이 고른 날에 따라 달라져요.
  assert.deepEqual(keyFacts(one({ ...night, departTo: '2027-03-01', priceIsFrom: true }), 3), ['3명 897,000원~']);
  // 모두의 합계를 사람 수로 나눈 값을 다시 곱해도 원래 합계가 나와요.
  assert.deepEqual([keyFacts({ ...one(night), price: 900100 / 3 }, 3)[0], won(900100 / 3)], ['3명 900,100원', '300,033원']);
});
test('새벽에 내리거나 떠나는 표는 현지 날짜로 알려 주고, 가격은 확인한 시각과 함께 보여 준다', () => {
  const at = (o: Partial<Deal>) => dawnNote(byId([deal({ id: 'x', ...o })], ['x'], today)[0]);
  assert.deepEqual([at({ out: { dep: '20:55', arr: '00:20', arrDayOffset: 1 }, back: { dep: '01:20', arr: '08:05' } }), at({ out: { dep: '20:55', arr: '23:40' }, back: { dep: '00:40' } }), at({ out: { dep: '09:00', arr: '12:00' }, back: { dep: '13:00' } }), at({})],
    ['1.3(일) 새벽 도착 · 1.5(화) 새벽 현지 출발', '1.5(화) 새벽 현지 출발', '', '']);
  assert.equal(checked('2026-12-31T12:10:13Z'), '12.31 21:10 확인');
});
test('숙소 값은 1박, 묵는 동안, 항공권과 합친 값을 그 인원만큼 적는다', () => {
  const sums = (...a: Parameters<typeof staySums>) => staySums(...a).map((s) => Object.values(s));
  assert.deepEqual(sums(3, 119931, 399000, 1), [['1박', '39,977원'], ['3박', '119,931원'], ['항공권 합쳐 1인', '518,900원']]);
  // 여럿이면 모두가 낼 값을 먼저, 한 사람 몫은 작게 적어요.
  assert.deepEqual(sums(3, 258048, 299000, 5), [['1박', '86,016원'], ['3박', '258,048원'], ['항공권 합쳐 5명', '1,753,048원', '1인 350,600원']]);
  // 하룻밤이면 1박 값과 묵는 동안의 값이 같아서 한 번만 적어요.
  assert.deepEqual(sums(1, 80000, 400000, 1), [['1박', '80,000원'], ['항공권 합쳐 1인', '480,000원']]);
  // 다시 찾으니 안 보이는 표의 값과는 합치지 않아요.
  assert.deepEqual(sums(3, 258048, undefined, 5), [['1박', '86,016원'], ['3박', '258,048원']]);
});
test('방을 어떻게 나누는지, 무엇을 견준 값인지 인원에 맞게 적는다', () => {
  assert.deepEqual([splitLabel([[5, 1]]), splitLabel([[3, 1], [2, 1]]), splitLabel([[2, 3]])], ['객실 1개에 5명', '3인실 1개 + 2인실 1개', '2인실 3개']);
  assert.deepEqual([1, 2, 4].map(roomNote), ['혼자 쓰는 객실 1개 값이에요.', '둘이 함께 쓰는 객실 1개 값이에요.', '4명이 객실 1개에 묵거나 방을 나누는 것 가운데 더 싼 값이에요.']);
});
test('남은 좌석보다 사람이 많거나 몇 명부터 파는 표면, 함께 탈 수 없다고 알려 준다', () => {
  const say = (o: Partial<Deal>, people: number) => cantSeat({ ...deal({ id: 'x' }), ...o }, people);
  assert.deepEqual([say({ seats: 3 }, 5), say({ seats: 5 }, 5), say({}, 5), say({ minPeople: 2 }, 1), say({ minPeople: 2 }, 2)], ['이 표는 3석만 남아서 5명이 함께 탈 수 없어요.', '', '', '이 표는 2명부터 살 수 있어요.', '']);
});
test('숙소를 그 날짜로 잡은 까닭은 새벽에 오가거나 시각을 모를 때만 적는다', () => {
  const at = (o: Partial<Deal>) => { const n = nightsOf(byId([deal({ id: 'x', ...o })], ['x'], today)[0]); return n && stayWhy(n); };
  const day = { out: { dep: '09:00', arr: '12:00' }, back: { dep: '13:00' } }, early = { dep: '20:55', arr: '00:20', arrDayOffset: 1 }, leave = { dep: '01:20' };
  assert.equal(at(day), '');
  assert.equal(at({ ...day, out: early }), '새벽에 도착해서 전날 밤부터 잡았어요. 예약할 때 새벽에 도착한다고 적어 주세요.');
  assert.equal(at({ ...day, back: leave }), '새벽에 떠나서 그 전날까지 잡았어요.');
  assert.equal(at({ out: early, back: leave }), '새벽에 도착하고 새벽에 떠나서, 도착 전날 밤부터 떠나기 전날까지 잡았어요. 예약할 때 새벽에 도착한다고 적어 주세요.');
  assert.match(at({})!, /^도착 시각을 몰라서 1\.2\(토\)에 내리는 것으로 봤어요/);
});
test('판매처 화면에서 무엇을 다시 골라야 하는지 알려 준다', () => {
  const at = (source: Deal['source'], o: Partial<Deal> = {}) => guide(byId([deal({ id: 'x', source, ...o })], ['x'], today)[0]);
  assert.deepEqual(at('hanatour'), '열린 목록에서 1.2(토) 출발 진에어 표를 고르세요');
  assert.deepEqual(at('ttang'), '여러 날짜가 함께 나와요. 1.2(토) 출발편을 고르세요');
  assert.deepEqual(at('ybtour'), '오사카 표가 모두 나와요. 인천 출발, 1.2(토), 진에어 표를 찾으세요');
  assert.deepEqual(at('kiwi'), '이 표를 예약하는 화면이 바로 열려요');
  assert.deepEqual(at('myrealtrip'), '1.2(토) ~ 1.5(화)로 맞춰서 열려요. 진에어 표를 고르세요');
  assert.deepEqual(at('ttang', { departTo: '2027-01-21' }), '여러 날짜가 함께 나와요. 1.2(토) ~ 1.21(목) 가운데 떠날 날을 고르세요');
  // 편명을 알면 같은 항공사의 다른 비행기와 헷갈리지 않게 편명까지 적어요.
  const flight = { out: { dep: '21:45', flight: '이스타항공 ZE983' } };
  assert.deepEqual([at('myrealtrip', flight), at('jejudotcom', flight)], ['1.2(토) ~ 1.5(화)로 맞춰서 열려요. 이스타항공 ZE983 표를 고르세요', '열린 목록에서 1.2(토) 출발 이스타항공 ZE983 표를 고르세요']);
  assert.deepEqual([{ adult: 2, child: 0, infant: 0 }, { adult: 2, child: 1, infant: 1 }].map(again), ['인원도 성인 2명으로 다시 골라 주세요', '인원도 성인 2명, 소아 1명, 유아 1명으로 다시 골라 주세요']);
});
test('목록과 공유 글에는 아는 비행 시각만 적고, 날짜를 고르는 표는 파는 기간을 적는다', () => {
  const [fly, pick, home] = byId([
    deal({ id: '1', out: { dep: '20:10', arr: '23:00' }, back: { dep: '23:10', arr: '05:30', arrDayOffset: 1 }, usual: { price: 724000, airline: '진에어', depart: '2027-01-02', ret: '2027-01-05' } }),
    deal({ id: '2', departTo: '2027-01-21', priceIsFrom: true }), deal({ id: '3', to: 'CJU', stayDays: 2 }),
  ], ['1', '2', '3'], today);
  // 귀국은 돌아와서 내리는 날과 시각이에요. 떠나는 시각만 알면 그렇게 적어요.
  assert.deepEqual([fly, pick, home, { ...fly, back: { dep: '01:00' } }].map((h) => whenLines(h)), [['1.2(토) 20:10 출발', '1.6(수) 05:30 귀국'], ['1.2(토) ~ 1.21(목) 출발', '4일 일정'], ['1.2(토) 출발', '1.3(일) 복귀'], ['1.2(토) 20:10 출발', '1.5(화) 01:00 현지 출발']]);
  assert.deepEqual(whenLines(pick, true), ['1.2(토) 출발', '1.5(화) 귀국']);
  assert.equal(shareText(fly, 2), '인천에서 오사카, 왕복 1인 300,000원\n1.2(토) 20:10 출발, 1.6(수) 05:30 귀국 (진에어)\n2명 600,000원 · 연차 2일\n파는 곳: 땡처리닷컴');
  assert.equal(shareText(pick, 1), '인천에서 오사카, 왕복 1인 300,000원부터\n1.2(토) ~ 1.21(목) 출발, 4일 일정 (진에어)\n파는 곳: 땡처리닷컴');
});
test('요일, 여행 일수, 가는 날로 거르고, 날짜를 고르는 표는 파는 기간에 그날이 있으면 남긴다', () => {
  const hits = search([deal({ id: '토' }), deal({ id: '월수', departFrom: '2027-01-04', departTo: '2027-01-06', stayDays: 8 }), deal({ id: '모름', departFrom: '2027-01-04', departTo: '2027-01-15', stayDays: undefined })], q(), today);
  const ids = (f: Partial<typeof NO_FILTER>) => applyFilter(hits, { ...NO_FILTER, ...f }).map((h) => h.id).join();
  assert.deepEqual([{ dow: ['토'] }, { dow: ['화'] }, { dow: ['목', '일'] }, { stay: ['4'] }, { stay: ['4', '6'] }, { day: '2027-01-06' }, { day: '2027-01-06', stay: ['6'] }].map(ids), ['토,모름', '월수,모름', '모름', '토', '토,월수', '월수,모름', '월수']);
});
test('저장한 표와 공유받은 표는 번호로 다시 찾고, 떠날 날이 지난 표는 찾지 않는다', async () => {
  const l = [deal({ id: 'a' }), deal({ id: 'b', departFrom: '2026-12-01', departTo: '2026-12-22' }), deal({ id: 'c', departFrom: '2026-12-01', departTo: '2027-02-01' })];
  assert.deepEqual(byId(l, ['a', 'b', 'c', 'x'], today).map((h) => [h.id, h.depart, h.last, h.ret]), [['a', '2027-01-02', '2027-01-02', '2027-01-05'], ['c', today, '2027-02-01', '2026-12-26']]);
  const [a, c] = byId(l, ['a', 'c'], today);
  await togglePick(a, today);
  assert.deepEqual(await togglePick(c, today), [c, a]);
  assert.deepEqual(await togglePick(c, today), [a]);
  assert.deepEqual([[300000, 288000], [300000, 312000], [1, 1]].map(([was, now]) => change(was, now)), ['12,000원 내렸어요', '12,000원 올랐어요', '저장할 때와 같아요']);
  assert.equal(await loadMe(), undefined);
  await saveMe(q({ from: 'PUS', to: 'city:다낭', adult: 2 }));
  assert.deepEqual(await loadMe(), { q: { from: 'PUS', adult: 2, child: 0, infant: 0 }, budget: undefined });
  await saveMe(q({ from: 'PUS' }), 30);
  assert.equal((await loadMe())?.budget, 30);
});
test('저장한 조건은 오늘부터 찾은 기간이면 날마다 함께 밀리고, 정렬이 달라도 같은 조건으로 본다', async () => {
  const month = newResults(q({ to: 'city:다낭', adult: 2 }), 300000), fixed = { ...newResults(q({ start: '2027-01-08', end: '2027-01-11' })), sort: 'soon' as const };
  await toggleCond(month, today, [], 'A');
  assert.equal((await toggleCond(fixed, today, [], 'B')).length, 2);
  const at = async (day: string) => (await loadConds(day)).map((c) => [c.view.q.start, c.view.q.end, c.view.filter.maxPrice, c.seen]);
  assert.deepEqual(await at('2027-01-02'), [['2027-01-08', '2027-01-11', 0, 'B'], ['2027-01-02', '2027-02-01', 300000, 'A']]);
  // 정렬이나 펼친 상태가 달라도 같은 조건이면 저장한 것으로 봐요.
  const list = await loadConds(today);
  assert.deepEqual([condOf(list, { ...month, sort: 'save', shown: 90 }, today)?.seen, condOf(list, newResults(q()), today)], ['A', undefined]);
  await seeConds([[list[1].url, []]], 'C');
  assert.deepEqual((await loadConds(today)).map((c) => c.seen), ['B', 'C']);
  assert.equal((await toggleCond({ ...month, sort: 'save' }, today, [], 'D')).length, 1);
});
test('지난 방문은 30분 안에 다시 열면 그대로고, 처음 온 사람은 없다', async () => {
  assert.deepEqual([await lastVisit('2027-01-01T00:00:00.000Z'), await lastVisit('2027-01-01T00:20:00.000Z'), await lastVisit('2027-01-01T09:00:00.000Z'), await lastVisit('2027-01-01T09:10:00.000Z')],
    [undefined, undefined, '2027-01-01T00:20:00.000Z', '2027-01-01T00:20:00.000Z']);
});
test('예산 막대는 가장 싼 도시에서 시작하고, 고른 예산은 막대 밖이어도 그대로 둔다', () => {
  const c = (city: string, price: number, count = 1) => ({ city, price, count }) as CityDeal;
  const cities = [c('가', 205000), c('나', 300000, 2), c('다', 320000, 9), c('라', 340000, 5), c('마', 345000), c('바', 349000), c('사', 1500000)];
  assert.deepEqual(priceRange(cities), { min: 21, max: 100 });
  assert.equal(firstBudget(cities), 35);
  assert.equal(inBudget(cities, 35).length, 6);
  // 인원을 늘려 싼 표가 빠져도 예산을 몰래 올리지 않아요.
  assert.deepEqual([priceRange(cities, 15), priceRange(cities, 300), priceRange(cities, 50), priceRange([], 30)], [{ min: 15, max: 100 }, { min: 21, max: 300 }, { min: 21, max: 100 }, { min: 30, max: 30 }]);
  assert.deepEqual([priceRange([]), firstBudget([])], [{ min: 0, max: 0 }, 0]);
  assert.deepEqual([priceRange([c('가', 1200000)]), firstBudget([c('가', 1200000)])], [{ min: 120, max: 120 }, 120]);
});
test('첫 화면의 스티커는 예산에 가까운 도시를 표가 많은 순으로 고르고, 출발 미확정인 도시로는 모자란 자리만 채운다', () => {
  const c = (city: string, price: number, count = 1, unsure = false) => ({ city, price, count, unsure, low: { source: 'ttang' } }) as CityDeal;
  const names = (l: CityDeal[], budget: number, n: number) => showcase(l, budget, n).map((x) => x.city);
  const cities = [c('가', 205000), c('나', 300000, 2), c('다', 320000, 9), c('라', 340000, 5), c('마', 345000), c('바', 349000), c('사', 1500000)];
  assert.deepEqual(names(cities, 35, 4), ['다', '라', '나', '마']);
  assert.deepEqual(names([c('가', 320000, 9, true), c('나', 300000), c('다', 205000), c('라', 360000)], 35, 6), ['나', '다', '가']);
});
test('출발이 정해진 도시를 싼 순서로 먼저 놓고, 출발 미확정인 도시는 그 뒤에 둔다', () => {
  const c = (city: string, unsure: boolean) => ({ city, unsure }) as CityDeal;
  assert.deepEqual(sureFirst([c('옌타이', true), c('다낭', false), c('옌지', true), c('후쿠오카', false)]).map((x) => x.city), ['다낭', '후쿠오카', '옌타이', '옌지']);
});
test('만원 단위 가격은 실제보다 싸게 보이지 않는다', () => {
  assert.deepEqual([205000, 315100, 348480, 300000].map(man), ['20.5만원', '31.6만원', '34.9만원', '30만원']);
});
test('모든 도시에 스티커가 있고 남는 그림이 없다', () => {
  const files = readdirSync(new URL('../src/stickers/', import.meta.url)).sort();
  assert.deepEqual(files, ['ANY', 'NONE', ...CITIES.map((c) => c.codes[0])].map((n) => `${n}.svg`).sort());
});
test('하루가 지난 가격은 언제 확인한 값인지 알린다', () => {
  const at = '2026-12-25T00:00:00Z', after = (hours: number) => outdated(at, Date.parse(at) + hours * 3600_000);
  assert.deepEqual([after(24), after(25), outdated()], ['', '12월 25일 09:00 가격이라 지금은 다를 수 있어요', '']);
});
test('고른 조건만 이름표로 보여 주고, 이름표마다 그 조건만 풀 수 있다', () => {
  const l = conditions(q({ directOnly: true, leave: 1, by: '21:00' }), { ...NO_FILTER, dow: ['금', '토'], stay: ['4'], bag: ['in'], maxPrice: 300000, day: '2027-01-02' });
  assert.deepEqual(l.map((c) => c.label), ['30만원 이하', '1.2(토) 출발', '금, 토 출발', '4~5일', '직항만', '연차 1일까지', '밤 9시까지 도착', '부치는 짐 포함']);
  assert.deepEqual([l[2], l[4], l[5], l[6], l[7]].map(({ q, f }) => [q, f]), [[undefined, { dow: [] }], [{ directOnly: false }, undefined], [{ leave: undefined }, undefined], [{ by: undefined }, undefined], [undefined, { bag: [] }]]);
  assert.deepEqual(conditions(q(), NO_FILTER), []);
});
test('연차 적은순은 시각을 몰라 셀 수 없는 표를 뒤로 보내고, 새로 나온순은 처음부터 있던 표를 뒤로 보낸다', () => {
  const day = { departFrom: '2027-01-08', departTo: '2027-01-08', out: { dep: '10:00', arr: '12:00' }, back: { dep: '14:00', arr: '18:00' } };
  const l = search([deal({ id: '모름', price: 1 }), deal({ id: '이틀', ...day, stayDays: 4, price: 2, since: '2026-12-22T00:00:00Z' }), deal({ id: '하루', ...day, stayDays: 3, price: 3, since: '2026-12-23T00:00:00Z' })], q(), today);
  assert.deepEqual((['price', 'leave', 'new', 'soon'] as const).map((s) => sorted(l, s).map((h) => h.id)), [['모름', '이틀', '하루'], ['하루', '이틀', '모름'], ['하루', '이틀', '모름'], ['모름', '이틀', '하루']]);
});
