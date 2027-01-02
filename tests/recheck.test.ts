import test from 'node:test';
import assert from 'node:assert/strict';
import type { Hit } from '../shared/types.ts';
import type { PartyFares } from '../shared/party.ts';
import { recheck, recheckText } from '../src/recheck.ts';

const h = {
  id: 'a', source: 'myrealtrip', airline: '이스타항공', from: 'PUS', to: 'TPE', trip: 'round', departFrom: '2027-01-07', departTo: '2027-01-07', depart: '2027-01-07', last: '2027-01-07', ret: '2027-01-10', stayDays: 4,
  price: 280500, url: 'https://old', collectedAt: '2027-01-01T12:10:00Z', out: { dep: '22:35', arr: '00:15', arrDayOffset: 1, flight: '이스타항공 ZE983' }, back: { dep: '03:00', arr: '06:10', flight: '이스타항공 ZE988' },
} as Hit;
const two = { adult: 2, child: 0, infant: 0 }, one = { ...two, adult: 1 }, at = '2027-01-01T14:00:00Z', now = Date.parse(at) + 30_000;
const trip = { key: 'ZE983/ZE988', price: 561000, airline: '이스타항공', out: h.out!, back: h.back!, direct: true, seats: 3, url: 'https://two' };
const low = { ...trip, key: 'LJ577/LJ578', price: 599200, airline: '진에어', url: 'https://jin' };
const say = (hit: Hit, q: typeof two, fares: PartyFares | null | undefined, asked = true, cap = 0, later = now) => recheckText(hit, q, recheck(hit, q, fares, asked), cap, later);

test('판매처에 다시 물으면 표의 값과 좌석, 링크가 그 인원의 것으로 바뀐다', () => {
  const r = recheck(h, two, { at, trips: [low, { ...trip, price: 580000 }] }, true);
  assert.equal(r.state, 'found');
  const { price, seats, url, collectedAt } = r.hit!;
  assert.deepEqual([price, seats, url, collectedAt], [290000, 3, 'https://two', at]);
  assert.deepEqual([recheck(h, two, undefined, false).state, recheck(h, two, undefined, true).state, recheck(h, two, null, true).state, recheck({ ...h, source: 'ttang' }, two, undefined, true).state], ['idle', 'asking', 'failed', 'none']);
});
test('묻기 전에는 곱한 값이라고 알리고, 물을 수 없는 판매처면 어디서 확인할지 알려 준다', () => {
  assert.equal(say(h, two, undefined, false), '2명 합계는 1인 최저가에 2를 곱한 값이에요. 실제 합계와 남은 자리는 판매처에 물어봐야 알 수 있어요.');
  assert.equal(say({ ...h, source: 'hanatour', seats: 9 }, two, undefined, false), '2명 합계는 1인 최저가에 2를 곱한 값이에요. 실제 합계는 하나투어에서 확인하세요.');
  assert.equal(say({ ...h, source: 'ttang' }, { adult: 2, child: 1, infant: 1 }, undefined, false), '3명 합계는 1인 최저가에 3을 곱한 값이에요. 유아 운임은 빠져 있어요. 실제 합계와 남은 자리는 땡처리닷컴에서 확인하세요.');
  assert.equal(say(h, one, undefined, false), '1.1 21:10에 확인한 값이에요.');
  assert.equal(say({ ...h, source: 'ttang' }, one, undefined, false), '');
});
test('물은 다음에는 그대로인지, 바뀌었는지, 예산을 넘는지 알려 준다', () => {
  assert.equal(say(h, two, { at, trips: [trip] }), '방금 마이리얼트립에서 2명으로 다시 확인한 값이에요. 3석 남았어요.');
  assert.equal(say(h, two, { at, trips: [{ ...trip, price: 620000, seats: undefined }] }, true, 300000), '방금 2명으로 다시 확인하니 합계가 561,000원에서 620,000원으로 바뀌었어요. 1인 예산 30만원을 넘어요.');
  assert.equal(say(h, one, { at, trips: [{ ...trip, price: 270000, seats: undefined }] }, true, 300000, now + 9 * 60_000), '1.1 23:00에 다시 확인하니 280,500원에서 270,000원으로 바뀌었어요.');
});
test('이 편이 안 보이면 마감됐다고 하지 않고 같은 날짜의 가장 싼 표를 알려 준다', () => {
  assert.equal(say(h, two, { at, trips: [low] }), '방금 2명으로 다시 찾아보니 이 왕복편은 자동 확인하지 못했어요. 같은 날짜의 다른 표 중 진에어 2명 599,200원이 가장 싸요.');
  assert.equal(say(h, two, { at, trips: [] }), '방금 2명으로 다시 찾아보니 이 날짜의 가격을 자동 확인하지 못했어요.');
  assert.equal(say(h, two, null), '마이리얼트립에서 2명 값을 받지 못했어요.');
  assert.equal(say(h, two, undefined), '마이리얼트립에 2명 값을 다시 묻고 있어요');
});
