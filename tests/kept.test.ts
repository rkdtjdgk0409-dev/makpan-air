import test from 'node:test';
import assert from 'node:assert/strict';
import { byId, search } from '../shared/search.ts';
import type { Deal, Query } from '../shared/types.ts';
import { condOf, glance, loadConds, loadPicks, mergeNews, newsOf, newsText, pickNews, seeConds, seePicks, toggleCond, togglePick, type Kept } from '../src/kept.ts';
import { newResults, plainQuery } from '../src/view.ts';

const today = '2027-01-01';
const deal = (id: string, price: number, o: Partial<Deal> = {}): Deal => ({
  id, source: 'ttang', airline: '진에어', from: 'PUS', to: 'TPE', departFrom: '2027-01-07', departTo: '2027-01-07',
  trip: 'round', stayDays: 4, price, url: 'https://example.com', collectedAt: '2027-01-01T00:00:00Z', ...o,
});
const q = (o: Partial<Query> = {}): Query => ({ ...plainQuery(today), from: 'PUS', ...o });
const hits = (...l: Deal[]) => search(l, q(), today);

test('저장한 조건은 지난번에 본 표와 견줘, 새 표와 내린 표, 오른 표, 마감된 표를 따로 센다', () => {
  const was = glance(hits(deal('그대로', 250000), deal('내린', 280000), deal('오른', 200000), deal('예산 넘음', 290000), deal('사라진', 240000), deal('지난 날', 100000, { departFrom: today, departTo: today })));
  const now = hits(deal('그대로', 250000), deal('내린', 260000), deal('오른', 210000), deal('예산 넘음', 320000), deal('새로', 270000, { since: '2027-01-01T05:00:00Z' }), deal('비싼 새 표', 310000, { since: '2027-01-01T05:00:00Z' }), deal('전부터', 275000, { since: '2026-12-30T00:00:00Z' }));
  const n = newsOf(now, { seen: '2027-01-01T01:00:00Z', was }, 300000, '2027-01-02'), ids = (l: { h: { id: string }; was: number }[]) => l.map((x) => [x.h.id, x.was]);
  // 예산을 넘는 표는 새로 나왔거나 내렸다고 알리지 않아요. 떠나는 날이 지난 표는 마감으로 세지 않아요.
  assert.deepEqual([n.fresh.map((h) => h.id), ids(n.down), ids(n.up), n.gone], [['새로'], [['내린', 280000]], [['오른', 200000], ['예산 넘음', 290000]], ['사라진']]);
  // 예전 버전에서 저장한 조건에는 지난번 값이 없어서 새 표만 세요.
  assert.deepEqual(newsOf(now, { seen: '2027-01-01T01:00:00Z' }, 0, today), { fresh: now.filter((h) => h.id.includes('새')).sort((a, b) => a.price - b.price), down: [], up: [], gone: [] });
});
test('조건을 저장하거나 목록을 볼 때마다 싼 표 마흔 개의 값을 함께 남긴다', async () => {
  const view = newResults(q(), 300000), many = hits(...Array.from({ length: 50 }, (_, i) => deal(`표${i}`, 200000 + i)));
  const [c] = await toggleCond(view, today, glance(many), 'A');
  assert.deepEqual([c.seen, c.was?.length, c.was?.[0]], ['A', 40, ['표0', 200000, '2027-01-07']]);
  await seeConds([[c.url, glance(hits(deal('하나', 1)))]], 'B');
  assert.deepEqual((await loadConds(today)).map(({ seen, was }) => [seen, was]), [['B', [['하나', 1, '2027-01-07']]]]);
  assert.deepEqual(await toggleCond(view, today), []);
});
test('어디든지로 저장한 조건은 도시마다 가장 싼 표부터 남겨서, 값이 싼 한 도시만 지켜보지 않는다', () => {
  const cju = Array.from({ length: 45 }, (_, i) => deal(`제주${i}`, 60000 + i, { to: 'CJU' }));
  const was = glance(hits(...cju, deal('타이베이 비싼 표', 300000), deal('타이베이', 280000), deal('홍콩', 270000, { to: 'HKG' })));
  assert.deepEqual([was.length, was.slice(0, 4).map(([id]) => id), was.some(([id]) => id === '타이베이 비싼 표')], [40, ['제주0', '홍콩', '타이베이', '제주1'], false]);
});
test('정해 둔 날짜가 지난 조건은 사라지지 않고 다음 주말로 바꿔 열 수 있다', async () => {
  const fixed = newResults(q({ to: 'city:다낭', start: '2027-01-08', end: '2027-01-11' }), 300000);
  await toggleCond(fixed, today, [], 'A');
  const at = async (day: string) => (await loadConds(day)).map((c) => [c.past, c.view.q.start, c.view.q.end, c.view.q.to, c.view.filter.maxPrice, c.view.moved]);
  assert.deepEqual(await at('2027-01-09'), [[undefined, '2027-01-09', '2027-01-11', 'city:다낭', 300000, undefined]]);
  assert.deepEqual(await at('2027-01-20'), [[true, '2027-01-29', '2027-02-01', 'city:다낭', 300000, undefined]]);
  // 지난 조건이 지금 보는 조건으로 잘못 표시되지 않아요.
  const [late] = await loadConds('2027-01-20');
  assert.equal(condOf([late], late.view, '2027-01-20'), undefined);
  assert.deepEqual(await toggleCond(late.url, '2027-01-20'), []);
});
test('저장한 표는 떠나는 날이 지나도 두 주 동안 남아 다음 주말을 찾아볼 수 있고, 지난번에 본 값을 기억한다', async () => {
  const [a, b] = byId([deal('a', 300000), deal('b', 200000, { departFrom: '2027-02-01', departTo: '2027-02-01' })], ['a', 'b'], today);
  await togglePick(a, today);
  await togglePick(b, today);
  assert.deepEqual((await loadPicks('2027-01-20')).map((h) => h.id), ['b', 'a']);
  assert.deepEqual((await loadPicks('2027-01-22')).map((h) => h.id), ['b']);
  // 저장한 값은 그대로 두고, 마지막으로 본 값만 따로 적어요.
  await seePicks([{ ...b, price: 180000 }], today);
  assert.deepEqual((await loadPicks(today)).map((h) => [h.id, h.price, h.lastPrice]), [['b', 200000, 180000], ['a', 300000, undefined]]);
});
test('저장한 표는 마지막으로 본 값과 견주고, 떠난 날이 지난 표는 소식에 넣지 않는다', () => {
  const [a, b, c, d, e] = hits(deal('a', 1000), deal('b', 2000), deal('c', 3000), deal('d', 4000), deal('e', 5000)) as Kept[];
  const n = pickNews([{ ...a, lastPrice: 900 }, { ...b, lastPrice: 2500 }, c, d, { ...e, departTo: '2026-12-30' }], [a, b, { ...c, price: 2900 }], today);
  assert.deepEqual([n.fresh, n.down.map((x) => [x.h.id, x.was]), n.up.map((x) => x.h.id), n.gone], [[], [['b', 2500], ['c', 3000]], ['a'], ['d']]);
});
test('첫 화면의 소식은 겹친 표를 한 번만 세고, 좋은 소식을 앞세운다', () => {
  const [a, b] = hits(deal('a', 1000), deal('b', 2000)), none = { fresh: [], down: [], up: [], gone: [] };
  const n = mergeNews([{ ...none, fresh: [a, b], gone: ['x'] }, { ...none, fresh: [a], down: [{ h: b, was: 2500 }], gone: ['x', 'y'] }]);
  assert.deepEqual(n, { fresh: 2, down: 1, up: 0, gone: 2 });
  assert.deepEqual(newsText(n, 2, 1), ['지난번 이후 새 표 2개 · 내린 표 1개', '사라진 표 2개']);
  assert.deepEqual(newsText({ fresh: 0, down: 0, up: 1, gone: 2 }, 2, 1), ['저장한 표 2개, 조건 1개', '지난번 이후 오른 표 1개 · 사라진 표 2개']);
  assert.deepEqual([newsText({ fresh: 0, down: 0, up: 0, gone: 0 }, 0, 1), newsText(undefined, 3, 0)], [['저장한 조건 1개', '지난번과 같아요'], ['저장한 표 3개', '']]);
});
