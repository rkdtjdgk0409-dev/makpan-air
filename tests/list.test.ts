import test from 'node:test';
import assert from 'node:assert/strict';
import { search } from '../shared/search.ts';
import type { Deal, Query } from '../shared/types.ts';
import { listOf } from '../src/list.ts';
import { newResults, plainQuery, type ResultsView } from '../src/view.ts';

const today = '2026-12-23';
const deal = (id: string, price: number, o: Partial<Deal> = {}): Deal => ({
  id, source: 'ttang', airline: '진에어', from: 'ICN', to: 'KMJ', departFrom: '2027-01-02', departTo: '2027-01-02',
  trip: 'round', stayDays: 4, price, url: 'https://example.com', collectedAt: '2026-12-23T00:00:00Z', ...o,
});
const regular = (id: string, price: number, o: Partial<Deal> = {}) => deal(id, price, { source: 'kiwi', ...o });
const DEALS = [
  deal('땡1', 286000), deal('땡2', 300000), deal('땡3', 410000), regular('일1', 289000), regular('일2', 295000), regular('일3', 420000),
  deal('후쿠오카 땡', 200000, { to: 'FUK' }), regular('오사카 일', 150000, { to: 'KIX' }), deal('괌 땡', 500000, { to: 'GUM' }),
];
const view = (o: Partial<ResultsView> = {}, q: Partial<Query> = {}): ResultsView => ({ ...newResults({ ...plainQuery(today), to: 'city:구마모토', ...q }), ...o });
const at = (v: ResultsView, deals = DEALS) => listOf(v, search(deals, v.q, today));
const ids = (l: { id: string }[]) => l.map((h) => h.id);

test('땡처리와 일반을 바꾸면, 옆에 펼친 표도 바뀐 목록의 첫 표가 된다', () => {
  // 땡처리 둘째 줄을 골라 둔 채로 탭을 바꿔요.
  const picked = view({ peek: '땡2', tab: 'bulk' });
  assert.deepEqual([ids(at(picked).rows), at(picked).lead?.id], [['땡1', '땡2', '땡3'], '땡2']);
  const normal = at({ ...picked, tab: 'normal' });
  assert.deepEqual([ids(normal.rows), normal.lead?.id], [['일1', '일2', '일3'], '일1']);
  // 돌아오면 골라 둔 표가 다시 목록에 있어서 그 표예요.
  assert.equal(at({ ...picked, tab: 'bulk' }).lead?.id, '땡2');
});
test('아무것도 고르지 않았으면 첫 표를, 표가 없거나 아직 받지 못했으면 아무 표도 펼치지 않는다', () => {
  assert.equal(at(view()).lead?.id, '땡1');
  assert.equal(at(view({}, { to: 'city:다낭' })).lead, undefined);
  assert.equal(listOf(view({ peek: '땡2' }), undefined).lead, undefined);
});
test('옆에 펼친 표는 언제나 목록에 보이는 줄이다', () => {
  // 더 보기를 누르기 전의 줄, 접어 둔 예산 밖의 줄은 보이지 않아요.
  assert.deepEqual([at(view({ tab: 'bulk', peek: '땡3', shown: 2 })).lead?.id, at(view({ tab: 'bulk', peek: '땡3', shown: 3 })).lead?.id], ['땡1', '땡3']);
  const capped = view({ tab: 'bulk', peek: '땡3', filter: { ...view().filter, maxPrice: 300000 } });
  assert.deepEqual([ids(at(capped).rows), ids(at(capped).beyond), at(capped).lead?.id, at({ ...capped, over: true }).lead?.id], [['땡1', '땡2'], ['땡3'], '땡1', '땡3']);
});
test('도시별로 볼 때도 땡처리와 일반을 나눠 세고, 도시마다 그 종류에서 가장 싼 표를 보여 준다', () => {
  const all = view({ filter: { ...view().filter, maxPrice: 300000 } }, { to: '' }), bulk = at({ ...all, tab: 'bulk' }), normal = at({ ...all, tab: 'normal' });
  assert.deepEqual([bulk.count, normal.count], [{ bulk: 2, normal: 2 }, { bulk: 2, normal: 2 }]);
  const names = (l?: { city: string; price: number }[]) => l?.map((c) => [c.city, c.price]);
  assert.deepEqual([names(bulk.cities), names(normal.cities)], [[['후쿠오카', 200000], ['구마모토', 286000]], [['오사카', 150000], ['구마모토', 289000]]]);
  // 예산을 넘는 도시는 따로 접어 둬요.
  assert.deepEqual([names(bulk.far), names(normal.far)], [[['괌', 500000]], []]);
  // 도시를 고르기 전에는 펼칠 표가 없어요.
  assert.equal(bulk.lead, undefined);
});
test('고른 종류의 표가 없으면 있는 쪽을 보여 준다', () => {
  const kind = (deals: Deal[], o: Partial<ResultsView> = {}) => at(view(o), deals).kind;
  assert.deepEqual([kind([regular('일', 1)]), kind([deal('땡', 1)], { tab: 'normal' }), kind([deal('땡', 1), regular('일', 1)]), kind([])], ['normal', 'bulk', 'all', 'bulk']);
  // 예산 안에는 없고 예산을 넘는 일반 항공권만 있을 때
  assert.equal(at(view({ filter: { ...view().filter, maxPrice: 100 } }), [regular('일', 200)]).kind, 'normal');
});
