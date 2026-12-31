import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { CityDeal, Hit, Query, RegularFare } from '../shared/types.ts';
import { CITIES, cityIn, cityOf, fromLabel, toLabel } from '../shared/places.ts';
import { addDays, short, weekday } from '../shared/dates.ts';
import { compareLinks, grouped, isBulk, leading, regularTrip } from '../shared/search.ts';
import { SOURCES } from '../shared/sources.ts';
import { useApi } from './api.ts';
import { dayPrices, shiftDay } from './daily.ts';
import { applyFilter, conditions, sorted, type Condition } from './filter.ts';
import { condLine, dateLabel, man, outdated, passengerLabel, together, won } from './format.ts';
import { Links } from './Links.tsx';
import { Loosen } from './Loosen.tsx';
import type { Relaxed } from './relax.ts';
import { CityRow, DealRow, Failed, FEES, Tools } from './Row.tsx';
import { Icon } from './Sticker.tsx';
import { send, track } from './toss.ts';
import { FIRST, newResults, PAGE, SORTS, toUrl, type ResultsView, type Sort } from './view.ts';

/** 가는 날마다 가장 싼 표의 가격. 막대를 누르면 그날 떠나는 표만 남아요. */
function DayPrices({ word, hits, day, pick }: { word: string; hits: Hit[]; day: string; pick: (day: string) => void }) {
  const box = useRef<HTMLUListElement>(null);
  const days = useMemo(() => dayPrices(hits), [hits]), all = days.map(([, n]) => n), min = Math.min(...all), max = Math.max(...all);
  const shift = useMemo(() => shiftDay(hits, day), [hits, day]);
  useLayoutEffect(() => {
    // 가장 싼 날이 가운데에 보이게 옆으로 넘겨 둬요.
    const ul = box.current, li = ul?.querySelector<HTMLElement>('.low');
    if (ul && li) ul.scrollLeft = li.offsetLeft - (ul.clientWidth - li.clientWidth) / 2;
  }, [min, days.length]);
  if (days.length < 3) return null;
  const said = (n: number | undefined, how: string) => n !== undefined && `하루 ${how} ${n ? `${won(Math.abs(n))} ${n > 0 ? '더 들어요' : '아껴요'}` : '값이 같아요'}`;
  return (
    <section className="daily" aria-labelledby="daily">
      <h3 id="daily">가는 날마다 {word} 최저가 <small>만원</small></h3>
      <p>누르면 그날 표만 보여요.{hits.some((h) => h.departFrom !== h.departTo) && ' 날짜를 고르는 표는 빼고 셌어요.'}</p>
      <ul ref={box}>
        {days.map(([d, n]) => (
          <li key={d} className={n === min ? 'low' : ''}><button aria-pressed={d === day} aria-label={`${short(d)} ${man(n)}`} onClick={() => pick(d === day ? '' : d)}>
            <b>{(Math.ceil(n / 1000) / 10).toFixed(1)}</b><i style={{ height: `${(n / max) * 64}px` }} /><span>{+d.slice(5, 7)}.{+d.slice(8)}<br />{weekday(d)}</span>
          </button></li>
        ))}
      </ul>
      {shift && <p className="shift"><b>{short(shift.day)} 출발 {shift.stay}일 일정</b>을 {[said(shift.before, '앞당기면'), said(shift.after, '늦추면')].filter(Boolean).join(', ')}</p>}
    </section>
  );
}

/** 모은 표가 없는 도시를 다른 사이트에서 찾기 */
function OtherSites({ city, q, today }: { city: string; q: Query; today: string }) {
  const code = CITIES.find((c) => c.city === city)?.codes[0], trip = code && regularTrip(q, code, today);
  if (!trip) return null;
  return (
    <section className="regular" aria-labelledby="regular">
      <h3 id="regular">다른 사이트에서 {city} 찾기</h3>
      <p>{short(trip.depart)}{trip.ret && ` ~ ${short(trip.ret)}`}, {cityOf(trip.from)} 출발로 열려요</p>
      <Links list={compareLinks(trip, q).filter((l) => l.sameTrip)} />
    </section>
  );
}

