import test from 'node:test';
import assert from 'node:assert/strict';
import { partyPath } from '../shared/party.ts';
import { quickAsks } from '../shared/quick.ts';
import { overview, search } from '../shared/search.ts';
import type { Hit } from '../shared/types.ts';
import { budgetShortcuts } from '../src/budget.ts';
import { compareRows, extraNight, askText } from '../src/compare.ts';
import { listOf } from '../src/list.ts';
import { original, priceNote, Quotes } from '../src/quotes.ts';
import { fromUrl, newResults, plainQuery, toUrl } from '../src/view.ts';

const today = '2027-01-02', q = { ...plainQuery(today), from: 'PUS', adult: 2 };
const h: Hit = {
  id: 'a', source: 'kiwi', airline: '이스타항공', from: 'PUS', to: 'KMJ', trip: 'round',
  depart: '2027-01-08', last: '2027-01-08', departFrom: '2027-01-08', departTo: '2027-01-08', ret: '2027-01-10',
  stayDays: 3, out: { flight: '이스타항공 ZE967', dep: '11:55', arr: '13:25' }, back: { flight: '이스타항공 ZE968', dep: '14:30', arr: '15:55' },
  price: 278918, url: 'https://example.com', collectedAt: '2027-01-01T04:00:00Z',
};
const at = new Date().toISOString(), path = partyPath(h, q)!;
const trip = { key: 'ZE0967/ZE0968', airline: h.airline, out: h.out!, back: h.back!, direct: true, url: h.url, price: 543721, bag: false };
const other = { ...h, id: 'b', to: 'TPE', price: 276000 };

test('세 장 중 한 장을 다시 확인해도 목록, 홈, 비교에 같은 인원 가격을 적용한다', async () => {
  const quotes = new Quotes();
  let requests = 0;
  const get = async () => { requests++; return { at, trips: [trip] }; };
  await Promise.all([quotes.ask(path, get), quotes.ask(path, get)]);
  assert.equal(requests, 1);
  const shown = quotes.project([other, h, { ...other, id: 'c', to: 'FUK' }], q);
  assert.deepEqual(shown.map((x) => x.id), ['a', 'b', 'c']);
  assert.equal(priceNote(shown[0]), '인원 확인가');
  assert.equal(original(shown[0]), h);
  assert.equal(quotes.get(shown[0], { ...q, adult: 4 }).state, 'idle');
  assert.equal(quotes.get({ ...h, back: { ...h.back, flight: 'ZE969' } }, q).state, 'missing');
  assert.equal(overview([h, other], q, today, [], (l) => quotes.project(l, q)).cities[0].price, 543721 / 2);
  const rows = compareRows(shown, q, today, { costs: [{ stay: 156216, fresh: true }] });
  assert.equal(rows[0].cells[0], '699,937원');
  assert.equal(h.price, 278918);
});

test('만료되거나 더 오래된 답은 새 가격으로 쓰지 않는다', async () => {
  const quotes = new Quotes();
  await quotes.ask(path, async () => ({ at, trips: [trip] }));
  assert.equal(quotes.get(h, q, Date.parse(at) + 600001).state, 'expired');
  await quotes.ask(path, async () => ({ at: h.collectedAt, trips: [trip] }));
  assert.equal(quotes.get(h, q).state, 'failed');
  assert.equal(priceNote(quotes.project([h], q)[0]), '가격 확인 필요');
});

test('4명이 함께 탈 수 없는 2석짜리 표는 최저가, 예산, 공유에서 제외한다', () => {
  const small = { ...h, seats: 2, price: 68100 }, costs = [{ stay: 169000 }, { stay: 169000 }];
  const rows = compareRows([small, other], { ...q, adult: 4 }, today, { costs, cap: 800000 });
  assert.equal(rows[0].cells[0], '좌석 부족');
  assert.ok(rows.every((r) => !r.best?.[0]));
  assert.doesNotMatch(askText([small], costs, 4), /441,400원|272,400원/);
});

test('짐이 빠졌거나 미확인이면 남는 예산과 최저가를 확정하지 않는다', () => {
  const costs = [{ flight: 604455, stay: 156216, bag: false }, { stay: 156216 }];
  const rows = compareRows([h, { ...other, source: 'myrealtrip' }], q, today, { costs, bag: true, cap: 800000 });
  assert.match(rows[0].cells[0], /짐값 제외/);
  assert.match(rows[0].cells[1], /짐값 미확인/);
  assert.deepEqual(rows[0].best, [false, false]);
  assert.deepEqual(rows[1].cells, ['예산 충족 미정', '예산 충족 미정']);
});

test('같은 출발편의 1박 연장 비용과 실제 체류 시간만 계산한다', () => {
  const long = { ...h, ret: '2027-01-11', stayDays: 4 };
  const costs = [{ nights: 2, stay: 110000 }, { nights: 3, stay: 160400, bag: false }];
  assert.match(extraNight([h, long], costs, 2)!, /24시간 더 체류.*50,400원 추가/);
  assert.equal(extraNight([h, long], costs, 2, true), undefined);
  assert.equal(extraNight([h, { ...long, from: 'ICN' }], costs, 2), undefined);
});

test('주말 바로가기는 현재 예산 안의 도시만 세고 별도로 예산을 풀 수 있다', () => {
  const query = { ...q, leave: 1 }, deals = [h, { ...other, price: 300001 }, { ...h, id: 'c', price: 310000 }];
  const [week] = budgetShortcuts(quickAsks(query, today), overview(deals, query, today, []), 30);
  assert.deepEqual([week.n, week.more, week.max, week.q.leave, week.q.adult], [1, 2, 300000, 1, 2]);
  assert.equal(listOf(newResults(week.q, week.max), search(deals, week.q, today)).cities!.length, week.n);
});

test('해외 검색은 국내와 미확정 표를 빼고 일반과 땡처리를 함께 가격순으로 보여 준다', () => {
  const v = newResults({ ...q, to: 'region:해외', sureOnly: true });
  const rows = search([h, { ...other, id: 'bulk', price: 320000, source: 'ttang' }, { ...h, id: 'dom', to: 'GMP' }, { ...h, id: 'wait', confirmed: false }], v.q, today);
  assert.deepEqual(listOf(v, rows).rows.map((x) => x.id), ['a', 'bulk']);
  const url = toUrl({ ...v, tab: 'bulk' });
  assert.equal(fromUrl(new URLSearchParams(url), today)?.tab, 'bulk');
});
