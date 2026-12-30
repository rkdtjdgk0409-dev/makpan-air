/** 도시별 검색 페이지. 웹사이트를 만들 때(vite.config.ts) 모아 둔 표로 HTML을 한 장씩 만들어서, 자바스크립트 없이도 가격이 읽혀요. */
import type { Deal, Hit, Query } from '../shared/types.ts';
import { CITY_PAGES, cityPath } from '../shared/cities.ts';
import { cityOf } from '../shared/places.ts';
import { addDays, short, todayKST } from '../shared/dates.ts';
import { saving, search } from '../shared/search.ts';
import { toParams } from '../shared/query.ts';
import { SOURCES } from '../shared/sources.ts';
import { man, outdated, seenAt, versus, won } from './format.ts';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const price = (h: Hit) => `${won(h.price)}${h.priceIsFrom ? '~' : ''}`;
/** 왕복, 성인 1명, 오늘부터 90일 */
const query = (city: string, today: string): Query => ({
  trip: 'round', from: '', to: `city:${city}`, start: today, end: addDays(today, 90), dateMode: 'within',
  adult: 1, child: 0, infant: 0, directOnly: false, sureOnly: false, bulkOnly: false, cheaperOnly: false,
});

const CSS = `body{margin:0;background:#f1f3f8;color:#171b26;font:500 16px/1.55 "Apple SD Gothic Neo","Noto Sans KR",sans-serif;word-break:keep-all}
main,header{max-width:640px;margin:0 auto}header{padding:12px 20px}a{color:#1a31bd}section{background:#fff;padding:20px;margin-top:10px}
h1{margin:0;font-size:26px;line-height:1.35}h2{margin:0 0 10px;font-size:19px}table{width:100%;border-collapse:collapse;font-size:14px}
th,td{text-align:left;padding:9px 6px 9px 0;border-bottom:1px solid #e4e7ee;vertical-align:top}th{color:#5a6376;font-weight:600}td b{white-space:nowrap}
.tag{background:#ffdc32;padding:0 6px;border-radius:4px}.btn{display:block;text-align:center;background:#2340e8;color:#fff;padding:14px;border-radius:12px;text-decoration:none;font-weight:700;margin-top:14px}
small{color:#5a6376}ul.cities{display:flex;flex-wrap:wrap;gap:8px;list-style:none;padding:0;margin:0}ul.cities a{display:block;padding:8px 12px;background:#f1f3f8;border-radius:10px;text-decoration:none}`;

/** 다른 도시 페이지로 가는 링크. 첫 화면과 도시 페이지가 같이 써요. */
export const cityLinks = (except = '') =>
  `<ul class="cities">${CITY_PAGES.filter(([, c]) => c !== except).map(([s, c]) => `<li><a href="${cityPath(s)}">${c} 항공권</a></li>`).join('')}</ul>`;

