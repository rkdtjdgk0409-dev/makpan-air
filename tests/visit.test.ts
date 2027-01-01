import test from 'node:test';
import assert from 'node:assert/strict';
import { visitDay } from '../src/kept.ts';
import { refOf, routeOf, write } from '../src/toss.ts';

test('토스가 알려 준 들어온 길을 몇 가지로 묶고, 값이 없으면 미확인으로 남긴다', () => {
  const at = (...l: (string | undefined)[]) => l.map(routeOf);
  assert.deepEqual(at('search', 'external_search'), ['검색', '검색']);
  assert.deepEqual(at('miniapphome', 'gamehome', 'store', 'all_tab', 'minihome_appsintoss'), Array(5).fill('미니앱 홈'));
  assert.deepEqual(at('all_tab_reco_organic', 'all_tab_reco_random', 'airdrop', 'store_via_airdrop'), Array(4).fill('추천'));
  assert.deepEqual(at('all_tab_recent', 'all_tab_recent_all', 'shortcut'), Array(3).fill('다시 찾아옴'));
  assert.deepEqual(at('external_share', 'contacts_module'), Array(2).fill('공유'));
  assert.deepEqual(at('external_link', 'external__owned_social', 'external__partner_social'), Array(3).fill('외부 링크'));
  assert.deepEqual(at('push', 'inbox'), Array(2).fill('알림'));
  assert.deepEqual(at('tossads', 'external_ads', 'home_intelligence', 'store_via_intelli'), Array(4).fill('광고'));
  assert.deepEqual(at('benefit_tab', 'toss_news', 'etc', '처음 보는 값'), Array(4).fill('기타'));
  assert.deepEqual(at('', undefined), ['미확인', '미확인']);
});
test('들어온 길은 지금 주소에서 찾고, 없으면 처음 연 링크에서 찾는다', () => {
  assert.deepEqual([refOf('?referrer=search&from=PUS', 'intoss://makpan-air'), refOf('', 'intoss://makpan-air/?referrer=push'), refOf('?from=PUS', ''), refOf('?referrer=%3Cb%3E', '')], ['search', 'push', '', 'b']);
});
test('처음 온 날을 기억해서 며칠 뒤에 다시 왔는지 세고, 세기 전부터 온 사람은 따로 둔다', async () => {
  assert.deepEqual([await visitDay('2027-01-02'), await visitDay('2027-01-02'), await visitDay('2027-01-03'), await visitDay('2027-01-09')], [0, 0, 1, 7]);
  await write('first', '');
  await write('visit', ',2026-12-31T00:00:00Z');
  assert.deepEqual([await visitDay('2027-01-02'), await visitDay('2027-01-09')], ['이전', '이전']);
});
