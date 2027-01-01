import test from 'node:test';
import assert from 'node:assert/strict';
import { kakaoCard, places } from '../src/share.ts';

const text = '인천에서 오사카, 왕복 300,000원\n1.2(토) 출발 & 1.5(화) 귀국\n파는 곳: 땡처리닷컴', url = 'https://makpan-air.makpanhub.workers.dev/?deal=a%3A1&from=SEL&adult=2';

test('메신저로 보내는 주소에 글과 표의 링크가 빠짐없이 담긴다', () => {
  const to = Object.fromEntries(places(text, url).map((p) => [p.name, p.href]));
  const tg = new URL(to['텔레그램']), fb = new URL(to['페이스북']);
  assert.deepEqual([tg.searchParams.get('url'), tg.searchParams.get('text')], [url, text]);
  assert.equal(fb.searchParams.get('u'), url);
  assert.equal(decodeURIComponent(to['문자'].split('body=')[1]), `${text}\n${url}`);
  assert.ok(!to['텔레그램'].includes('+'));
});
test('카카오톡 카드는 첫 줄을 제목으로 쓰고, 그림과 단추 모두 그 표로 연결한다', () => {
  const card = kakaoCard(text, url, 'https://makpan-air.makpanhub.workers.dev/'), link = { webUrl: url, mobileWebUrl: url };
  assert.equal(card.content.title, '인천에서 오사카, 왕복 300,000원');
  assert.equal(card.content.description, '1.2(토) 출발 & 1.5(화) 귀국\n파는 곳: 땡처리닷컴');
  assert.deepEqual([card.content.link, card.buttons[0].link], [link, link]);
  assert.equal(card.content.imageUrl, 'https://makpan-air.makpanhub.workers.dev/og.png');
});