function table(head: string[], rows: string[][]) {
  return `<table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}
/** 값이 같은 것끼리 처음(가장 싼) 표 하나만 남겨요. hits는 가격 낮은순이에요. */
const firstOf = (hits: Hit[], key: (h: Hit) => string) => [...hits.reduce((m, h) => (m.has(key(h)) ? m : m.set(key(h), h)), new Map<string, Hit>()).values()];

export function cityPage(deals: Deal[], slug: string, city: string, site: string, now = Date.now()) {
  const today = todayKST(now), q = query(city, today), hits = search(deals, q, today);
  const bulk = hits.filter((h) => SOURCES[h.source].bulk), shown = bulk.length ? bulk : hits;
  const kind = bulk.length ? '땡처리 항공권' : '항공권';
  const low = shown.find((h) => h.confirmed !== false) ?? shown[0];
  const url = `${site}${cityPath(slug).slice(1)}`, all = `/?${toParams({ ...q, bulkOnly: bulk.length > 0 })}`;
  const seen = hits.map((h) => h.collectedAt).sort().at(-1), old = outdated(seen, now);
  const title = low ? `${city} ${kind} 왕복 ${man(low.price)}부터 | 막판항공권` : `${city} 항공권 | 막판항공권`;
  const desc = low
    ? `${city} 왕복 ${kind} 최저가 ${won(low.price)}(${short(low.depart)} 출발). 여행사별 가격과 출발일, 월별 최저가를 비교해 보세요.`
    : `${city} 항공권 가격을 여러 판매처에서 모아 비교해요.`;
  const cheaper = bulk.filter((h) => (saving(h) ?? 0) >= 0.01).sort((a, b) => saving(b)! - saving(a)!);
  const row = (h: Hit) => [
    `${short(h.depart)}${h.ret ? ` ~ ${short(h.ret)}` : ''}${h.confirmed === false ? '<br><small>출발 미확정</small>' : ''}`,
    `${cityOf(h.from)} 출발<br><small>${esc(h.airline)}</small>`,
    `<a href="/?deal=${encodeURIComponent(h.id)}" rel="nofollow"><b>${price(h)}</b></a><br><small>${SOURCES[h.source].name}</small>`,
  ];
  const HEAD = ['날짜', '출발지·항공사', '1인 왕복'];
  const origins = firstOf(shown, (h) => cityOf(h.from)), months = firstOf(shown, (h) => h.depart.slice(0, 7)).sort((a, b) => a.depart.localeCompare(b.depart));
  const limit = addDays(today, 14), soon = firstOf(shown.filter((h) => h.depart <= limit), (h) => h.depart).slice(0, 7).sort((a, b) => a.depart.localeCompare(b.depart));
  const sections = !low ? `<section><p>지금은 모아 둔 ${city} 왕복 표가 없어요.</p></section>` : [
    `<section><h2>${city} ${kind} 싼 순서</h2>${table(HEAD, firstOf(shown, (h) => `${h.from} ${h.depart} ${h.ret}`).slice(0, 15).map(row))}<a class="btn" href="${esc(all)}">날짜와 출발지를 골라 모두 보기</a></section>`,
    soon.length ? `<section><h2>2주 안에 떠나는 ${city} 표</h2>${table(HEAD, soon.map(row))}</section>` : '',
    `<section><h2>출발지별 최저가</h2>${table(HEAD, origins.map(row))}</section>`,
    `<section><h2>월별 최저가</h2>${table(['출발하는 달', '1인 왕복', '출발지'], months.map((h) => [`${+h.depart.slice(5, 7)}월`, `<b>${price(h)}</b>`, `${cityOf(h.from)} ${short(h.depart)}`]))}</section>`,
    cheaper.length ? `<section><h2>일반 항공권보다 많이 싼 ${city} 표</h2>${table(['날짜', '가격', '비교'], firstOf(cheaper, (h) => `${h.depart} ${h.ret}`).slice(0, 5).map((h) => [short(h.depart), `<b>${price(h)}</b>`, `${versus(saving(h))}<br><small>일반 ${won(h.usual!.price)}</small>`]))}</section>` : '',
  ].join('');
  const crumbs = JSON.stringify({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
    { '@type': 'ListItem', position: 1, name: '막판항공권', item: site },
    { '@type': 'ListItem', position: 2, name: `${city} 항공권`, item: url },
  ] });
  return `<!DOCTYPE html>
<html lang="ko"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title><meta name="description" content="${desc}"><link rel="canonical" href="${url}">
<meta property="og:type" content="website"><meta property="og:site_name" content="막판항공권"><meta property="og:title" content="${title}"><meta property="og:description" content="${desc}"><meta property="og:url" content="${url}"><meta property="og:image" content="${site}og.png">
<link rel="icon" type="image/png" href="/icon.png"><script type="application/ld+json">${crumbs}</script><style>${CSS}</style></head>
<body><header><a href="/"><b>막판항공권</b></a></header><main>
<section><h1>${city} ${kind}${low ? `<br>왕복 <span class="tag">${man(low.price)}</span>부터` : ''}</h1>
${low ? `<p>${short(today)}부터 90일 안에 떠나는 ${city} 왕복 표 ${shown.length.toLocaleString('ko-KR')}개를 견줬어요. 가장 싼 ${low.confirmed === false ? '' : '출발 확정 '}표는 ${cityOf(low.from)}에서 ${short(low.depart)}에 떠나는 ${price(low)}(${SOURCES[low.source].name})이에요.</p>` : ''}
${seen ? `<p><small>${old || `${seenAt(seen)}에 확인한 가격이에요.`} 세금과 유류할증료를 포함한 성인 1인 값이고, 예약할 때는 달라질 수 있어요.</small></p>` : ''}</section>
${sections}
<section><h2>다른 도시</h2>${cityLinks(city)}</section>
</main></body></html>
`;
}

/** 모든 도시 페이지와, 검색 엔진에 낼 사이트맵 */
export function cityFiles(deals: Deal[], site: string, now = Date.now()) {
  const day = todayKST(now);
  const pages = CITY_PAGES.map(([slug, city]) => ({ fileName: `flights/${slug}.html`, source: cityPage(deals, slug, city, site, now) }));
  const urls = [site, ...CITY_PAGES.map(([slug]) => `${site}${cityPath(slug).slice(1)}`)];
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${u}</loc><lastmod>${day}</lastmod></url>`).join('\n')}\n</urlset>\n`;
  return [...pages, { fileName: 'sitemap.xml', source: sitemap }];
}
