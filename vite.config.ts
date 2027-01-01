import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { FIRST_HTML } from './src/about.ts';
import { cityFiles } from './src/landing.ts';

/** 올려 둔 웹사이트 주소. 주소가 바뀌면 여기만 고쳐요. */
const SITE = 'https://makpan-air.makpanhub.workers.dev/';

/** 구글에 나올 제목과 설명, 첫 화면 글, 아이콘, 주소, robots.txt와 사이트맵을 넣어요. 화면 확대를 끄는 것은 토스 심사 기준이라 웹사이트에서는 다시 켜요. */
const website: Plugin = {
  name: 'website',
  transformIndexHtml: (html) => html
    .replace(/\s*(<!--.*?-->|<meta name="claude:search"[^>]*>)/g, '')
    .replace(', maximum-scale=1, user-scalable=no', '')
    .replace('<div id="root"></div>', `<div id="root">${FIRST_HTML}</div>`)
    .replace(/<title>.*<\/title>/, `<title>땡처리 항공권 가격 비교 | 막판항공권</title>
    <meta name="description" content="여러 여행사의 땡처리 항공권을 모아 같은 날짜의 일반 항공권과 가격을 비교해요. 예산을 정하면 다녀올 수 있는 도시와 1인 왕복 최저가가 나와요." />
    <link rel="canonical" href="${SITE}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="막판항공권" />
    <meta property="og:title" content="땡처리 항공권 가격 비교 | 막판항공권" />
    <meta property="og:description" content="여러 여행사의 땡처리 항공권을 모아 같은 날짜의 일반 항공권과 가격을 비교해요." />
    <meta property="og:url" content="${SITE}" />
    <meta property="og:image" content="${SITE}og.png" />
    <script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'WebSite', name: '막판항공권', url: SITE })}</script>
    <link rel="icon" type="image/png" href="/icon.png" />
    <link rel="apple-touch-icon" href="/icon.png" />`),
  generateBundle() {
    // 토스 앱이 받아 가는 최신 표. 이름이 바뀌지 않게 한 벌 더 둬요(다른 주소에서 받게 하는 것은 web/_headers).
    this.emitFile({ type: 'asset', fileName: 'deals.json.gz', source: readFileSync('data/deals.json.gz') });
    // 숙소 가격(server/stays.ts). 아직 모으지 않았으면 없이 만들고, 화면은 숙소 가격만 빼고 나와요.
    if (existsSync('data/stays.json.gz')) this.emitFile({ type: 'asset', fileName: 'stays.json.gz', source: readFileSync('data/stays.json.gz') });
    // 구글 지도 키. 어차피 브라우저에 보이는 값이라 주소 제한으로 지켜요. 토스 앱도 이 파일을 받아서, 비밀 값만 넣거나 지우면 앱을 새로 올리지 않고 켜고 꺼요.
    this.emitFile({ type: 'asset', fileName: 'map-key.json', source: JSON.stringify({ key: process.env.GOOGLE_MAPS_KEY?.trim() ?? '' }) });
    this.emitFile({ type: 'asset', fileName: 'robots.txt', source: `User-agent: *\nAllow: /\nSitemap: ${SITE}sitemap.xml\n` });
    // 도시별 검색 페이지와 사이트맵
    const { deals } = JSON.parse(gunzipSync(readFileSync('data/deals.json.gz')).toString());
    for (const file of cityFiles(deals, SITE)) this.emitFile({ type: 'asset', ...file });
  },
};

// `preview` 모드는 서버 없이 열어 볼 수 있는 HTML 한 장을, `web` 모드는 토스 밖에서 여는 웹사이트를 만들어요.
// 앱과 웹사이트에서는 스티커를 파일로 두어서 화면에 보이는 도시 그림만 받아요.
export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === 'preview' ? [viteSingleFile()] : mode === 'web' ? [website] : [])],
  publicDir: mode === 'web' && 'web',
  build: mode === 'preview' ? { outDir: 'dist-preview' } : { outDir: mode === 'web' ? 'dist-web' : 'dist', assetsInlineLimit: 0 },
  define: { __SITE__: JSON.stringify(SITE) },
  server: { proxy: { '/api': 'http://localhost:8787' } },
}));
