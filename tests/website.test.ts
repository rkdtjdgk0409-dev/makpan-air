import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import config from '../vite.config.ts';
import { CITY_PAGES, FROM_PAGES } from '../shared/cities.ts';
import { isBulk, search } from '../shared/search.ts';
import type { Deal } from '../shared/types.ts';
import { applyFilter } from '../src/filter.ts';
import { cityPage, fromPage } from '../src/landing.ts';
import { fromUrl } from '../src/view.ts';

interface Site { name?: string; transformIndexHtml?: (html: string) => string; generateBundle?: (this: { emitFile: (f: { fileName: string; source: string }) => void }) => void }
const website = () => (config as unknown as (env: { mode: string }) => { plugins: Site[] })({ mode: 'web' }).plugins.find((p) => p.name === 'website')!;

test('웹사이트에는 검색에 나올 제목과 설명이 있고, 화면을 확대할 수 있다', () => {
  const site = website();
  const html = site.transformIndexHtml!(readFileSync('index.html', 'utf8'));
  assert.match(html, /<title>땡처리 항공권 .+ \| 막판항공권<\/title>/);
  assert.match(html, /<meta name="description" content="[^"]{50,}"/);
  assert.match(html, /<link rel="canonical" href="https:\/\/[^"]+\/"/);
  assert.doesNotMatch(html, /user-scalable|maximum-scale|claude:|<!--/);
});

test('첫 HTML에 자바스크립트 없이 읽을 수 있는 제목과 본문이 있다', () => {
  const root = /<div id="root">(.+)<\/div>/.exec(website().transformIndexHtml!(readFileSync('index.html', 'utf8')))?.[1] ?? '';
  assert.match(root, /<h1>.*땡처리 항공권.*<\/h1>/);
  assert.ok(root.replace(/<[^>]+>/g, '').length > 400);
});

