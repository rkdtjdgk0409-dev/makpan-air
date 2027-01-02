import type { CityDeal, Deal, Hit, Leg, Overview, Query, RegularFare } from './types.ts';
import { cityOf, FAR, isKorea, place } from './places.ts';
import { SOURCES } from './sources.ts';
import { addDays, diffDays } from './dates.ts';
import { leaveDays } from './leave.ts';
import { quickAsks } from './quick.ts';

const max = (a: string, b: string) => (a > b ? a : b);
const min = (a: string, b: string) => (a < b ? a : b);

function matchFrom(q: string, code: string) {
  return !q || q === code || (q === 'SEL' && (code === 'ICN' || code === 'GMP'));
}
function matchTo(q: string, code: string) {
  if (q === 'region:해외') return !isKorea(code);
  return !q || q === code || (q.startsWith('city:') && cityOf(code) === q.slice(5)) || (q.startsWith('region:') && place(code)?.region === q.slice(7));
}

/** 조건에 맞는 가장 빠른 출발일과 가장 늦은 출발일. 없으면 undefined. */
function departures(deal: Deal, q: Query, today: string): [string, string] | undefined {
  const first = max(deal.departFrom, today);
  // 일정 일수를 모르는 왕복도 하룻밤은 자고 와야 해요.
  const back = deal.trip === 'oneway' ? 0 : deal.stayDays ? deal.stayDays - 1 : 1;
  if (q.dateMode === 'exact') {
    if (deal.trip === 'round' && q.end <= q.start) return;
    if (q.start < first || q.start > deal.departTo) return;
    // 일정 일수를 모르는 왕복은 가는 날만 맞춰 보여 주고, 화면에서 귀국일 확인이 필요하다고 알려요.
    if (deal.stayDays && addDays(q.start, back) !== q.end) return;
    return [q.start, q.start];
  }
  const from = max(first, q.start);
  const last = min(deal.departTo, addDays(q.end, -back));
  return from <= last ? [from, last] : undefined;
}

const toHit = (deal: Deal, [depart, last]: [string, string]): Hit =>
  ({ ...deal, depart, last, ret: deal.stayDays ? addDays(depart, deal.stayDays - 1) : undefined });

/** 가격 낮은순. 값이 같으면 출발이 정해진 표, 그다음은 빨리 떠나는 표예요. */
export const byLow = (a: Hit, b: Hit) => a.price - b.price || +(a.confirmed === false) - +(b.confirmed === false) || (a.depart < b.depart ? -1 : +(a.depart > b.depart));

/** 왕복 표가 쓸 수 있는 연차와 돌아오는 시각에 맞는지. 비행 시각이나 귀국일을 몰라서 따질 수 없으면 undefined예요. */
function fitsTime(h: Hit, { trip, leave, by }: Query): boolean | undefined {
  if (trip === 'oneway') return true;
  const arr = h.back?.arr, late = by !== undefined && arr && (!!h.back!.arrDayOffset || arr > by);
  const timed = h.ret && h.out?.dep && arr, over = leave !== undefined && timed && (leaveDays(h) ?? Infinity) > leave;
  return late || over ? false : (by !== undefined && !arr) || (leave !== undefined && !timed) ? undefined : true;
}

/** 조건에 맞는 표. untimed는 비행 시각을 몰라서 연차나 돌아오는 시각을 따지지 못하고 뺀 표예요. */
function sift(deals: Deal[], q: Query, today: string) {
  const seatsNeeded = q.adult + q.child, hits: Hit[] = [], untimed: Hit[] = [];
  for (const deal of deals) {
    if (q.trip !== deal.trip) continue;
    if (!matchFrom(q.from, deal.from) || !matchTo(q.to, deal.to)) continue;
    // 직항 여부를 모르는 표는 직항만 보기에서 빼요.
    if (q.directOnly && deal.direct !== true) continue;
    if (q.sureOnly && deal.confirmed === false) continue;
    if (!kindOf(deal, q)) continue;
    if (deal.minPeople && seatsNeeded < deal.minPeople) continue;
    if (deal.seats !== undefined && deal.seats < seatsNeeded) continue;
    const days = departures(deal, q, today);
    if (!days) continue;
    const hit = toHit(deal, days), fits = fitsTime(hit, q);
    if (fits) hits.push(hit);
    else if (fits === undefined) untimed.push(hit);
  }
  return { hits, untimed };
}
/** 땡처리만, 일반보다 싼 표만 보기로 했을 때 남는 표인지 */
const kindOf = (d: Deal, q: Query) => (!q.bulkOnly || isBulk(d)) && (!q.cheaperOnly || isCheaper(d));

