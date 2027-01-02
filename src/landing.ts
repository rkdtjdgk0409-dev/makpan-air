/** 도시별, 출발지별 검색 페이지. 웹사이트를 만들 때(vite.config.ts) 모아 둔 표로 HTML을 한 장씩 만들어서, 자바스크립트 없이도 가격이 읽혀요. */
import { readFileSync } from 'node:fs';
import type { Deal, Hit, Query } from '../shared/types.ts';
import { CITY_PAGES, cityPath, FROM_PAGES, fromPath } from '../shared/cities.ts';
import { CITIES, cityOf, isKorea, ORIGINS } from '../shared/places.ts';
import { addDays, short, todayKST } from '../shared/dates.ts';
import { leaveDays, weekendOf } from '../shared/leave.ts';
import { isBulk, search } from '../shared/search.ts';
import { SOURCES } from '../shared/sources.ts';
import { cityLinks } from './about.ts';
import { applyFilter } from './filter.ts';
import { checked, man, md, outdated, seenAt, won } from './format.ts';
import { dealUrl, fromUrl, newResults, plainQuery } from './view.ts';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const price = (h: Hit) => `${won(h.price)}${h.priceIsFrom ? '~' : ''}`;
const count = (n: number) => n.toLocaleString('ko-KR');
/** 이 페이지가 세는 기간. 오늘부터 90일이에요. */
const DAYS = 90;
const query = (city: string, today: string): Query => ({ ...plainQuery(today), from: '', to: `city:${city}`, end: addDays(today, DAYS) });

const CSS = `*{box-sizing:border-box}body{margin:0;background:#f1f3f8;color:#171b26;font:500 16px/1.5 Pretendard,-apple-system,"Apple SD Gothic Neo","Noto Sans KR",sans-serif;word-break:keep-all;-webkit-text-size-adjust:100%}
a{color:#1a31bd}h1,h2,p,ul{margin:0;padding:0}ul{list-style:none}header,.hero{background:#2340e8;color:#fff}header a{display:block;max-width:680px;margin:0 auto;padding:12px 20px;color:#fff;font-size:17px;font-weight:700;text-decoration:none}
.hero>div,main>section{max-width:680px;margin:0 auto;padding:20px}.hero>div{position:relative;padding-top:6px}.hero svg{position:absolute;top:4px;right:20px;width:76px;height:76px}
h1{padding-right:80px;font-size:25px;line-height:1.4;letter-spacing:-.03em}h2{margin-bottom:8px;font-size:20px;line-height:1.35;letter-spacing:-.025em}main>section{margin-top:10px;background:#fff}
.tag{display:inline-block;padding:0 8px;border-radius:5px;background:#ffdc32;color:#171b26;transform:rotate(-1.5deg)}.hero p{margin-top:10px}.hero p a{color:#fff;font-weight:700;text-underline-offset:3px}.hero small{color:#cfd8ff}
.btn{display:block;margin-top:14px;padding:14px;border-radius:12px;background:#fff;color:#2340e8;font-weight:700;text-align:center;text-decoration:none}
small{font-size:13px;color:#5a6376}.asks{display:grid;gap:8px}.ask{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:0 10px;min-height:56px;padding:8px 14px;border-radius:12px;background:#e9edff;text-decoration:none}.ask span{font-size:14px}
table{width:100%;border-collapse:collapse;font-size:15px;font-variant-numeric:tabular-nums}th,td{padding:10px 8px 10px 0;border-bottom:1px solid #e4e7ee;text-align:left;vertical-align:top}th{color:#5a6376;font-size:13px;font-weight:600}tr>:last-child{padding-right:0}td b{white-space:nowrap}
.left td:not(:first-child),.left th:not(:first-child){text-align:right}.left td a{display:block;font-weight:700}
.deals{margin:0 -20px -12px}.deals a{display:grid;grid-template-columns:1fr auto;gap:0 10px;padding:11px 20px;border-top:1px solid #e4e7ee;color:inherit;text-decoration:none}.deals li:first-child a{border:0}.deals b{font-size:16px}.deals .won{font-size:18px;letter-spacing:-.02em;font-variant-numeric:tabular-nums}.deals span,.deals small{grid-column:1/-1}.deals span{font-size:14px;color:#5a6376}.deals .good{color:#1a31bd;font-weight:700}
.facts li{position:relative;padding:3px 0 3px 16px}.facts li::before{content:"";position:absolute;left:2px;top:.85em;width:5px;height:5px;border-radius:50%;background:#2340e8}
.cities{display:flex;flex-wrap:wrap;gap:8px}.cities a{display:block;padding:9px 12px;border-radius:10px;background:#f1f3f8;color:#171b26;font-size:15px;font-weight:600;text-decoration:none}
@media(max-width:374px){h1{font-size:24px}}`;

