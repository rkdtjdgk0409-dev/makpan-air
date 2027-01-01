import test from 'node:test';
import assert from 'node:assert/strict';
import { overview } from '../shared/search.ts';
import type { Deal, Query } from '../shared/types.ts';
import { pool, showcase, startBudget } from '../src/budget.ts';
import { shifts } from '../src/daily.ts';
import { applyFilter, NO_FILTER } from '../src/filter.ts';
import { eased, heroOf, raise, reach } from '../src/reach.ts';
import { relax } from '../src/relax.ts';
import { plainQuery } from '../src/view.ts';

const today = '2027-01-01';
let n = 0;
const deal = (to: string, price: number, o: Partial<Deal> = {}): Deal => ({
  id: String(n++), source: 'ttang', airline: '진에어', from: 'PUS', to, departFrom: '2027-01-07', departTo: '2027-01-07',
  trip: 'round', stayDays: 4, price, url: 'https://example.com', collectedAt: '2027-01-01T00:00:00Z', ...o,
});
const regular = (to: string, price: number, o: Partial<Deal> = {}) => deal(to, price, { source: 'kiwi', ...o });
const q = (o: Partial<Query> = {}): Query => ({ ...plainQuery(today), from: 'PUS', ...o });
/** 1.7(목) 밤에 떠나 1.10(일) 아침에 돌아오면 연차 하루예요. */
const night = { out: { dep: '21:55', arr: '23:55' }, back: { dep: '02:40', arr: '06:10' } };