/** 가격 낮은순 */
export function searchAll(deals: Deal[], q: Query, today: string) {
  const { hits, untimed } = sift(deals, q, today);
  return { hits: hits.sort(byLow), untimed: untimed.sort(byLow) };
}
export const search = (deals: Deal[], q: Query, today: string): Hit[] => searchAll(deals, q, today).hits;

/** 저장하거나 공유받은 표를 번호로 찾아요. 이제 팔지 않는 표는 빠져요. */
export const byId = (deals: Deal[], ids: string[], today: string): Hit[] =>
  deals.filter((d) => ids.includes(d.id) && d.departTo >= today).map((d) => toHit(d, [max(d.departFrom, today), d.departTo]));

/** 여행사 땡처리 표인지. 아니면 누구에게나 파는 일반 항공권이에요. */
export const isBulk = (d: Deal) => !!SOURCES[d.source].bulk;
/** 같은 날짜의 일반 항공권 최저가보다 싼 비율. 더 비싸면 음수이고, 견줄 값이 없으면 undefined예요. */
export const saving = (d: Deal) => d.usual && (d.usual.price - d.price) / d.usual.price;
export const isCheaper = (d: Deal) => (saving(d) ?? 0) > 0;
/** 일반 항공권보다 많이 싼순. 견줄 값이 없는 표는 뒤로 가요. */
export const bySaving = (a: Deal, b: Deal) => (saving(b) ?? -Infinity) - (saving(a) ?? -Infinity) || a.price - b.price;

/** 도시마다 하나로 묶어요. 받은 순서에서 처음 나온 표가 그 도시의 대표이고, 도시도 그 순서로 돌려줘요. */
export function grouped(hits: Hit[]): CityDeal[] {
  const m = new Map<string, CityDeal>();
  for (const h of hits) {
    const city = cityOf(h.to), c = m.get(city);
    if (c) { c.count++; c.bulk ||= isBulk(h); } else m.set(city, { city, count: 1, price: h.price, unsure: h.confirmed === false, bulk: isBulk(h), low: h });
  }
  return [...m.values()];
}
/** 도시마다 최저가와 표 수를 세요. 가격 낮은순으로 돌려줘요. */
export const byCity = (hits: Hit[]) => cheapFirst([...hits].sort(byLow));
/** 이미 가격 낮은순으로 늘어놓은 표를 도시로 묶어요. */
const cheapFirst = (sorted: Hit[]) => grouped(sorted).sort((a, b) => a.price - b.price || b.count - a.count);

/** 앞세울 표. 일반 항공권보다 싼 땡처리 표, 그런 표가 없으면 땡처리 표, 그것도 없으면 모두예요. */
export function leading(all: Hit[]) {
  const special = all.filter(isBulk), cheaper = special.filter(isCheaper), hits = [cheaper, special].find((l) => l.length) ?? all;
  return { bulk: hits !== all, cheaper: hits === cheaper, hits };
}