test('robots.txt와 사이트맵은 canonical과 같은 주소를 가리킨다', () => {
  const site = website(), files: Record<string, string> = {};
  site.generateBundle!.call({ emitFile: (f) => { files[f.fileName] = f.source; } });
  const url = /canonical" href="([^"]+)"/.exec(site.transformIndexHtml!(readFileSync('index.html', 'utf8')))![1];
  assert.match(files['sitemap.xml'], new RegExp(`<loc>${url}</loc>`));
  assert.match(files['robots.txt'], new RegExp(`Sitemap: ${url}sitemap.xml`));
});

test('토스 앱도 웹사이트의 최신 표를 받을 수 있다', () => {
  assert.match(readFileSync('web/_headers', 'utf8'), /^\/deals\.json\.gz\n  Access-Control-Allow-Origin: \*$/m);
});

test('구글 지도 키는 사이트를 만들 때 비밀 값에서 받아 담고, 없거나 키 모양이 아니면 빈칸으로 둔다', (t) => {
  const made = (key?: string) => {
    const files: Record<string, string> = {}, old = process.env.GOOGLE_MAPS_KEY;
    if (key === undefined) delete process.env.GOOGLE_MAPS_KEY; else process.env.GOOGLE_MAPS_KEY = key;
    try { website().generateBundle!.call({ emitFile: (f) => { files[f.fileName] = f.source; } }); } finally { if (old === undefined) delete process.env.GOOGLE_MAPS_KEY; else process.env.GOOGLE_MAPS_KEY = old; }
    return JSON.parse(files['map-key.json']);
  };
  // 비밀 값에 줄바꿈이 섞여 들어가도 키만 남겨요. 아래 키는 지어낸 거예요.
  const key = `AIza${'Sy_-9'.repeat(7)}`;
  assert.deepEqual([made(`${key}\n`), made(''), made()], [{ key }, { key: '' }, { key: '' }]);
  // 누구나 여는 파일이라, 잘못 붙여 넣은 비밀번호나 글자가 바뀐 키는 싣지 않아요.
  const said = t.mock.method(console, 'warn', () => {});
  assert.deepEqual([made(key.replace('AI', 'Al')), made(key.replace('9', '&')), made(key.slice(1)), made('비밀번호')], Array(4).fill({ key: '' }));
  assert.equal(said.mock.callCount(), 4);
  assert.ok(said.mock.calls.every(({ arguments: [l] }) => /GOOGLE_MAPS_KEY/.test(l) && !/za|비밀번호/.test(l)));
  // 토스 앱도 웹사이트에서 키를 받아요.
  assert.match(readFileSync('web/_headers', 'utf8'), /^\/map-key\.json\n  Access-Control-Allow-Origin: \*$/m);
  const steps = readFileSync('.github/workflows/refresh.yml', 'utf8').split(/^      - /m).filter((s) => s.includes('npm run build:web'));
  assert.equal(steps.length, 2);
  for (const s of steps) assert.ok(s.includes('GOOGLE_MAPS_KEY: ${{ secrets.GOOGLE_MAPS_KEY }}'), s);
});

test('첫 HTML은 지금 스타일에 있는 모양만 쓴다', () => {
  const html = website().transformIndexHtml!(readFileSync('index.html', 'utf8')), css = readFileSync('src/style.css', 'utf8');
  // 머리글이 화면 끝까지 이어지려면 폭을 정하는 상자가 머리글 안에 있어야 해요.
  assert.match(html, /<header class="appbar"><div><b>막판항공권<\/b><\/div><\/header>/);
  for (const name of new Set([...html.matchAll(/class="([^"]+)"/g)].flatMap((m) => m[1].split(' ')))) assert.ok(css.includes(`.${name}`), name);
});

test('검색 확인 파일은 주소가 바뀌어 돌려보내지 않게 확장자 없는 복사본도 함께 올린다', () => {
  const found = readdirSync('web').filter((f) => f.endsWith('.html'));
  assert.ok(found.some((f) => f.startsWith('google')) && found.some((f) => f.startsWith('naver')));
  for (const file of found) {
    const name = file.slice(0, -'.html'.length), vendor = name.startsWith('naver') ? 'naver' : 'google';
    assert.equal(readFileSync(`web/${file}`, 'utf8').trim(), `${vendor}-site-verification: ${file}`);
    assert.equal(readFileSync(`web/${name}`, 'utf8'), readFileSync(`web/${file}`, 'utf8'));
  }
});

test('서버 설치 스크립트가 받는 묶음 이름은 웹사이트를 만들 때 담는 이름과 같다', () => {
  const web = new URL('../web/', import.meta.url), setup = readdirSync(web).filter((f) => /^setup-\w+\.sh$/.test(f));
  assert.equal(setup.length, 1);
  const bundle = setup[0].replace(/^setup-(\w+)\.sh$/, 'server-$1.tar.gz'), script = readFileSync(new URL(setup[0], web), 'utf8');
  assert.ok(script.includes(`workers.dev/${bundle} -o`));
  assert.ok(readFileSync(new URL('../package.json', import.meta.url), 'utf8').includes(`dist-web/${bundle} server shared data/observed.json package.json`));
});

test('도시별 페이지는 그 도시의 가격을 담고, 사이트맵과 첫 HTML에서 이어진다', () => {
  const site = website(), files: Record<string, string> = {};
  site.generateBundle!.call({ emitFile: (f) => { files[f.fileName] = String(f.source); } });
  const root = site.transformIndexHtml!(readFileSync('index.html', 'utf8'));
  for (const [slug, city] of CITY_PAGES) {
    const page = files[`flights/${slug}.html`];
    assert.match(page, new RegExp(`<h1>${city} `));
    assert.match(page, new RegExp(`canonical" href="https://[^"]+/flights/${slug}"`));
    assert.match(files['sitemap.xml'], new RegExp(`/flights/${slug}</loc>`));
    assert.ok(root.includes(`href="/flights/${slug}"`));
  }
  for (const [slug] of FROM_PAGES) {
    assert.match(files[`from/${slug}.html`], new RegExp(`canonical" href="https://[^"]+/from/${slug}"`));
    assert.match(files['sitemap.xml'], new RegExp(`/from/${slug}</loc>`));
    assert.ok(root.includes(`href="/from/${slug}"`) && files['flights/osaka.html'].includes(`href="/from/${slug}"`));
  }
});

const now = Date.parse('2027-01-01T00:00:00Z');
const flight = (o: Partial<Deal> = {}): Deal => ({
  id: 'x', source: 'hanatour', airline: '진에어', from: 'ICN', to: 'DAD', departFrom: '2027-01-08', departTo: '2027-01-08', trip: 'round', stayDays: 4, price: 300000, seats: 9, url: '', collectedAt: '2026-12-31T12:10:00Z', ...o,
});
const page = (l: Deal[]) => cityPage(l.map((d, i) => ({ ...d, id: `d${i}` })), 'danang', '다낭', 'https://x.test/', now);
const text = (html: string) => html.replace(/<style>.*?<\/style>|<script.*?<\/script>/gs, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('도시 페이지 맨 위의 조건 링크는 날짜가 지나지 않고, 적힌 개수가 앱에서 열리는 땡처리 수와 같다', () => {
  const l = [flight(), flight({ seats: 1, price: 250000 }), flight({ from: 'PUS', departFrom: '2027-01-20', departTo: '2027-01-20' }), flight({ price: 900000, departFrom: '2027-02-20', departTo: '2027-02-20' }), flight({ source: 'kiwi', price: 200000 })];
  const html = page(l), asks = [...html.matchAll(/<a class="ask" href="([^"]+)"><b>[^<]+<\/b><span>([\d,]+)개/g)];
  assert.ok(asks.length >= 3 && html.indexOf('class="ask"') < html.indexOf('<table'));
  for (const [, href, n] of asks) {
    assert.match(href, /when=/);
    const v = fromUrl(new URLSearchParams(href.replaceAll('&amp;', '&').slice(2)), '2027-01-01')!;
    assert.equal(applyFilter(search(l, v.q, '2027-01-01'), v.filter).filter(isBulk).length, +n.replace(',', ''), href);
  }
});
test('도시 페이지는 출발지와 인원마다 자리가 남은 표를 세고, 그 인원이 살 수 있는 최저가를 적는다', () => {
  const html = page([flight(), flight({ seats: 1, price: 250000 }), flight({ from: 'GMP', seats: 2 }), flight({ from: 'PUS', seats: 3 }), flight({ from: 'PUS', seats: 3, minPeople: 2, price: 280000 })]);
  const row = (from: string) => [...html.matchAll(/<tr>(.*?)<\/tr>/gs)].map((m) => text(m[1]).trim()).find((t) => t.startsWith(`${from} `));
  assert.deepEqual([row('서울'), row('부산')], ['서울 3개 250,000원~ 2개 300,000원~ 1개 300,000원~', '부산 1개 300,000원~ 2개 280,000원~ 없음']);
});
test('도시 페이지는 출발이 정해진 표를 최저가로 내세우고, 더 싼 미확정 표가 있으면 그렇게 적는다', () => {
  const l = [flight({ confirmed: true }), flight({ confirmed: false, price: 200000 })];
  assert.match(text(page(l)), /왕복 30만원 부터 .*300,000원 표 가 출발이 정해진 표 가운데 가장 싸요/);
  assert.match(text(page([l[0]])), /300,000원 표 가 가장 싸요/);
  assert.match(text(page([l[1]])), /200,000원 표 가 가장 싸요\. 출발은 아직 확정되지 않았어요/);
  // 두 명부터 파는 더 싼 표는 둘이 갈 때의 값이라고 따로 적고, 두 명으로 열어요.
  const both = page([l[0], flight({ minPeople: 2, price: 250000 })]);
  assert.match(text(both), /둘이 가면 1인 250,000원부터예요/);
  assert.match(both, /adult=2[^"]*" rel="nofollow"><b>1\.8\(금\) ~ 1\.11\(월\)<\/b><b class="won">250,000원<\/b><span>[^<]*2명부터/);
  assert.doesNotMatch(text(page([l[0]])), /둘이 가면/);
});
test('도시 페이지는 새벽에 내리는 표의 비율을 비행 시각이 나온 표에서만 세고, 없으면 없다고 적는다', () => {
  const at = (arr?: string, arrDayOffset = 0) => flight({ out: arr ? { dep: '20:00', arr, arrDayOffset } : undefined });
  assert.match(text(page([...Array(6).fill(at('00:20', 1)), ...Array(4).fill(at('12:00')), ...Array(30).fill(at())])), /비행 시각이 나온 표 10개 가운데 60%가 밤 10시에서 새벽 6시 사이에 내려요/);
  assert.match(text(page(Array(10).fill(at('12:00')))), /비행 시각이 나온 표 10개는 모두 새벽 6시에서 밤 10시 사이에 내려요/);
  assert.doesNotMatch(text(page([at()])), /비행 시각이 나온 표/);
});
test('도시 페이지는 목록을 만든 시각과 표마다 확인한 시각을 나눠 적는다', () => {
  const t = text(page([flight(), flight({ departFrom: '2027-01-15', departTo: '2027-01-15', collectedAt: '2026-12-31T23:00:00Z' })]));
  assert.match(t, /1월 1일 09:00에 만든 목록이에요/);
  assert.match(t, /12\.31 21:10 확인/);
  assert.match(t, /1\.1 08:00 확인/);
});

test('검색 페이지에는 다른 표보다 얼마나 싼지를 적지 않는다', () => {
  const html = page([flight(), flight({ source: 'kiwi', price: 500000 })]);
  assert.doesNotMatch(text(html), /싸요\. 같은 날짜|% ?(싸|저렴)|일반 항공권보다/);
});

// 부산 → 타이베이. 금요일 밤에 떠나 월요일 새벽에 돌아와서 연차를 안 쓰고, 월요일 낮에 오면 하루를 써요.
const trip = (o: Partial<Deal> = {}) => flight({ from: 'PUS', to: 'TPE', source: 'myrealtrip', airline: '이스타항공', out: { dep: '21:55', arr: '23:55' }, back: { dep: '02:40', arr: '05:50' }, seats: undefined, ...o });
const busan = (l: Deal[]) => fromPage(l.map((d, i) => ({ ...d, id: `d${i}` })), 'busan', 'PUS', 'https://x.test/', now);
test('부산 출발 페이지는 연차 하루까지로 다녀올 수 있고 후보가 셋 이상인 해외 도시만 싣는다', () => {
  const three = (o: Partial<Deal>) => [300000, 310000, 320000].map((price) => trip({ ...o, price }));
  const html = busan([
    ...three({}), ...three({ to: 'FUK' }).slice(0, 2), ...three({ to: 'CJU' }), ...three({ to: 'KIX', from: 'ICN' }), ...three({ to: 'CEB', out: undefined, back: undefined }),
    ...three({ to: 'DAD', departFrom: '2027-01-11', departTo: '2027-01-11', stayDays: 5 }), ...three({ to: 'BKK', confirmed: false }),
  ]), t = text(html);
  assert.match(t, /부산 출발, 연차 하루로 다녀오는 해외여행 조건에 맞는 표가 3개 이상인 도시는 1곳/);
  for (const city of ['후쿠오카', '제주', '오사카', '세부', '다낭', '방콕']) assert.ok(!t.split('다른 도시')[0].includes(city), city);
});
test('부산 출발 페이지의 표는 날짜와 값, 부산에 도착하는 시각을 먼저 적고, 링크는 같은 조건의 앱 화면을 연다', () => {
  const l = [trip({ price: 300000, seats: 3 }), trip({ price: 280500, seats: 1 }), trip({ price: 290000 }), trip({ price: 320000, back: { dep: '12:00', arr: '15:00' } })], html = busan(l), t = text(html);
  assert.match(t, /1\.8\(금\) ~ 1\.11\(월\) 280,500원 1\.11\(월\) 05:50 부산 도착 · 연차 0일 · 이스타항공/);
  const href = /<a href="(\/\?[^"]+)">타이베이<\/a>/.exec(html)![1].replaceAll('&amp;', '&'), v = fromUrl(new URLSearchParams(href.slice(2)), '2027-01-01')!;
  assert.deepEqual([v.q.from, v.q.to, v.q.leave, v.q.start, applyFilter(search(l, v.q, '2027-01-01'), v.filter).length], ['PUS', 'city:타이베이', 1, '2027-01-01', 4]);
  // 한 자리만 남았거나 몇 자리가 남았는지 모르는 표는 둘이 가는 목록에 넣지 않아요.
  assert.match(t, /두 자리 이상 남은 표 타이베이 1\.8\(금\) ~ 1\.11\(월\) 300,000원/);
  assert.match(t, /연차 없이 다녀오는 표 타이베이 1\.8\(금\) ~ 1\.11\(월\) 280,500원/);
});
test('부산 출발 페이지는 표가 없는 날에도 열리고, 없다고 적는다', () => {
  assert.match(text(busan([])), /지금은 모아 둔 표가 없어요/);
});

test('판매처에서 온 글자는 페이지에 태그로 들어가지 않는다', () => {
  const deal = { id: 'a"<b', source: 'ttang' as const, airline: '<script>x</script>', from: 'ICN', to: 'KIX', departFrom: '2027-01-10', departTo: '2027-01-10', trip: 'round' as const, stayDays: 3, price: 100000, url: '', collectedAt: '2027-01-01T00:00:00Z' };
  const html = cityPage([deal], 'osaka', '오사카', 'https://x.test/', now);
  assert.doesNotMatch(html, /<script>x|a"<b/);
  assert.match(html, /100,000원/);
  assert.match(cityPage([], 'osaka', '오사카', 'https://x.test/', now), /모아 둔 오사카 왕복 표가 없어요/);
});