/** 가격을 가져올 수 없는 곳은 특가 페이지로 바로 이어 줘요. */
const Elsewhere = () => (
  <section className="other">
    <h3>이 목록에 없는 특가도 확인해 보세요</h3>
    <p>아래 사이트의 가격은 여기에 나오지 않아요. 누르면 특가 페이지가 바로 열려요.</p>
    <Links list={[
      { name: '모두투어 땡처리', url: SOURCES.modetour.home },
      { name: '트립닷컴 초특가', url: 'https://kr.trip.com/sale/w/11419/krflightevergreen.html?locale=ko-kr&curr=krw' },
      { name: '스카이스캐너 임박 특가', url: 'https://www.skyscanner.co.kr/flights/last-minute-deals/' },
      { name: '투어비스 요일 특가', url: 'https://tourvis.com/promotions/air/air-weekday-special-sale' },
    ]} />
  </section>
);

/** 접어 둔 목록을 펼치는 단추 */
const Fold = ({ open, set, children }: { open: boolean; set: () => void; children: ReactNode }) => (
  <button className={open ? 'fold open' : 'fold'} aria-expanded={open} onClick={set}>{children}<Icon name="down" size={18} /></button>
);

interface Props {
  view: ResultsView; today: string;
  /** 목록 옆에 고른 표를 펼쳐 두는 넓은 화면인지 */
  wide: boolean; change: (p: Partial<ResultsView>, toTop?: boolean) => void; edit: () => void;
  openFilter: () => void; drill: (city: string) => void; show: (h: Hit, regular: RegularFare[]) => void; compare: (l: Hit[]) => void;
  kept: boolean; keep: () => void;
}

