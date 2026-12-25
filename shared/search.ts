import type { CityDeal, Deal, Hit, Leg, Overview, Query, RegularFare } from './types.ts';
import { cityOf, FAR, isKorea, place } from './places.ts';
import { SOURCES } from './sources.ts';
import { addDays, diffDays } from './dates.ts';

const max = (a: string, b: string) => (a > b ? a : b);
const min = (a: string, b: string) => (a < b ? a : b);

function matchFrom(q: string, code: string) {
  return !q || q === code || (q === 'SEL' && (code === 'ICN' || code === 'GMP'));
}
function matchTo(q: string, code: string) {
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

export function search(deals: Deal[], q: Query, today: string): Hit[] {
  const seatsNeeded = q.adult + q.child;
  const hits: Hit[] = [];
  for (const deal of deals) {
    if (q.trip !== deal.trip) continue;
    if (!matchFrom(q.from, deal.from) || !matchTo(q.to, deal.to)) continue;
    // 직항 여부를 모르는 표는 직항만 보기에서 빼요.
    if (q.directOnly && deal.direct !== true) continue;
    if (q.sureOnly && deal.confirmed === false) continue;
    if (q.bulkOnly && !isBulk(deal)) continue;
    if (q.cheaperOnly && !isCheaper(deal)) continue;
    if (deal.minPeople && seatsNeeded < deal.minPeople) continue;
    if (deal.seats !== undefined && deal.seats < seatsNeeded) continue;
    const days = departures(deal, q, today);
    if (days) hits.push(toHit(deal, days));
  }
  return hits.sort((a, b) => a.price - b.price || a.depart.localeCompare(b.depart));
}

/** 저장하거나 공유받은 표를 번호로 찾아요. 이제 팔지 않는 표는 빠져요. */
export const byId = (deals: Deal[], ids: string[], today: string): Hit[] =>
  deals.filter((d) => ids.includes(d.id) && d.departTo >= today).map((d) => toHit(d, [max(d.departFrom, today), d.departTo]));

/** 여행사 땡처리 표인지. 아니면 누구에게나 파는 일반 항공권이에요. */
const isBulk = (d: Deal) => !!SOURCES[d.source].bulk;
/** 같은 날짜의 일반 항공권 최저가보다 싼 비율. 더 비싸면 음수이고, 견줄 값이 없으면 undefined예요. */
export const saving = (d: Deal) => d.usual && (d.usual.price - d.price) / d.usual.price;
const isCheaper = (d: Deal) => (saving(d) ?? 0) > 0;
/** 일반 항공권보다 많이 싼순. 견줄 값이 없는 표는 뒤로 가요. */
export const bySaving = (a: Deal, b: Deal) => (saving(b) ?? -Infinity) - (saving(a) ?? -Infinity) || a.price - b.price;

/** 도시마다 최저가와 표 수를 세요. 가격 낮은순으로 돌려줘요. */
export function byCity(hits: Hit[]): CityDeal[] {
  const m = new Map<string, CityDeal>();
  for (const h of hits) {
    const city = cityOf(h.to), c = m.get(city), unsure = h.confirmed === false, bulk = isBulk(h), save = Math.max(0, saving(h) ?? 0);
    m.set(city, c
      ? { city, count: c.count + 1, price: Math.min(c.price, h.price), soonest: min(c.soonest, h.depart), unsure: h.price === c.price ? c.unsure && unsure : h.price < c.price ? unsure : c.unsure, bulk: c.bulk || bulk, save: Math.max(c.save, save) }
      : { city, count: 1, price: h.price, soonest: h.depart, unsure, bulk, save });
  }
  return [...m.values()].sort((a, b) => a.price - b.price || b.count - a.count);
}

/** 첫 화면 요약. 도착지 조건은 쓰지 않아요. 땡처리 앱이라서 땡처리 표가 있으면 그것만 앞세워요. */
export function overview(deals: Deal[], q: Query, today: string, regular: RegularFare[]): Overview {
  const all = search(deals, { ...q, to: '' }, today), special = all.filter(isBulk), cheaper = special.filter(isCheaper);
  const hits = [cheaper, special].find((l) => l.length) ?? all;
  // 첫 화면에 바로 보여 주는 표는 출발이 정해지고, 고른 기간 안에서만 파는 것만 골라요. 그래야 적힌 가격으로 정말 떠날 수 있어요.
  const five = (l: Hit[]) => {
    const seen = new Set<string>();
    return l.filter((h) => h.confirmed !== false && !seen.has(cityOf(h.to)) && seen.add(cityOf(h.to))).slice(0, 5);
  };
  const soon = five(hits.filter((h) => diffDays(today, h.departTo) <= 14)).sort((a, b) => a.depart.localeCompare(b.depart) || a.price - b.price);
  const best = five(cheaper.filter((h) => h.last === h.departTo).sort(bySaving));
  return { bulk: hits !== all, cheaper: hits === cheaper, total: hits.length, wall: byCity(hits), cities: byCity(all), soon, best, regular, collectedAt: hits.map((h) => h.collectedAt).sort()[0] };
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
    ...(h.ret && !isKorea(h.to) ? [{ name: '마이리얼트립', url: `https://air-web.myrealtrip.com/results?trip=A.${h.from}.A.${h.to}.${h.depart}%2FA.${h.to}.A.${h.from}.${h.ret}&adult=${q.adult}&cabins=ECONOMY&tripType=ROUND_TRIP`, sameTrip: true }] : []),
    { name: '대한항공', url: 'https://www.koreanair.com/', sameTrip: false },
    { name: '제주항공', url: 'https://www.jejuair.net/', sameTrip: false },
  ];
}
