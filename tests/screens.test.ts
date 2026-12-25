import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { byCity, byId, overview, search } from '../shared/search.ts';
import { CITIES, citiesIn, cityIn, POPULAR, toLabel } from '../shared/places.ts';
import { parseQuery, toParams } from '../shared/query.ts';
import { firstBudget, inBudget, priceRange, showcase } from '../src/budget.ts';
import { applyFilter, NO_FILTER } from '../src/filter.ts';
import { man, outdated, shareText, versus, whenLines } from '../src/format.ts';
import { change, loadMe, loadPicks, saveMe, togglePick } from '../src/kept.ts';
import { fromUrl, newResults, toUrl } from '../src/view.ts';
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

test('공항이 둘인 도시는 하나로 묶고 최저가, 표 수, 가장 빠른 출발일을 센다', () => {
  const hits = search([deal({ to: 'NRT', price: 400000 }), deal({ to: 'HND', price: 350000, departFrom: '2027-01-05', departTo: '2027-01-05' }), deal()], q(), today);
  assert.deepEqual(byCity(hits), [
    { city: '오사카', count: 1, price: 300000, soonest: '2027-01-02', unsure: false, bulk: true, save: 0 },
    { city: '도쿄', count: 2, price: 350000, soonest: '2027-01-02', unsure: false, bulk: true, save: 0 },
  ]);
  const unsure = (...l: [number, boolean][]) => byCity(search(l.map(([price, confirmed]) => deal({ price, confirmed })), q(), today).reverse())[0].unsure;
  assert.deepEqual([unsure([1, false], [2, true]), unsure([1, true], [2, false]), unsure([1, false], [1, true])], [true, false, false]);
  assert.equal(search([deal({ to: 'HND' }), deal()], q({ to: 'city:도쿄' }), today).length, 1);
  assert.deepEqual([cityIn('city:도쿄'), cityIn('NRT'), cityIn('region:일본'), cityIn('')], ['도쿄', '도쿄', undefined, undefined]);
  assert.deepEqual(['city:도쿄', 'region:일본', ''].map(toLabel), ['도쿄', '일본 어디든지', '어디든지']);
});
test('첫 화면 요약은 도착지를 무시하고, 2주 안에만 떠나고 출발이 정해진 표를 도시마다 하나씩 고른다', () => {
  const o = overview([
    deal({ to: 'GUM', price: 500000 }), deal({ to: 'GUM', price: 450000, departFrom: '2027-01-04', departTo: '2027-01-04' }),
    deal({ price: 200000, departTo: '2027-03-01' }), deal({ to: 'FUK', price: 600000, departFrom: '2026-12-30', departTo: '2026-12-31' }),
    deal({ to: 'FUK', price: 700000, confirmed: false }),
  ], q({ to: 'city:다낭' }), today, []);
  assert.equal(o.total, 5);
  assert.deepEqual(o.cities.map((c) => c.city), ['오사카', '괌', '후쿠오카']);
  assert.deepEqual(o.soon.map((h) => [h.to, h.price]), [['FUK', 600000], ['GUM', 450000]]);
  assert.equal(overview([deal({ confirmed: false })], q(), today, []).soon.length, 0);
});
test('첫 화면은 일반 항공권보다 싼 땡처리 표, 땡처리 표, 일반 항공권 순서로 있는 것만 보여 준다', () => {
  const jeju = deal({ source: 'jejudotcom', from: 'GMP', to: 'CJU', price: 55900 });
  const view = (...l: Deal[]) => { const o = overview(l, q(), today, []); return [o.bulk, o.total, o.wall.map((c) => c.city), o.cities.map((c) => [c.city, c.bulk]), o.soon.length]; };
  assert.deepEqual(view(jeju, deal()), [true, 1, ['오사카'], [['제주', false], ['오사카', true]], 1]);
  assert.deepEqual(view(jeju), [false, 1, ['제주'], [['제주', false]], 1]);
  const usual = (price: number) => ({ price, airline: '진에어', depart: '2027-01-05', ret: '2027-01-08' }), at = (...l: Deal[]) => { const o = overview(l, q(), today, []); return [o.bulk, o.cheaper, o.wall.map((c) => c.city)]; };
  const less = deal({ to: 'GUM', usual: usual(1e7) }), more = deal({ usual: usual(1) });
  assert.deepEqual([at(jeju, more, less), at(jeju, more), at(jeju), at()], [[true, true, ['괌']], [true, false, ['오사카']], [false, false, ['제주']], [false, false, []]]);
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
  const v = { ...newResults(x, 350000, 'save'), grouped: false };
  v.filter = { ...v.filter, airline: ['진에어', '제주항공'], source: ['ttang'], dow: ['금', '토'], stay: ['4'], day: '2027-01-02' };
  assert.deepEqual(fromUrl(new URLSearchParams(toUrl(v))), v);
  assert.equal(fromUrl(new URLSearchParams('')), undefined);
  const odd = fromUrl(new URLSearchParams(`${toParams(x)}&sort=toString&day=내일`));
  assert.deepEqual([odd?.sort, odd?.filter], ['price', NO_FILTER]);
});
test('많이 싼 표는 일반 항공권보다 싼 비율로 도시마다 하나씩 고르고, 적힌 가격으로 떠날 수 있는 표만 넣는다', () => {
  const at = (price: number, normal: number, o: Partial<Deal> = {}) => deal({ price, usual: { price: normal, airline: '진에어', depart: '2027-01-02', ret: '2027-01-05' }, ...o });
  const l = [at(300000, 400000), at(500000, 1000000, { to: 'GUM' }), at(450000, 500000, { to: 'GUM' }), at(100000, 1000000, { to: 'DAD', confirmed: false }), at(100000, 1000000, { to: 'HAN', departTo: '2027-03-01' }), at(200000, 100000, { to: 'CEB' })];
  assert.deepEqual(overview(l, q(), today, []).best.map((h) => [h.to, h.price]), [['GUM', 500000], ['KIX', 300000]]);
  assert.deepEqual(byCity(search(l, q(), today)).map((c) => [c.city, c.save]), [['다낭', 0.9], ['하노이', 0.9], ['세부', 0], ['오사카', 0.25], ['괌', 0.5]]);
});
test('일반 항공권과 견준 말은 실제보다 싸 보이지 않는다', () => {
  assert.deepEqual([undefined, 0.589, 0.004, 0, -0.001, -0.25].map(versus), ['', '일반보다 58% 싸요', '일반과 비슷해요', '일반과 비슷해요', '일반보다 1% 비싸요', '일반보다 25% 비싸요']);
});
test('목록과 공유 글에는 아는 비행 시각만 적고, 날짜를 고르는 표는 파는 기간을 적는다', () => {
  const [fly, pick, home] = byId([
    deal({ id: '1', out: { dep: '20:10' }, back: { dep: '01:00' }, usual: { price: 724000, airline: '진에어', depart: '2027-01-02', ret: '2027-01-05' } }),
    deal({ id: '2', departTo: '2027-01-21', priceIsFrom: true }), deal({ id: '3', to: 'CJU', stayDays: 2 }),
  ], ['1', '2', '3'], today);
  assert.deepEqual([fly, pick, home].map((h) => whenLines(h)), [['1.2(토) 20:10 출발', '1.5(화) 01:00 귀국'], ['1.2(토) ~ 1.21(목) 출발', '4일 일정'], ['1.2(토) 출발', '1.3(일) 복귀']]);
  assert.deepEqual(whenLines(pick, true), ['1.2(토) 출발', '1.5(화) 귀국']);
  assert.equal(shareText(fly), '인천에서 오사카, 왕복 300,000원\n1.2(토) 20:10 출발, 1.5(화) 01:00 귀국 (진에어)\n같은 날짜 일반 항공권보다 58% 싸요\n파는 곳: 땡처리닷컴');
  assert.equal(shareText(pick), '인천에서 오사카, 왕복 300,000원부터\n1.2(토) ~ 1.21(목) 출발, 4일 일정 (진에어)\n파는 곳: 땡처리닷컴');
});
test('요일, 여행 일수, 가는 날로 거르고, 날짜를 고르는 표는 파는 기간에 그날이 있으면 남긴다', () => {
  const hits = search([deal({ id: '토' }), deal({ id: '월수', departFrom: '2027-01-04', departTo: '2027-01-06', stayDays: 8 }), deal({ id: '모름', departFrom: '2027-01-04', departTo: '2027-01-15', stayDays: undefined })], q(), today);
  const ids = (f: Partial<typeof NO_FILTER>) => applyFilter(hits, { ...NO_FILTER, ...f }).map((h) => h.id).join();
  assert.deepEqual([{ dow: ['토'] }, { dow: ['화'] }, { dow: ['목', '일'] }, { stay: ['4'] }, { stay: ['4', '6'] }, { day: '2027-01-06' }, { day: '2027-01-06', stay: ['6'] }].map(ids), ['토,모름', '월수,모름', '모름', '토', '토,월수', '월수,모름', '월수']);
});
test('저장한 표와 공유받은 표는 번호로 다시 찾고, 떠날 날이 지난 표는 빠진다', async () => {
  const l = [deal({ id: 'a' }), deal({ id: 'b', departFrom: '2026-12-01', departTo: '2026-12-22' }), deal({ id: 'c', departFrom: '2026-12-01', departTo: '2027-02-01' })];
  assert.deepEqual(byId(l, ['a', 'b', 'c', 'x'], today).map((h) => [h.id, h.depart, h.last, h.ret]), [['a', '2027-01-02', '2027-01-02', '2027-01-05'], ['c', today, '2027-02-01', '2026-12-26']]);
  const [a, c] = byId(l, ['a', 'c'], today);
  await togglePick(a, today);
  assert.deepEqual(await togglePick(c, today), [c, a]);
  assert.deepEqual(await loadPicks('2027-01-03'), [c]);
  assert.deepEqual(await togglePick(c, today), [a]);
  assert.deepEqual([[300000, 288000], [300000, 312000], [1, 1]].map(([was, now]) => change(was, now)), ['12,000원 내렸어요', '12,000원 올랐어요', '저장할 때와 같아요']);
  assert.equal(await loadMe(), undefined);
  await saveMe(q({ from: 'PUS', to: 'city:다낭', adult: 2 }));
  assert.deepEqual(await loadMe(), { from: 'PUS', adult: 2, child: 0, infant: 0 });
});
test('예산 막대는 가장 싼 도시에서 시작하고, 가까운 가격의 도시부터 보여 준다', () => {
  const c = (city: string, price: number, count = 1): CityDeal => ({ city, price, count, soonest: today, unsure: false, bulk: true, save: 0 });
  const cities = [c('가', 205000), c('나', 300000, 2), c('다', 320000, 9), c('라', 340000, 5), c('마', 345000), c('바', 349000), c('사', 1500000)];
  assert.deepEqual(priceRange(cities), { min: 21, max: 100 });
  assert.equal(firstBudget(cities), 35);
  assert.equal(inBudget(cities, 35).length, 6);
  assert.deepEqual(showcase(cities, 35, 4).map((x) => x.city), ['다', '라', '나', '마']);
  assert.deepEqual([priceRange([]), firstBudget([])], [{ min: 0, max: 0 }, 0]);
  assert.deepEqual([priceRange([c('가', 1200000)]), firstBudget([c('가', 1200000)])], [{ min: 120, max: 120 }, 120]);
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
