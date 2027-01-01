import test from 'node:test';
import assert from 'node:assert/strict';
import type { Query } from '../shared/types.ts';
import { compareFrom, compareUrl, newResults, openedAs, plainQuery, stricter, type CompareView } from '../src/view.ts';

const today = '2027-01-01';
const q = (o: Partial<Query> = {}): Query => ({ ...plainQuery(today), from: 'PUS', ...o });
const open = (url: string) => compareFrom(new URLSearchParams(url), today);

test('비교 화면의 표와 인원, 총예산, 동행이 고른 표가 링크를 거쳐도 그대로다', () => {
  const v: CompareView = { name: 'compare', ids: ['a', 'b c'], q: q({ adult: 2, leave: 1 }) };
  assert.deepEqual(open(compareUrl(v)), v);
  const sent: CompareView = { ...v, cap: 800000, max: 300000, bag: true, ask: true };
  assert.deepEqual(open(compareUrl(sent)), sent);
  const back: CompareView = { ...v, pick: 'b c' };
  assert.deepEqual(open(compareUrl(back)), back);
  // 네 개부터는 버리고, 없는 표를 골랐거나 이상한 예산이면 못 본 것으로 해요.
  assert.deepEqual(open(`compare=1&compare=2&compare=3&compare=4&pick=9&total=내일`), { name: 'compare', ids: ['1', '2', '3'], q: plainQuery(today) });
  assert.equal(open('deal=1'), undefined);
});
test('둘의 조건을 합치면 연차는 적은 쪽, 돌아오는 시각은 이른 쪽이다', () => {
  assert.deepEqual([stricter({ leave: 2 }, { leave: 1, by: '21:00' }), stricter({ leave: 0, by: '18:00' }, { by: '23:00' }), stricter({}, {})], [{ leave: 1, by: '21:00' }, { leave: 0, by: '18:00' }, { leave: undefined, by: undefined }]);
});
test('토스의 주요 기능은 저장한 항공권, 연차로 찾은 항공권을 지난번에 고른 출발지와 인원으로 바로 연다', () => {
  assert.equal(openedAs('saved', q(), 30), 'picks');
  assert.deepEqual(openedAs('leave', q({ adult: 2 }), 30), newResults(q({ adult: 2, leave: 1 }), 300000));
  assert.deepEqual(openedAs('leave', q()), newResults(q({ leave: 1 })));
  // 예산별 항공권은 예산 막대가 맨 위에 있는 첫 화면이에요.
  assert.deepEqual([openedAs('budget', q(), 30), openedAs(null, q()), openedAs('<b>', q())], [undefined, undefined, undefined]);
});