/** 첫 화면에 쓰는 요약. 도착지 조건은 쓰지 않아요. 땡처리만 보고 있을 때도 일반 항공권으로 갈 수 있는 곳을 세어 둬요. */
export function overview(deals: Deal[], q: Query, today: string, regular: RegularFare[], project: (hits: Hit[]) => Hit[] = (hits) => hits): Overview {
  const every = searchAll(deals, { ...q, to: '', bulkOnly: false, cheaperOnly: false }, today);
  const priced = project(every.hits), all = priced.filter((h) => kindOf(h, q)), { hits } = leading(all);
  /** 날짜가 그대로인 바로 가기는 이미 찾은 표에서 걸러요. 수만 개를 다시 훑으면 느린 휴대폰에서 첫 화면이 늦게 떠요. */
  const found = (a: Query) => (a.dateMode === q.dateMode && a.start === q.start && a.end === q.end ? all.filter((h) => fitsTime(h, a)) : project(sift(deals, a, today).hits));
  const quickPrices = quickAsks(q, today).map((a) => {
    const lows = new Map<string, number>();
    for (const h of found(a.q)) {
      if (a.max && h.price > a.max) continue;
      const city = cityOf(h.to);
      lows.set(city, Math.min(lows.get(city) ?? Infinity, h.price));
    }
    return [...lows.values()];
  });
  return {
    cities: cheapFirst(all), bulk: cheapFirst(priced.filter((h) => isBulk(h) && kindOf(h, q))), normal: cheapFirst(priced.filter((h) => !isBulk(h))),
    hits, untimed: every.untimed.filter((h) => kindOf(h, q)).map((h) => h.price),
    quick: quickPrices.map((l) => l.length), quickPrices,
    regular, collectedAt: hits.map((h) => h.collectedAt).sort()[0],
  };
}

const hour = (l?: Leg) => (l?.dep ? +l.dep.slice(0, 2) : undefined);

/** 국내선은 돌아올 때 귀국이라고 하지 않아요. */
export const homeward = (to: string) => (isKorea(to) ? '복귀' : '귀국');

/** 싼 대신 감수해야 하는 점. 판매처가 준 사실에서만 계산해요. */
export function tradeoffs(h: Hit, today: string): string[] {
  const out: string[] = [];
  if (h.confirmed === false) out.push('출발 미확정');
  const left = diffDays(today, h.depart);
  if (left <= 7 && h.departFrom === h.departTo) out.push(left <= 0 ? '오늘 출발' : `${left}일 뒤 출발`);
  const o = hour(h.out), b = hour(h.back);
  if (o !== undefined && o >= 20) out.push('밤 출발');
  if (o !== undefined && o < 7) out.push('새벽 출발');
  if (b !== undefined && (b < 5 || b >= 22)) out.push(`심야 ${homeward(h.to)}`);
  if (h.stayDays && h.stayDays <= 3) out.push('짧은 일정');
  if (h.direct === false) out.push('경유');
  if (h.trip === 'round' && !h.ret) out.push('귀국일 확인 필요');
  if (h.minPeople && h.minPeople > 1) out.push(`${h.minPeople}명부터 예약`);
  return out;
}

/** 귀국일을 모르는 왕복 표를 일반 항공권과 비교할 때 쓸 귀국일 */
export function compareReturn(h: Hit, q: Pick<Query, 'dateMode' | 'end'>) {
  if (h.trip === 'oneway') return;
  if (h.ret) return h.ret;
  if (q.dateMode === 'exact' && q.end >= h.depart) return q.end;
  // 화면에 견준 값이 있으면 그 값과 같은 날짜를 열어요.
  return h.usual?.depart === h.depart ? h.usual.ret : addDays(h.depart, 4);
}

/** 모은 표가 없는 도시를 다른 사이트에서 찾을 때 쓸 일정. 기간으로 찾는 중이면 일주일 뒤부터 4박, 먼 곳은 7박으로 잡아요. */
export function regularTrip(q: Query, to: string, today: string) {
  const from = q.from && q.from !== 'SEL' ? q.from : isKorea(to) ? 'GMP' : 'ICN';
  if (q.dateMode === 'exact') return { from, to, depart: q.start, ret: q.trip === 'round' ? q.end : undefined };
  const nights = Math.min(FAR.includes(place(to)?.region ?? '') ? 7 : 4, diffDays(q.start, q.end));
  const depart = min(max(q.start, addDays(today, 7)), addDays(q.end, -nights));
  return { from, to, depart, ret: q.trip === 'round' ? addDays(depart, nights) : undefined };
}

