import test from 'node:test';
import assert from 'node:assert/strict';
import { leaveDays, weekendOf } from '../shared/leave.ts';
import { search } from '../shared/search.ts';
import { parseQuery, toParams } from '../shared/query.ts';
import type { Deal, Leg, Query } from '../shared/types.ts';

const trip = (depart: string, ret: string, out: Leg = {}, back: Leg = {}) => ({ trip: 'round' as const, depart, ret, out, back });
const DAY: [Leg, Leg] = [{ dep: '10:00', arr: '13:00' }, { dep: '14:00', arr: '20:00' }];

test('연차는 집을 비우는 평일만 세고, 주말과 공휴일은 빼고 센다', () => {
  assert.equal(leaveDays(trip('2027-01-08', '2027-01-11', ...DAY)), 2); // 금~월
  assert.equal(leaveDays(trip('2027-01-09', '2027-01-10', ...DAY)), 0); // 토~일
  assert.equal(leaveDays(trip('2027-02-05', '2027-02-10', ...DAY)), 2); // 설 연휴와 대체공휴일(2월 9일)을 뺀 금요일과 수요일
  assert.equal(leaveDays(trip('2027-02-27', '2027-03-01', ...DAY)), 0); // 삼일절
});
test('밤 9시부터 떠나면 그날은, 아침 6시 전에 돌아오면 그날은 연차로 세지 않는다', () => {
  const at = (dep: string, arr: string, arrDayOffset?: number) => leaveDays(trip('2027-01-08', '2027-01-10', { dep, arr: '23:00' }, { dep: '23:00', arr, arrDayOffset }));
  assert.deepEqual([at('21:00', '05:50', 1), at('20:55', '05:50', 1), at('21:00', '06:00', 1), at('20:55', '20:00')], [0, 1, 1, 1]);
});
test('비행 시각이나 돌아오는 날을 모르거나, 공휴일을 모르는 해면 세지 않는다', () => {
  assert.deepEqual([trip('2027-01-08', '2027-01-11'), { ...trip('2027-01-08', '2027-01-11', ...DAY), ret: undefined }, { ...trip('2027-01-08', '2027-01-11', ...DAY), trip: 'oneway' as const }, trip('2027-12-30', '2028-01-02', ...DAY)].map(leaveDays), [undefined, undefined, undefined, undefined]);
});
test('쓸 연차를 정하면 그보다 많이 쓰거나 셀 수 없는 표가 빠지고, 조건은 주소에 남는다', () => {
  const deal = (id: string, day: string, stayDays: number, timed = true): Deal => ({ id, source: 'hanatour', airline: '진에어', from: 'ICN', to: 'KIX', departFrom: day, departTo: day, trip: 'round', stayDays, price: 1, url: '', collectedAt: '', ...(timed && { out: DAY[0], back: DAY[1] }) });
  const q: Query = { trip: 'round', from: 'SEL', to: '', start: '2027-01-01', end: '2027-01-31', dateMode: 'within', adult: 1, child: 0, infant: 0, directOnly: false, sureOnly: false, bulkOnly: false, cheaperOnly: false };
  const l = [deal('금일', '2027-01-08', 3), deal('금월', '2027-01-08', 4), deal('모름', '2027-01-08', 3, false)];
  const ids = (leave?: number) => search(l, { ...q, leave }, '2027-01-01').map((h) => h.id);
  assert.deepEqual([ids(), ids(2), ids(1), ids(0)], [['금일', '금월', '모름'], ['금일', '금월'], ['금일'], []]);
  assert.deepEqual([parseQuery(toParams({ ...q, leave: 1 }))?.leave, parseQuery(toParams({ ...q, leave: 0 }))?.leave, parseQuery(toParams(q))], [1, 0, q]);
  assert.equal(toParams({ ...q, leave: undefined }).has('leave'), false);
  assert.equal(parseQuery(new URLSearchParams(`${toParams(q)}&leave=many`)), undefined);
});
test('주말은 금요일이 나흘 넘게 남은 첫 주말이고, 이번 주인지 다음 주인지 맞게 부른다', () => {
  const at = (day: string) => Object.values(weekendOf(day));
  assert.deepEqual(at('2027-01-04'), ['2027-01-08', '2027-01-11', '이번 주말']); // 월요일
  assert.deepEqual(at('2027-01-05'), ['2027-01-15', '2027-01-18', '다음 주말']); // 화요일
  assert.deepEqual(at('2027-01-01'), ['2027-01-08', '2027-01-11', '다음 주말']); // 금요일
  assert.deepEqual(at('2027-01-03'), ['2027-01-08', '2027-01-11', '다음 주말']); // 일요일
});