export function Results({ view, today, wide, change, edit, openFilter, drill, show, compare, kept, keep }: Props) {
  const { q, filter, sort, shown, tab, over, moved, peek } = view;
  const { data, failed, retry } = useApi('search', q), { chosen } = useContext(Tools);
  const [said, setSaid] = useState<string>();
  const [rest, setRest] = useState(false);
  const city = cityIn(q.to), cap = filter.maxPrice || Infinity, budget = `${filter.maxPrice / 10000}만원`;
  // 예산을 넘는 표는 숨기지 않고 아래에 접어 둬요. 그래서 예산만 빼고 걸러요.
  const all = useMemo(() => sorted(applyFilter(data?.hits ?? [], { ...filter, maxPrice: 0 }), sort), [data, filter, sort]);
  const near = useMemo(() => all.filter((h) => h.price <= cap), [all, cap]);
  const bulk = near.filter(isBulk), normal = near.length - bulk.length;
  const kind = tab ?? (bulk.length || !normal ? 'bulk' : 'normal'), mine = (h: Hit) => isBulk(h) === (kind === 'bulk');
  const groups = !city && view.grouped;
  const rows = near.filter(mine), beyond = all.filter((h) => h.price > cap && mine(h));
  const daily = useMemo(() => (city ? applyFilter(data?.hits ?? [], { ...filter, day: '', maxPrice: 0 }).filter(mine) : []), [data, filter, city, kind]);
  const cities = useMemo(() => {
    if (!groups) return;
    // 첫 화면과 같은 기준으로 세어서, 눌러서 온 숫자와 같은 수가 나와요.
    const first = grouped(leading(near).hits), seen = new Set(first.map((c) => c.city));
    const others = grouped(near).filter((c) => !seen.has(c.city));
    for (const c of others) seen.add(c.city);
    return { first, others, beyond: grouped(all).filter((c) => !seen.has(c.city)) };
  }, [groups, near, all]);

  // 기간을 넓히면 예산 안의 표가 얼마나 더 나오는지
  const far = addDays(today, 60), wider: Query = { ...q, dateMode: 'within', start: today, end: far }, narrow = q.end < far;
  const later = useApi('search', narrow ? wider : q).data;
  const more = useMemo(() => {
    if (!narrow || !later) return 0;
    const l = applyFilter(later.hits, { ...filter, day: '' });
    return cities ? grouped(leading(l).hits).length - cities.first.length : l.filter(mine).length - rows.length;
  }, [narrow, later, filter, cities, rows.length, kind]);

  // 넓은 화면에서는 맨 위 표를 옆에 먼저 펼쳐요. 보던 표가 조건을 바꿔서 빠졌을 때도 그래요.
  const lead = groups || !data ? undefined : peek && all.some((h) => h.id === peek.id) ? peek : rows[0];
  useEffect(() => { if (wide && data && lead?.id !== peek?.id) change({ peek: lead }); }, [wide, !!data, lead?.id, peek?.id]);

  const chips = conditions(q, filter), old = outdated(near[0]?.collectedAt);
  const trip = q.trip === 'round' ? '왕복' : '편도', exact = q.dateMode === 'exact';
  const off = (c: Condition) => change({ ...(c.q ? { q: { ...q, ...c.q } } : { filter: { ...filter, ...c.f } }), shown: FIRST, moved: undefined }, true);
  const loosen = (r: Relaxed) => change({ ...newResults(r.q, r.filter.maxPrice), filter: r.filter, tab: undefined, over: undefined, moved: undefined }, true);
  const share = async () => {
    const url = toUrl({ ...newResults(q), filter });
    setSaid(await send(`${fromLabel(q.from)}에서 ${toLabel(q.to)}, ${dateLabel(q)}, ${passengerLabel(q)}${filter.maxPrice ? `, 1인 ${budget} 이하` : ''} 항공권`, url, new URL(url, import.meta.env.MODE === 'web' ? location.href : __SITE__).href) || undefined);
  };

  const key = toUrl({ ...newResults(q), filter });
  useEffect(() => {
    if (data) track('search', { budget: filter.maxPrice, from: q.from, to: q.to, people: q.adult + q.child, days: `${q.start}~${q.end}`, special: bulk.length, normal, all: all.length }, 'impression');
  }, [key, !!data]);

  const row = (h: Hit, best: boolean) => <li key={h.id}><DealRow h={h} from={q.from} exact={exact} best={best} mixed={!city} on={wide && peek?.id === h.id} open={() => { track('open_deal', { source: h.source, in_budget: h.price <= cap, special: isBulk(h) }); show(h, data!.regular); }} /></li>;
  const cityList = (l: CityDeal[], tagged = false) => <ul className="rows">{l.map((c) => <li key={c.city}><CityRow c={c} count from={sort === 'price'} best={tagged && c.price === Math.min(...l.map((x) => x.price))} open={() => drill(c.city)} /></li>)}</ul>;
  const low = Math.min(...rows.map((h) => h.price)), cheapest = Math.min(...all.map((h) => h.price));
  const word = kind === 'bulk' ? '땡처리' : '일반 항공권', count = cities ? cities.first.length : near.length;

  return (
    <main className="results" tabIndex={-1}>
      <header className="top">
        <h1>{fromLabel(q.from)} <Icon name="to" /><span className="hide">에서</span> {toLabel(q.to)}</h1>
        {!wide && <button className="link" onClick={edit}>조건 바꾸기</button>}
        <p>{condLine(q, true)}</p>
        {moved && <p className="moved" role="status">링크의 날짜가 지나서 오늘부터 30일로 찾았어요</p>}
      </header>
      <div className="chips" role="group" aria-label="고른 조건과 정렬">
        {chips.slice(0, 4).map((c) => <button key={c.label} className="chip" aria-pressed onClick={() => off(c)} aria-label={`${c.label} 조건 지우기`}>{c.label}<Icon name="x" size={14} /></button>)}
        {!wide && <button className="chip" disabled={!data} onClick={openFilter}>필터{chips.length > 0 && ` ${chips.length}`}</button>}
        <select className="chip" name="sort" aria-label="정렬" value={sort} onChange={(e) => { const s = e.target.value as Sort; change({ sort: s, shown: FIRST, ...((s === 'leave' || s === 'new') && { grouped: false }) }, true); }}>
          {Object.entries(SORTS).filter(([k]) => k !== 'leave' || q.trip === 'round').map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select>
      </div>

      <p className="hide" role="status">{failed ? '' : !data ? '항공권을 찾고 있어요…' : cities ? `${count}곳을 찾았어요` : `표 ${count}개를 찾았어요`}</p>
      {failed ? <Failed retry={retry} /> : !data ? (
        <div aria-hidden="true"><div className="head"><div className="ghost line" /></div><div className="rows">{Array.from({ length: 5 }, (_, i) => <div className="row" key={i}><div className="ghost line" /></div>)}</div></div>
      ) : <>
        <div className="head">
          <h2>{!count ? all.length ? `${budget} 안에는 표가 없어요` : `이 조건에는 ${city ? `${city} ` : ''}표가 없어요` : `${cap < Infinity ? `${budget} 안에 ` : ''}${cities ? `${count}곳` : `${count.toLocaleString('ko-KR')}개`}`}</h2>
          {!count && all.length > 0 && <p>1인당 {man(cheapest - cap)}을 올리면 {together(q)} 갈 수 있어요. 가장 싼 표가 {won(cheapest)}이에요.</p>}
          {count > 0 && <p>1인 {trip} · {FEES}</p>}
          {old && <p>{old}</p>}
          {!city && <button className="link" onClick={() => change({ grouped: !groups, shown: FIRST, ...(!groups && (sort === 'leave' || sort === 'new') && { sort: 'price' as Sort }) }, true)}>{groups ? '표로 펼쳐 보기' : '도시별로 보기'}</button>}
        </div>
        {!cities && near.length > 0 && (
          <div className="kinds" role="group" aria-label="표 종류">
            {([['bulk', '땡처리', bulk.length], ['normal', '일반', normal]] as const).map(([k, name, n]) => <button key={k} aria-pressed={kind === k} disabled={!n} onClick={() => change({ tab: k === 'normal' ? k : undefined, shown: FIRST, over: undefined })}>{name} {n.toLocaleString('ko-KR')}</button>)}
          </div>
        )}
        {!count && <div className="empty"><Loosen q={q} filter={filter} today={today} go={loosen} />{city && !all.length && <OtherSites city={city} q={q} today={today} />}</div>}

        {cities ? <>
          {cityList(cities.first, true)}
          {cities.others.length > 0 && <Fold open={rest} set={() => setRest(!rest)}>일반 항공권으로 갈 수 있는 곳 {cities.others.length}곳</Fold>}
          {rest && cityList(cities.others)}
          {cities.beyond.length > 0 && <Fold open={!!over} set={() => change({ over: !over })}>{budget}이 넘는 곳 {cities.beyond.length}곳</Fold>}
          {over && cityList(cities.beyond)}
        </> : <>
          <ul className="rows">{rows.slice(0, shown).map((h) => row(h, h.price === low))}</ul>
          {rows.length > shown && <button className="more" onClick={() => change({ shown: shown + PAGE })}>나머지 {word} {(rows.length - shown).toLocaleString('ko-KR')}개{rows.length - shown > PAGE && ` 중 ${PAGE}개`} 보기</button>}
          {rows.length > 1 && !chosen.length && <div className="pair"><button className="btn wide" onClick={() => compare(rows.slice(0, 2))}>위 두 항공편 비교하기</button></div>}
        </>}
        {city && <DayPrices word={word} hits={daily} day={filter.day} pick={(day) => change({ filter: { ...filter, day }, shown: FIRST, moved: undefined })} />}
        {more > 0 && <div className="pair"><button className="soft" onClick={() => change({ q: wider, filter: { ...filter, day: '' }, moved: undefined, shown: FIRST }, true)}>기간을 60일로 넓히면 {more.toLocaleString('ko-KR')}{cities ? '곳' : '개'} 더 있어요<Icon name="next" size={18} /></button></div>}
        {!cities && beyond.length > 0 && <>
          <Fold open={!!over} set={() => change({ over: !over })}>{budget}이 넘는 {word} {beyond.length.toLocaleString('ko-KR')}개</Fold>
          {over && <ul className="rows">{beyond.slice(0, PAGE).map((h) => row(h, false))}</ul>}
        </>}

        <section className="keep">
          <h3>이 조건으로 다시 찾기</h3>
          <p>{kept ? '저장해 뒀어요. 다음에 열면 새로 나온 표를 세어 드려요.' : '표는 금방 마감돼요. 조건을 저장하면 다음에 열 때 새로 나온 표부터 볼 수 있어요.'}</p>
          <div><button className="btn sub" aria-pressed={kept} onClick={keep}><Icon name="save" />{kept ? '조건을 저장했어요' : '조건 저장'}</button><button className="btn sub" onClick={share}><Icon name="send" />{said ?? '링크 보내기'}</button></div>
        </section>
        <Elsewhere />
      </>}
    </main>
  );
}