test('첫 화면은 땡처리와 일반 항공권을 따로 세고, 두 종류에 다 있는 도시는 전체에서 한 번만 센다', () => {
  const l = [deal('TPE', 290000), regular('TPE', 280500), regular('PVG', 246907), regular('CJU', 90000), deal('DAD', 400000), regular('KIX', 310000)];
  const at = (o: Partial<Query>, budget: number) => reach(overview(l, q(o), today, []), budget);
  assert.deepEqual(at({}, 30), { total: 3, bulk: 1, normal: 3, abroad: 2, home: 1, untimed: 0 });
  // 땡처리만 보고 있어도 일반 항공권으로 갈 수 있는 곳을 세어 둬요. 해외와 국내는 지금 갈 수 있는 곳에서 나눠요.
  assert.deepEqual(at({ bulkOnly: true }, 30), { total: 1, bulk: 1, normal: 3, abroad: 1, home: 0, untimed: 0 });
  assert.deepEqual(at({ bulkOnly: true }, 28), { total: 0, bulk: 0, normal: 2, abroad: 1, home: 1, untimed: 0 });
  // 연차로 찾으면 비행 시각을 몰라서 뺀 표를 예산 안에서만 세요.
  assert.deepEqual(reach(overview([...l, regular('FUK', 200000, night)], q({ leave: 1 }), today, []), 30), { total: 1, bulk: 0, normal: 1, abroad: 1, home: 0, untimed: 4 });
});
test('첫 화면은 땡처리가 없으면 일반 항공권을 알려 주고, 땡처리만 보기로 했으면 끄기 전까지 그대로 둔다', () => {
  const l = [deal('DAD', 400000), regular('TPE', 280500), regular('PVG', 246907)];
  const at = (o: Partial<Query>, budget: number, all = l) => heroOf(overview(all, q(o), today, []), budget);
  assert.deepEqual([at({}, 50), at({}, 30), at({}, 20), at({}, 30, [])], ['all', 'normal', 'low', 'none']);
  assert.deepEqual([at({ bulkOnly: true }, 50), at({ bulkOnly: true }, 30), at({ bulkOnly: true }, 20), at({ bulkOnly: true }, 30, l.slice(1)), at({ bulkOnly: true }, 30, [])], ['all', 'wait', 'low', 'wait', 'none']);
  // 막대는 땡처리만 볼 때 땡처리가 하나도 없어도 일반 항공권의 값으로 움직여요.
  assert.deepEqual(pool(overview(l.slice(1), q({ bulkOnly: true }), today, [])).map((c) => c.city), ['상하이', '타이베이']);
});
test('처음 놓는 예산은 땡처리로 여섯 곳 이상 갈 수 있으면 땡처리로, 아니면 모든 표로 정한다', () => {
  const six = ['KIX', 'FUK', 'NRT', 'DAD', 'BKK', 'CEB'], cheap = six.map((to) => regular(to, 150000)), info = (l: Deal[]) => overview(l, q(), today, []);
  assert.deepEqual([startBudget(info([...six.map((to) => deal(to, 340000)), ...cheap])), startBudget(info([deal('KIX', 340000), ...cheap])), startBudget(info([]))], [34, 15, 0]);
});
test('땡처리가 없을 때 첫 화면은 조건 하나만 바꾼 검색과, 예산을 얼마나 올리면 되는지 알려 준다', () => {
  assert.deepEqual(eased(q({ leave: 1, directOnly: true }), today).map((e) => [e.label, e.q.leave, e.q.directOnly, e.q.end]), [['연차 조건 풀기', undefined, true, '2027-01-31'], ['직항 조건 풀기', 1, false, '2027-01-31'], ['기간을 60일로 넓히기', 1, true, '2027-03-02']]);
  assert.deepEqual(eased(q({ end: '2027-03-02' }), today), []);
  const { bulk } = overview([deal('DAD', 341000), deal('CEB', 348000), deal('KIX', 290000, { confirmed: false }), deal('BKK', 500000)], q(), today, []);
  assert.deepEqual([raise(bulk, 20), raise(bulk.slice(1), 30), raise(bulk, 30), raise([], 30)], [{ budget: 29, cities: 1, over: 90000 }, { budget: 35, cities: 2, over: 41000 }, undefined, undefined]);
});
test('첫 화면의 그림은 출발이 정해진 땡처리, 일반 항공권, 미확정 순서로 붙인다', () => {
  const l = [regular('TPE', 290000), deal('DAD', 280000), deal('CEB', 285000, { confirmed: false }), regular('PVG', 246907), deal('KIX', 200000)];
  assert.deepEqual(showcase(overview(l, q(), today, []).cities, 30, 5).map((c) => c.city), ['다낭', '오사카', '상하이', '타이베이', '세부']);
});
test('땡처리가 없을 때는 조건 하나만 바꾼 땡처리를 몇 곳이고 얼마인지 함께 알려 준다', () => {
  const l = [deal('DAD', 290000, { back: { dep: '23:00', arr: '05:00', arrDayOffset: 1 }, out: { dep: '09:00', arr: '12:00' } }), deal('CEB', 280000), deal('KIX', 345000, night), deal('FUK', 200000, { ...night, from: 'ICN' }), regular('TPE', 250000, night)];
  const at = (o: Partial<Query>, max: number) => relax(l, q({ bulkOnly: true, ...o }), { ...NO_FILTER, maxPrice: max }, today).map((r) => [r.label, r.cities, r.low, r.over]);
  assert.deepEqual(at({ leave: 1 }, 300000), [['연차 조건 풀기', 2, 280000, undefined], ['일반 항공권까지 보기', 1, 250000, undefined], ['예산을 35만원으로 올리기', 1, 345000, 45000], ['다른 출발지까지 보기', 1, 200000, undefined]]);
  // 돌아오는 시각도 조건 하나예요.
  assert.deepEqual(at({ by: '05:30' }, 300000).map(([label]) => label), ['돌아오는 시각 조건 풀기']);
});
test('부치는 짐이 필요하면 값에 짐이 든 표만 남긴다', () => {
  const hits = overview([regular('TPE', 1), regular('PVG', 2, { notes: ['부치는 짐은 값에 들어 있지 않아요'] }), deal('DAD', 3)], q(), today, []).cities.map((c) => c.low);
  assert.deepEqual(applyFilter(hits, { ...NO_FILTER, bag: ['in'] }).map((h) => h.to), ['TPE']);
});
test('날짜가 정해졌거나 한 주 안을 찾을 때만 하루 앞뒤로 옮긴 조건을 만들고, 지난 날로는 옮기지 않는다', () => {
  const at = (o: Partial<Query>) => shifts(q(o), today).map((s) => [s.by, s.q.start, s.q.end, s.q.dateMode]);
  assert.deepEqual(at({ dateMode: 'exact', start: '2027-01-07', end: '2027-01-10' }), [[-1, '2027-01-06', '2027-01-09', 'exact'], [1, '2027-01-08', '2027-01-11', 'exact']]);
  assert.deepEqual(at({ start: '2027-01-08', end: '2027-01-11' }).length, 2);
  assert.deepEqual([at({}), at({ dateMode: 'exact', start: today, end: '2027-01-04' })], [[], [[1, '2027-01-02', '2027-01-05', 'exact']]]);
  // 도시를 고른 뒤에는 가는 날마다 최저가가 나와서 옮겨 볼 것이 없어요.
  assert.deepEqual(at({ to: 'city:다낭', start: '2027-01-08', end: '2027-01-11' }), []);
});
