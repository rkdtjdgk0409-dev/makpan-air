import test from 'node:test';
import assert from 'node:assert/strict';
import type { Found, Room } from '../shared/stays.ts';
import type { Hit } from '../shared/types.ts';
import { lastNight, nightSum, roomAsk, roomsOf } from '../src/rooms.ts';
import { costOf } from '../src/compare.ts';

const today = '2027-01-01';
// 부산 → 타이베이, 1.7 밤 출발, 1.10 새벽 3시 현지 출발
const hit = (o: Partial<Hit> = {}): Hit => ({
  id: 'a', source: 'myrealtrip', airline: '이스타항공', from: 'PUS', to: 'TPE', departFrom: '2027-01-07', departTo: '2027-01-07', depart: '2027-01-07', last: '2027-01-07', ret: '2027-01-10',
  trip: 'round', stayDays: 4, price: 280500, url: 'https://example.com', collectedAt: '2027-01-01T00:00:00Z',
  out: { dep: '22:25', arr: '00:15', arrDayOffset: 1 }, back: { dep: '03:00', arr: '06:10' }, ...o,
});
const who = (adult: number, child = 0) => ({ adult, child });
const room = (gid: number, total: number, o: Partial<Room> = {}): Room => ({ gid, name: `숙소${gid}`, grade: '', area: '', rating: 4.5, reviews: 100, total, free: false, ...o });
const found = (...rooms: Room[]): Found => ({ at: '2027-01-01T13:00:00Z', rooms });

test('비행 시각에 맞춰 묵을 날과 물을 주소를 정하고, 묵을 수 없는 표는 묻지 않는다', () => {
  const ask = roomAsk(hit(), who(3), today);
  assert.deepEqual([ask.now?.in, ask.now?.out, ask.sizes], ['2027-01-07', '2027-01-09', [{ size: 3, path: '/TPE/2027-01-07/2027-01-09/3' }, { size: 2, path: '/TPE/2027-01-07/2027-01-09/2' }]]);
  for (const o of [{ trip: 'oneway' as const, ret: undefined }, { departTo: '2027-01-20' }]) assert.deepEqual(roomAsk(hit(o), who(2), today), { now: undefined, sizes: [] });
  // 전날 밤부터 묵어야 하는데 그 밤이 이미 지났으면 찾지 않아요.
  assert.equal(roomAsk(hit(), who(2), '2027-01-08').now, undefined);
});
test('온 답으로 숙소를 고르고, 기다리는 중인지 못 받았는지 맞는 곳이 없는지를 가린다', () => {
  const h = hit(), q = who(3), ask = roomAsk(h, q, today), [three, two] = ask.sizes.map((s) => s.path);
  const at = (got: Record<string, Found | null>, enough = false) => { const r = roomsOf(h, q, ask, got, enough); return [r.state, r.part, r.picks[0]?.total]; };
  assert.deepEqual(at({}), ['asking', undefined, undefined]);
  // 하나만 온 동안은 기다리고, 오래 걸리면(enough) 온 것부터 보여 줘요.
  assert.deepEqual([at({ [three]: found(room(1, 200)) }), at({ [three]: found(room(1, 200)) }, true)], [['asking', undefined, undefined], ['ok', 'waiting', 200]]);
  assert.deepEqual(at({}, true), ['asking', undefined, undefined]);
  assert.deepEqual(at({ [three]: found(room(1, 200)), [two]: found(room(1, 90)) }), ['ok', undefined, 180]);
  assert.deepEqual([at({ [three]: null, [two]: found(room(1, 90)) }), at({ [three]: null, [two]: null }), at({ [three]: found(), [two]: found() })], [['ok', 'missed', 180], ['failed', undefined, undefined], ['none', undefined, undefined]]);
});
test('새벽에 떠나서 전날 나오는 일정은, 마지막 밤까지 같은 방을 쓰면 얼마인지 다시 물을 수 있다', () => {
  const h = hit(), q = who(2), ask = roomAsk(h, q, today), pick = roomsOf(h, q, ask, { [ask.sizes[0].path]: found(room(1, 184300)) }).picks[0];
  const more = lastNight(h, q, ask, [pick])!;
  assert.deepEqual([more.nights, more.sizes], [3, [{ size: 2, path: '/TPE/2027-01-07/2027-01-10/2' }]]);
  // 1박 평균을 더하지 않고, 다시 물은 값을 그대로 써요.
  const of = (got: Record<string, Found | null>) => nightSum(pick, more, got);
  assert.deepEqual([of({}), of({ [more.sizes[0].path]: null }), of({ [more.sizes[0].path]: found(room(2, 1)) }), of({ [more.sizes[0].path]: found(room(1, 291000)) })], ['asking', undefined, undefined, 291000]);
  // 셋이 방 두 개에 나눠 묵는 곳은, 그 방 크기만 묻고 방 수만큼 더해요.
  const three = roomAsk(h, who(3), today), split = roomsOf(h, who(3), three, { [three.sizes[0].path]: found(), [three.sizes[1].path]: found(room(1, 90)) }).picks[0], ext = lastNight(h, who(3), three, [split])!;
  assert.deepEqual([ext.sizes.map((s) => s.size), nightSum(split, ext, { [ext.sizes[0].path]: found(room(1, 150)) })], [[2], 300]);
  // 낮에 떠나는 표는 마지막 밤까지 이미 묵어요.
  const noon = hit({ back: { dep: '14:00', arr: '17:00' } });
  assert.equal(lastNight(noon, q, roomAsk(noon, q, today), [pick]), undefined);
});
test('비교함의 값은 다시 확인한 항공 합계와 가장 싼 숙소를 쓰고, 묵을 날을 모르는 표에는 숙소를 적지 않는다', () => {
  const h = hit(), q = who(2), ask = roomAsk(h, q, today), rooms = roomsOf(h, q, ask, { [ask.sizes[0].path]: found(room(1, 184300)) });
  assert.deepEqual(costOf({ state: 'idle' }, rooms, 2), { flight: undefined, fresh: false, bag: undefined, missing: false, stay: 184300, nights: 2, rooms: '객실 1개' });
  const fresh = costOf({ state: 'found', hit: { ...h, price: 294500 }, bag: true }, roomsOf(h, q, ask, {}), 2);
  assert.deepEqual([fresh.flight, fresh.fresh, fresh.bag, fresh.stay, fresh.rooms], [589000, true, true, 'asking', undefined]);
  const day = hit({ departTo: '2027-01-20' });
  assert.deepEqual(costOf({ state: 'missing' }, roomsOf(day, q, roomAsk(day, q, today), {}), 2), { flight: undefined, fresh: false, bag: undefined, missing: true });
  const three = roomAsk(h, who(3), today), two = roomsOf(h, who(3), three, { [three.sizes[0].path]: null, [three.sizes[1].path]: found(room(1, 90)) });
  assert.equal(costOf({ state: 'none' }, two, 3).rooms, '2인실 2개');
});
