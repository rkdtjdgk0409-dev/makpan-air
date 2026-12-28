import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import config from '../vite.config.ts';

interface Site { name?: string; transformIndexHtml?: (html: string) => string; generateBundle?: (this: { emitFile: (f: { fileName: string; source: string }) => void }) => void }
const website = () => (config as unknown as (env: { mode: string }) => { plugins: Site[] })({ mode: 'web' }).plugins.find((p) => p.name === 'website')!;

test('웹사이트에는 검색에 나올 제목과 설명이 있고, 화면을 확대할 수 있다', () => {
  const site = website();
  const html = site.transformIndexHtml!(readFileSync('index.html', 'utf8'));
  assert.match(html, /<title>막판항공권 \| .+<\/title>/);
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