function table(head: string[], rows: string[][], name = '') {
  return `<table${name && ` class="${name}"`}><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}
const part = (title: string, body: string) => (body ? `<section><h2>${title}</h2>${body}</section>` : '');
/** 값이 같은 것끼리 처음(가장 싼) 표 하나만 남겨요. hits는 가격 낮은순이에요. */
const firstOf = (hits: Hit[], key: (h: Hit) => string) => [...hits.reduce((m, h) => (m.has(key(h)) ? m : m.set(key(h), h)), new Map<string, Hit>()).values()];
const byDay = (a: Hit, b: Hit) => a.depart.localeCompare(b.depart);
const share = (n: number, of: number) => Math.round((n / of) * 100);
/** 정말 떠날 수 있는 표의 최저가. 인원이 모여야 떠나는 표만 있으면 그 표예요. hits는 가격 낮은순이에요. */
const lowOf = (l: Hit[]) => l.find((h) => h.confirmed !== false) ?? l[0];
const when = (h: Hit) => `${short(h.depart)}${h.ret ? ` ~ ${short(h.ret)}` : ''}`;
/** 조건을 담은 링크. 날짜 대신 when을 써서, 언제 눌러도 그날부터 찾아요. */
const ask = (p: Record<string, string | number>) => `/?${new URLSearchParams(Object.entries(p).map(([k, v]) => [k, String(v)]))}`;
/** 그 링크를 앱에서 열면 나오는 표 */
const open = (href: string, deals: Deal[], today: string) => { const { q, filter } = fromUrl(new URLSearchParams(href.slice(2)), today)!; return applyFilter(search(deals, q, today), filter); };
/** 표 한 줄. 누르면 q의 인원으로 열려요. */
const row = (h: Hit, q: Query, name: string, about: (string | false | undefined)[]) =>
  `<li><a href="${esc(dealUrl(h, q))}" rel="nofollow"><b>${name}${when(h)}</b><b class="won">${price(h)}</b><span>${about.filter(Boolean).join(' · ')}</span><small>${SOURCES[h.source].name} ${checked(h.collectedAt)}</small></a></li>`;
const rows = (l: string[]) => (l.length ? `<ul class="deals">${l.join('')}</ul>` : '');
/** 목록을 언제 만들었고 무엇을 세었는지 */
const made = (hits: Hit[], now: number, what: string) => `<p><small>${outdated(hits.map((h) => h.collectedAt).sort().at(-1), now) || `${seenAt(new Date(now).toISOString())}에 만든 목록이에요. 가격은 표마다 확인한 시각이 달라서 옆에 따로 적었어요.`} ${what}</small></p>`;

interface Sheet { site: string; /** 이 페이지의 주소. 맨 앞은 /예요. */ path: string; name: string; title: string; desc: string; hero: string; body: string }
/** 검색 페이지 한 장의 틀 */
function sheet({ site, path, name, title, desc, hero, body }: Sheet) {
  const url = `${site}${path.slice(1)}`, crumbs = JSON.stringify({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
    { '@type': 'ListItem', position: 1, name: '막판항공권', item: site },
    { '@type': 'ListItem', position: 2, name, item: url },
  ] });
  return `<!DOCTYPE html>
<html lang="ko"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#2340e8">
<title>${title}</title><meta name="description" content="${desc}"><link rel="canonical" href="${url}">
<meta property="og:type" content="website"><meta property="og:site_name" content="막판항공권"><meta property="og:title" content="${title}"><meta property="og:description" content="${desc}"><meta property="og:url" content="${url}"><meta property="og:image" content="${site}og.png">
<link rel="icon" type="image/png" href="/icon.png"><script type="application/ld+json">${crumbs}</script><style>${CSS}</style></head>
<body><header><a href="/">막판항공권</a></header><main>
<div class="hero"><div>${hero}</div></div>
${body}
</main></body></html>
`;
}

export function cityPage(deals: Deal[], slug: string, city: string, site: string, now = Date.now()) {
  const today = todayKST(now), q = query(city, today), own = deals.filter((d) => cityOf(d.to) === city), hits = search(own, q, today);
  const special = hits.some(isBulk), mine = (h: Hit) => !special || isBulk(h), shown = hits.filter(mine), kind = special ? '땡처리 항공권' : '항공권';
  const low = lowOf(shown), link = (p: Record<string, string | number>) => ask({ to: `city:${city}`, ...p }), opened = (href: string) => open(href, own, today).filter(mine);

  const origins = ORIGINS.filter((o) => o.code !== 'ICN' && o.code !== 'GMP').map((o) => ({ ...o, hits: opened(link({ from: o.code, when: DAYS })) })).filter((o) => o.hits.length).sort((a, b) => lowOf(a.hits).price - lowOf(b.hits).price);
  const from = origins.map((o) => o.city).join(', ');
  const title = low ? `${city} ${kind} 왕복 ${man(low.price)}부터 | 막판항공권` : `${city} 항공권 | 막판항공권`;
  const desc = low
    ? `${from} 출발 ${city} 왕복 ${kind} 최저가 ${won(low.price)}(${short(low.depart)} 출발). 출발지와 인원마다 남은 표, 월별 최저가를 비교해 보세요.`
    : `${city} 항공권 가격을 여러 판매처에서 모아 비교해요.`;

  const list = (l: Hit[], people = 1) => rows(l.map((h) => row(h, { ...q, adult: people }, '', [
    `${cityOf(h.from)} 출발`, esc(h.airline), h.direct ? '직항' : h.direct === false && '경유', h.seats !== undefined && h.seats < 10 && `${h.seats}석 남음`, !!h.minPeople && h.minPeople > 1 && `${h.minPeople}명부터`, h.confirmed === false && '출발 미확정',
  ])));

  // 한 번 눌러 바로 여는 조건. 표가 없는 조건은 빼요.
  const weekend = weekendOf(today), cap = [20, 30, 40, 50, 60, 80, 100, 150].map((n) => ({ n, href: link({ when: 30, max: n * 10000 }) })).find((c) => opened(c.href).length >= 3);
  const asks = [
    { name: `${weekend.name} ${md(weekend.start)} ~ ${md(weekend.end)}`, href: link({ when: 'weekend' }) },
    { name: '둘이 30일 안에', href: link({ when: 30, adult: 2 }) },
    ...(cap ? [{ name: `1인 ${cap.n}만원 이하, 30일 안에`, href: cap.href }] : []),
    { name: '연차 하루로, 60일 안에', href: link({ when: 60, leave: 1 }) },
  ].map((a) => ({ ...a, hits: opened(a.href) })).filter((a) => a.hits.length);

  // 도시마다 다른 점. 비행 시각이 나온 표에서만 세요.
  const landing = shown.filter((h) => h.out?.arr), late = landing.filter((h) => h.out!.arr! >= '22:00' || h.out!.arr! < '06:00');
  const leaving = shown.filter((h) => h.back?.dep), dawn = leaving.filter((h) => h.back!.dep! < '06:00');
  const stays = Object.entries(shown.reduce<Record<number, number>>((m, h) => (h.stayDays ? { ...m, [h.stayDays]: (m[h.stayDays] ?? 0) + 1 } : m), {})).sort((a, b) => b[1] - a[1]);
  const known = stays.reduce((n, [, c]) => n + c, 0), short1 = shown.filter((h) => (leaveDays(h) ?? 9) <= 1);
  const facts = [
    landing.length >= 10 && (late.length ? `비행 시각이 나온 표 ${count(landing.length)}개 가운데 ${share(late.length, landing.length)}%가 밤 10시에서 새벽 6시 사이에 내려요. 도착하는 날 밤에 잘 곳부터 정해 두세요.`
      : `비행 시각이 나온 표 ${count(landing.length)}개는 모두 새벽 6시에서 밤 10시 사이에 내려요.`),
    leaving.length >= 10 && dawn.length > 0 && `돌아오는 비행기의 ${share(dawn.length, leaving.length)}%는 새벽 6시 전에 ${city}에서 떠나요.`,
    known >= 10 && `${stays[0][0]}일 일정이 가장 많아요(${share(stays[0][1], known)}%).${stays[1] ? ` 그다음은 ${stays[1][0]}일 일정이에요.` : ''}`,
    short1.length > 0 && `연차를 하루까지만 쓰고 다녀올 수 있는 표가 ${count(short1.length)}개예요.`,
    low && `표를 누르면 그 일정에 맞는 ${city} 숙소와, 항공권까지 더한 1인 가격도 볼 수 있어요.`,
  ].filter(Boolean);

  const two = search(own, { ...q, adult: 2 }, today).filter((h) => mine(h) && h.confirmed !== false), pair = firstOf(two, (h) => h.depart).slice(0, 6).sort(byDay);
  const limit = addDays(today, 14), soon = firstOf(shown.filter((h) => h.depart <= limit), (h) => h.depart).slice(0, 5).sort(byDay);
  const months = firstOf(shown, (h) => h.depart.slice(0, 7)).sort(byDay);
  const sections = !low ? `<section><p>지금은 모아 둔 ${city} 왕복 표가 없어요.</p></section>` : [
    part('조건을 골라 바로 찾기', asks.length ? `<ul class="asks">${asks.map((a) => `<li><a class="ask" href="${esc(a.href)}"><b>${a.name}</b><span>${count(a.hits.length)}개, ${won(lowOf(a.hits).price)}부터</span></a></li>`).join('')}</ul>` : ''),
    part('출발지와 인원별로 남은 표', table(['출발', '혼자', '둘이', '넷이'], origins.map((o) => [
      `<b>${o.city}</b>`,
      ...[1, 2, 4].map((n) => { const href = link({ from: o.code, when: DAYS, adult: n }), left = opened(href); return left.length ? `<a href="${esc(href)}">${count(left.length)}개</a><small>${won(lowOf(left).price)}~</small>` : '<small>없음</small>'; }),
    ]), 'left')),
    part(`${city} 표는 이래요`, facts.length ? `<ul class="facts">${facts.map((f) => `<li>${f}</li>`).join('')}</ul>` : ''),
    part(`둘이 함께 떠날 수 있는 ${city} 날짜`, list(pair, 2)),
    ...origins.slice(0, 5).map((o) => part(`${o.city} 출발 ${city} ${kind}`, list(firstOf(o.hits, when).slice(0, 5)))),
    part('월별 최저가', table(['출발하는 달', '1인 왕복', '출발지'], months.map((h) => [`${+h.depart.slice(5, 7)}월`, `<a href="${esc(dealUrl(h, q))}" rel="nofollow"><b>${price(h)}</b></a>`, `${cityOf(h.from)} ${short(h.depart)}`]))),
    part(`2주 안에 떠나는 ${city} 표`, list(soon)),
  ].join('');
  return sheet({
    site, path: cityPath(slug), name: `${city} 항공권`, title, desc,
    hero: `${sticker(city)}<h1>${city} ${kind}${low ? `<br>왕복 <span class="tag">${man(low.price)}</span>부터` : ''}</h1>
${low ? `<p>${cityOf(low.from)}에서 ${short(low.depart)}에 떠나는 <a href="${esc(dealUrl(low, q))}" rel="nofollow">${price(low)} 표</a>가 ${shown[0].price < low.price ? '출발이 정해진 표 가운데 ' : ''}가장 싸요.${low.confirmed === false ? ' 출발은 아직 확정되지 않았어요.' : ''}${two[0]?.price < low.price ? ` 둘이 가면 1인 ${won(two[0].price)}부터예요.` : ''}<br><small>${SOURCES[low.source].name} ${checked(low.collectedAt)}</small></p>` : ''}
<a class="btn" href="${esc(link({ when: 30 }))}">날짜와 인원을 정해서 찾기</a>`,
    body: `${sections}
<section>${low ? made(hits, now, `오늘부터 ${DAYS}일 안에 떠나는 왕복 표를 세었고, 세금과 유류할증료를 포함한 성인 1인 값이에요. 예약할 때는 달라질 수 있어요.`) : ''}</section>
<section><h2>다른 도시</h2>${cityLinks(cityPath(slug))}</section>`,
  });
}

/** 한 도시에 이만큼은 있어야 출발지 페이지에 실어요. 하나가 마감돼도 고를 표가 남아요. */
const ENOUGH = 3;
/** 한 공항에서 연차를 하루까지만 쓰고 다녀올 수 있는 해외 표. 비행 시각을 알아야 연차를 셀 수 있어서, 시각이 나온 표만 실어요. */
export function fromPage(deals: Deal[], slug: string, code: string, site: string, now = Date.now()) {
  const today = todayKST(now), from = cityOf(code), base = { from: code, when: DAYS, leave: 1, to: 'region:해외', sureOnly: 'true' }, own = deals.filter((d) => d.from === code && !isKorea(d.to));
  const sure = (l: Hit[]) => l.filter((h) => h.confirmed !== false), seen = open(ask(base), own, today), hits = sure(seen), q = newResults({ ...plainQuery(today), from: code, end: addDays(today, DAYS), leave: 1, sureOnly: true }).q;
  const cities = firstOf(hits, (h) => cityOf(h.to)).map((low) => ({ low, city: cityOf(low.to), hits: hits.filter((h) => cityOf(h.to) === cityOf(low.to)) })).filter((c) => c.hits.length >= ENOUGH);
  const inside = new Set(cities.map((c) => c.city)), fit = hits.filter((h) => inside.has(cityOf(h.to))), low = fit[0];
  /** 떠난 공항으로 돌아와 도착하는 날과 시각 */
  const home = (h: Hit) => `${short(addDays(h.ret!, h.back!.arrDayOffset ?? 0))} ${h.back!.arr}`;
  const list = (l: Hit[], people = 1, named = true) => rows(l.map((h) => row(h, { ...q, adult: people }, named ? `${cityOf(h.to)} ` : '', [`${home(h)} ${from} 도착`, `연차 ${leaveDays(h)}일`, esc(h.airline), h.direct ? '직항' : h.direct === false && '경유', h.seats !== undefined && h.seats < 10 && `${h.seats}석 남음`])));
  /** 몇 자리가 남았는지 알려 주는 곳의 표만 둘이 갈 수 있다고 적어요. */
  const two = sure(open(ask({ ...base, adult: 2 }), own, today)).filter((h) => inside.has(cityOf(h.to)) && h.seats !== undefined), slugOf = (city: string) => CITY_PAGES.find(([, c]) => c === city)?.[0];
  return sheet({
    site, path: fromPath(slug), name: `${from} 출발 연차 하루 해외여행`,
    title: low ? `${from} 출발 연차 하루 해외여행 ${cities.length}곳, 왕복 ${man(low.price)}부터 | 막판항공권` : `${from} 출발 연차 하루 해외여행 | 막판항공권`,
    desc: low ? `${from}에서 떠나 연차를 하루까지만 쓰고 다녀오는 해외 왕복 항공권이에요. ${cities.slice(0, 4).map((c) => `${c.city} ${won(c.low.price)}`).join(', ')}부터. ${from}에 돌아오는 시각까지 보고 고르세요.` : `${from}에서 떠나 연차를 하루까지만 쓰고 다녀오는 해외 왕복 항공권을 모아요.`,
    hero: `${sticker(cities[0]?.city ?? '')}<h1>${from} 출발, 연차 하루로 다녀오는 해외여행</h1>
<p>${low ? `조건에 맞는 표가 3개 이상인 도시는 ${cities.length}곳이고, 이 중 ${short(low.depart)}에 떠나는 <a href="${esc(dealUrl(low, q))}" rel="nofollow">${cityOf(low.to)} ${price(low)} 표</a>가 가장 싸요. ${home(low)}에 ${from}에 도착해요.` : '지금은 모아 둔 표가 없어요. 새로 나오면 여기에 실어요.'}</p>
<a class="btn" href="${esc(ask(base))}">예산과 인원을 정해서 찾기</a>`,
    body: `${part('도시마다 가장 싼 표', cities.length ? table(['도시', '떠나는 날', '1인 왕복', `${from} 도착`], cities.map((c) => [`<a href="${esc(ask({ ...base, to: `city:${c.city}` }))}">${c.city}</a>`, short(c.low.depart), `<b>${price(c.low)}</b>`, home(c.low)])) : '')}
${part('연차 없이 다녀오는 표', list(firstOf(fit.filter((h) => leaveDays(h) === 0), (h) => cityOf(h.to)).slice(0, 5)))}
${part('두 자리 이상 남은 표', list(firstOf(two, (h) => cityOf(h.to)).slice(0, 5), 2))}
${cities.slice(0, 6).map((c) => part(`${from} 출발 ${c.city}`, list(firstOf(c.hits, when).slice(0, 4), 1, false) + (slugOf(c.city) ? `<p><small><a href="${cityPath(slugOf(c.city)!)}">${c.city} 항공권을 다른 출발지까지 보기</a></small></p>` : ''))).join('')}
<section><h2>연차는 이렇게 세었어요</h2><p>주말과 공휴일을 빼고, 밤 9시 뒤에 떠나는 날과 새벽 6시 전에 돌아오는 날도 빼고 세었어요. 비행 시각을 알려 주지 않는 표는 셀 수 없어서 싣지 않았고, 출발이 확정되지 않은 표도 뺐어요.</p>${low ? made(seen, now, `오늘부터 ${DAYS}일 안에 떠나는 표이고, 세금과 유류할증료를 포함한 성인 1인 값이에요. 예약할 때는 달라질 수 있어요.`) : ''}</section>
<section><h2>다른 도시</h2>${cityLinks(fromPath(slug))}</section>`,
  });
}
/** 도시 스티커 그림. 앱과 같은 그림을 페이지 안에 바로 넣어요. */
function sticker(city: string) {
  const code = CITIES.find((c) => c.city === city)?.codes[0];
  try { return readFileSync(`src/stickers/${code}.svg`, 'utf8').replace('<svg', '<svg aria-hidden="true"').trim(); } catch { return ''; }
}

/** 모든 검색 페이지와, 검색 엔진에 낼 사이트맵 */
export function cityFiles(deals: Deal[], site: string, now = Date.now()) {
  const day = todayKST(now);
  const pages = [
    ...FROM_PAGES.map(([slug, code]) => ({ fileName: `from/${slug}.html`, source: fromPage(deals, slug, code, site, now) })),
    ...CITY_PAGES.map(([slug, city]) => ({ fileName: `flights/${slug}.html`, source: cityPage(deals, slug, city, site, now) })),
  ];
  const urls = [site, ...[...FROM_PAGES.map(([slug]) => fromPath(slug)), ...CITY_PAGES.map(([slug]) => cityPath(slug))].map((path) => `${site}${path.slice(1)}`)];
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${u}</loc><lastmod>${day}</lastmod></url>`).join('\n')}\n</urlset>\n`;
  return [...pages, { fileName: 'sitemap.xml', source: sitemap }];
}