/** 트립닷컴은 공항이 아니라 도시 코드로 찾아요. 공항 코드와 다른 도시만 적어요. */
const METRO: Record<string, string> = {
  ICN: 'SEL', GMP: 'SEL', NRT: 'TYO', HND: 'TYO', KIX: 'OSA', CTS: 'SPK', PVG: 'SHA', PEK: 'BJS', PKX: 'BJS', KTI: 'PNH', TSA: 'TPE', DMK: 'BKK', CXR: 'NHA', CGK: 'JKT', SAI: 'REP',
  CDG: 'PAR', LHR: 'LON', FCO: 'ROM', MXP: 'MIL', JFK: 'NYC', EWR: 'NYC', IAD: 'WAS', ORD: 'CHI', YYZ: 'YTO', GRU: 'SAO', GIG: 'RIO', EZE: 'BUE',
};

/** 같은 조건으로 일반 항공권 검색 화면을 여는 주소 */
export function compareLinks(h: Pick<Hit, 'from' | 'to' | 'depart'> & { ret?: string }, q: Pick<Query, 'adult' | 'child' | 'infant'>) {
  const ymd = (s: string) => s.replaceAll('-', '');
  const ko = (a: string, b: string, d: string) => `${a}:airport-${b}:airport-${ymd(d)}`;
  const legs = [ko(h.from, h.to, h.depart), ...(h.ret ? [ko(h.to, h.from, h.ret)] : [])].join('/');
  const naver = new URLSearchParams({ adult: String(q.adult), fareType: 'Y' });
  if (q.child) naver.set('child', String(q.child));
  if (q.infant) naver.set('infant', String(q.infant));
  const sky = [h.from, h.to].map((s) => s.toLowerCase()).concat([h.depart, h.ret].filter((x): x is string => !!x).map((s) => ymd(s).slice(2)));
  const kayak = [`${h.from}-${h.to}`, h.depart, h.ret, `${q.adult}adults`].filter(Boolean).join('/');
  const [dcity, acity] = [h.from, h.to].map((s) => (METRO[s] ?? s).toLowerCase());
  const trip = new URLSearchParams({ dcity, acity, dairport: h.from.toLowerCase(), aairport: h.to.toLowerCase(), ddate: h.depart });
  if (h.ret) trip.set('rdate', h.ret);
  for (const [k, v] of Object.entries({ triptype: h.ret ? 'rt' : 'ow', class: 'y', quantity: String(q.adult), locale: 'ko-KR', curr: 'KRW' })) trip.set(k, v);
  return [
    // 네이버 국내선은 주소 형식이 달라서 국제선만 이어 줘요.
    ...(isKorea(h.to) ? [] : [{ name: '네이버 항공권', url: `https://flight.naver.com/flights/international/${legs}?${naver}`, sameTrip: true }]),
    { name: '스카이스캐너', url: `https://www.skyscanner.co.kr/transport/flights/${sky.join('/')}/?adultsv2=${q.adult}`, sameTrip: true },
    { name: '카약', url: `https://www.kayak.co.kr/flights/${kayak}`, sameTrip: true },
    { name: '트립닷컴', url: `https://kr.trip.com/flights/showfarefirst?${trip}`, sameTrip: true },
    // 마이리얼트립 검색 도구가 돌려주는 주소와 같은 형식이에요. 국제선 왕복 형식만 확인했어요.
    ...(h.ret && !isKorea(h.to) ? [{ name: '마이리얼트립', url: `https://air-web.myrealtrip.com/results?trip=A.${h.from}.A.${h.to}.${h.depart}%2FA.${h.to}.A.${h.from}.${h.ret}&adult=${q.adult}${q.child ? `&child=${q.child}` : ''}${q.infant ? `&infant=${q.infant}` : ''}&cabins=ECONOMY&tripType=ROUND_TRIP`, sameTrip: true }] : []),
    { name: '대한항공', url: 'https://www.koreanair.com/', sameTrip: false },
    { name: '제주항공', url: 'https://www.jejuair.net/', sameTrip: false },
  ];
}
