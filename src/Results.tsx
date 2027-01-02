import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { CityDeal, Hit, Query, RegularFare } from '../shared/types.ts';
import { CITIES, cityIn, cityOf, fromLabel, toLabel } from '../shared/places.ts';
import { addDays, short, weekday } from '../shared/dates.ts';
import { compareLinks, isBulk, regularTrip } from '../shared/search.ts';
import { SOURCES } from '../shared/sources.ts';
import { useApi, useMany } from './api.ts';
import { dayPrices, shiftDay, shifts } from './daily.ts';
import { applyFilter, bagIn, conditions, type Condition } from './filter.ts';
import { condLine, dateLabel, man, outdated, passengerLabel, pickDay, won } from './format.ts';
import { Links } from './Links.tsx';
import { listOf } from './list.ts';
import { Loosen } from './Loosen.tsx';
import type { Relaxed } from './relax.ts';
import { CityRow, DealRow, dots, Failed, FEES, Tools } from './Row.tsx';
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

/** 숙소까지 더한 값을 셈할 수 있는 표. 떠나는 것이 정해졌고 현지에 내리고 떠나는 시각을 알아야 해요. */
const planned = (h: Hit) => h.confirmed !== false && h.trip === 'round' && !pickDay(h) && !!h.out?.arr && !!h.back?.dep;
/** 도시는 이만큼 먼저 보여 줘요. */
const FEW = 10;

interface Props {
  view: ResultsView; today: string;
  /** 목록 옆에 고른 표를 펼쳐 두는 넓은 화면인지 */
  wide: boolean; change: (p: Partial<ResultsView>, toTop?: boolean) => void; edit: () => void;
  openFilter: () => void;
  /** 도시 하나의 표 보기. 보던 종류(tab)와, 예산이 넘는 곳이면 펼친 상태(over)를 함께 넘겨요. */
  drill: (city: string, more: Partial<ResultsView>) => void;
  show: (h: Hit, regular: RegularFare[]) => void; compare: (l: Hit[]) => void;
  kept: boolean; keep: () => void;
}

export function Results({ view, today, wide, change, edit, openFilter, drill, show, compare, kept, keep }: Props) {
  const { q, filter, sort, shown, over, moved } = view;
  const { data, failed, retry } = useApi('search', q), { chosen, total, setTotal } = useContext(Tools);
  const [said, setSaid] = useState<string>(), [told, tell] = useState(false), [aside, setAside] = useState<'untimed' | 'bag'>();
  const city = cityIn(q.to), cap = filter.maxPrice || Infinity, budget = `${filter.maxPrice / 10000}만원`, people = q.adult + q.child;
  const { all, near, count, kind, rows, beyond, cities, far, lead } = useMemo(() => listOf(view, data?.hits), [view, data]);
  const mine = (h: Hit) => kind === 'all' || isBulk(h) === (kind === 'bulk'), here = useMemo(() => new Set(near.map((h) => cityOf(h.to))), [near]), found = cities ? here.size : near.length, unit = cities ? '곳' : '개';
  const daily = useMemo(() => (city ? applyFilter(data?.hits ?? [], { ...filter, day: '', maxPrice: 0 }).filter(mine) : []), [data, filter, city, kind]);

  // 순위에 넣지 못한 표. 비행 시각을 몰라서 연차를 셀 수 없거나, 부치는 짐 값을 몰라서 더 낼 돈을 알 수 없어요.
  const untimed = useMemo(() => applyFilter(data?.untimed ?? [], filter).filter(mine), [data, filter, kind]);
  const unbagged = useMemo(() => (filter.bag.length ? applyFilter(data?.hits ?? [], { ...filter, bag: [] }).filter((h) => mine(h) && bagIn(h) === undefined) : []), [data, filter, kind]);

  // 기간을 넓히거나 하루 옮기면 예산 안의 표가 얼마나 더 나오는지
  const wider: Query = { ...q, dateMode: 'within', start: today, end: addDays(today, 60) }, narrow = q.end < wider.end, near1 = cities ? shifts(q, today) : [];
  const [later, ...others] = useMany('search', [narrow ? wider : q, ...near1.map((s) => s.q)]);
  const more = useMemo(() => {
    if (!narrow || !later) return 0;
    const l = applyFilter(later.hits, { ...filter, day: '' });
    return cities ? new Set(l.map((h) => cityOf(h.to))).size - found : l.filter(mine).length - rows.length;
  }, [narrow, later, filter, found, rows.length, kind]);
  const fresh = near1.map((s, i) => ({ ...s, n: others[i] ? new Set(applyFilter(others[i]!.hits, filter).map((h) => cityOf(h.to)).filter((c) => !here.has(c))).size : 0 })).filter((s) => s.n);

  const chips = conditions(q, filter), old = outdated(near[0]?.collectedAt);
  const trip = q.trip === 'round' ? '왕복' : '편도', exact = q.dateMode === 'exact';
  const off = (c: Condition) => change({ ...(c.q ? { q: { ...q, ...c.q } } : { filter: { ...filter, ...c.f } }), shown: FIRST, moved: undefined }, true);
  const loosen = (r: Relaxed) => change({ ...newResults(r.q, r.filter.maxPrice), filter: r.filter, tab: undefined, over: undefined, moved: undefined }, true);
  const share = async () => {
    const url = toUrl(view);
    setSaid(await send(`${fromLabel(q.from)}에서 ${toLabel(q.to)}, ${dateLabel(q)}, ${passengerLabel(q)}${filter.maxPrice ? `, 1인 ${budget} 이하` : ''} 항공권`, url, new URL(url, import.meta.env.MODE === 'web' ? location.href : __SITE__).href) || undefined);
  };

  const key = toUrl({ ...newResults(q), filter });
  useEffect(() => tell(false), [key]);
  useEffect(() => {
    if (data) track('search', { budget: filter.maxPrice, from: q.from, to: q.to, people, leave: q.leave, by: q.by, days: `${q.start}~${q.end}`, special: count.bulk, normal: count.normal, all: all.length, zero: !near.length }, 'impression');
  }, [key, !!data]);

  const limit = people > 1 ? '1인 ' + budget : budget;
  const low = Math.min(...rows.map((h) => h.price)), cheapest = Math.min(...all.map((h) => h.price)), word = kind === 'all' ? '항공권' : kind === 'bulk' ? '땡처리' : '일반 항공권';
  const row = (h: Hit) => <li key={h.id}><DealRow h={h} from={q.from} people={people} exact={exact} best={h.price === cheapest} mixed={!city} on={wide && lead?.id === h.id} open={() => show(h, data!.regular)} /></li>;
  const cityList = (l: CityDeal[], out?: boolean) => <ul className="rows">{l.map((c) => <li key={c.city}><CityRow c={c} people={people} from={sort === 'price'} best={!out && c.price === cheapest} open={() => drill(c.city, { tab: view.tab, over: out })} /></li>)}</ul>;
  const plans = (cities ? cities.map((c) => c.low) : rows).filter(planned).slice(0, 3);
  const save = <button className={near.length ? 'chip' : 'btn sub wide'} aria-pressed={kept} onClick={() => { tell(!kept); keep(); }}><Icon name="save" size={18} />{kept ? '저장한 조건' : near.length ? '조건 저장' : '이 조건 저장하기'}</button>;
  const keeping = told && kept && <p className="saying" role="status">저장했어요. 다음에 열면 새로 나온 표와 값이 내린 표, 사라진 표를 알려 드려요.</p>;

  return (
    <main className="results" tabIndex={-1}>
      <header className="top">
        <h1>{fromLabel(q.from)} <Icon name="to" /><span className="hide">에서</span> {toLabel(q.to)}</h1>
        {!wide && <button className="link" onClick={edit}>조건 바꾸기</button>}
        <p>{dots(condLine(q, true).split(' · '))}</p>
        {moved && <p className="moved" role="status">링크의 날짜가 지나서 오늘부터 30일로 찾았어요</p>}
      </header>
      <div className="chips" role="group" aria-label="저장, 필터, 정렬">
        {(near.length > 0 || !data) && save}
        {!wide && <button className="chip" disabled={!data} onClick={openFilter}>필터{chips.length > 0 && ` ${chips.length}`}</button>}
        <select className="chip" name="sort" aria-label="정렬" value={sort} onChange={(e) => { const s = e.target.value as Sort; change({ sort: s, shown: FIRST, ...((s === 'leave' || s === 'new') && { grouped: false }) }, true); }}>
          {Object.entries(SORTS).filter(([k]) => k !== 'leave' || q.trip === 'round').map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select>
      </div>
      {near.length > 0 && keeping}
      {chips.length > 0 && <div className="conds" role="group" aria-label="고른 조건">{chips.map((c) => <button key={c.label} className="chip" aria-pressed onClick={() => off(c)} aria-label={`${c.label} 조건 지우기`}>{c.label}<Icon name="x" size={14} /></button>)}</div>}

      <p className="hide" role="status">{failed ? '' : !data ? '항공권을 찾고 있어요…' : cities ? `${found}곳을 찾았어요` : `표 ${found}개를 찾았어요`}</p>
      {failed ? <Failed retry={retry} /> : !data ? (
        <div aria-hidden="true"><div className="head"><div className="ghost line" /></div><div className="rows">{Array.from({ length: 5 }, (_, i) => <div className="row" key={i}><div className="ghost line" /></div>)}</div></div>
      ) : <>
        <div className="head">
          <h2>{!found ? all.length ? `${limit} 안에는 표가 없어요` : `이 조건에는 ${city ? `${city} ` : ''}표가 없어요` : `${cap < Infinity ? `${limit} 안에 ` : ''}${cities ? `${found}곳` : `${found.toLocaleString('ko-KR')}개`}`}</h2>
          {!city && found > 0 && <button className="link" onClick={() => change({ grouped: !cities, shown: FIRST, ...(!cities && (sort === 'leave' || sort === 'new') && { sort: 'price' as Sort }) }, true)}>{cities ? '표로 펼쳐 보기' : '도시별로 보기'}</button>}
          {!found && all.length > 0 && <p>지금 가장 싼 표는 1인 {won(cheapest)}이에요.</p>}
          {found > 0 && <p className={people > 1 ? 'fees' : undefined}>{total && people > 1 ? `${people}명 ${trip} 합계` : `1인 ${trip}`} · {FEES}</p>}
          {found > 0 && people > 1 && <button className="link" onClick={() => setTotal(!total)}>{total ? '1인 값으로 보기' : `${people}명 합계로 보기`}</button>}
          {old && <p>{old}</p>}
        </div>
        {near.length > 0 && <div className="kinds" role="group" aria-label="표 종류">
          {!q.bulkOnly && !q.cheaperOnly && !!count.bulk && !!count.normal && <button aria-pressed={kind === 'all'} onClick={() => change({ tab: undefined, shown: FIRST, over: undefined, peek: undefined })}>전체 {found.toLocaleString('ko-KR')}{unit}</button>}
          {!q.bulkOnly && !q.cheaperOnly && ([['bulk', '땡처리'], ['normal', '일반']] as const).map(([k, name]) => <button key={k} aria-pressed={kind === k} disabled={!count[k]} onClick={() => change({ tab: k, shown: FIRST, over: undefined, peek: undefined })}>{name} {count[k].toLocaleString('ko-KR')}{unit}</button>)}
          {plans.length > 1 && !chosen.length && <button className="link" onClick={() => compare(plans)}>숙소 합쳐 비교<Icon name="next" size={16} /></button>}
        </div>}
        {near.length > 0 && low > cheapest && <p className="saying">
          {kind === 'bulk' ? '일반 항공권이' : '땡처리가'} 더 저렴해요. <button className="link" onClick={() => change({ tab: undefined, sort: 'price', shown: FIRST, over: undefined, peek: undefined })}>전체 1인 최저 {won(cheapest)} 보기</button>
        </p>}
        {near.length > 0 && !count.bulk && !q.bulkOnly && <p className="saying">지금 조건에 맞는 땡처리는 없어서 일반 항공권을 보여 드려요.</p>}
        {!found && <div className="empty">{save}{keeping}<Loosen q={q} filter={filter} today={today} go={loosen} />{city && !all.length && <OtherSites city={city} q={q} today={today} />}</div>}

        {cities ? <>
          {cityList(shown > FIRST ? cities : cities.slice(0, FEW))}
          {cities.length > FEW && shown === FIRST && <button className="more" onClick={() => change({ shown: PAGE })}>나머지 {cities.length - FEW}곳 보기</button>}
        </> : <>
          <ul className="rows">{rows.slice(0, shown).map(row)}</ul>
          {rows.length > shown && <button className="more" onClick={() => change({ shown: shown + PAGE })}>나머지 {word} {(rows.length - shown).toLocaleString('ko-KR')}개{rows.length - shown > PAGE && ` 중 ${PAGE}개`} 보기</button>}
        </>}
        {city && <DayPrices word={word} hits={daily} day={filter.day} pick={(day) => change({ filter: { ...filter, day }, shown: FIRST, moved: undefined })} />}
        {(more > 0 || fresh.length > 0) && <div className="pair">
          {fresh.map((s) => <button key={s.by} className="soft" onClick={() => change({ q: s.q, moved: undefined, shown: FIRST }, true)}>하루 {s.by < 0 ? '앞당기면' : '늦추면'} 새로 {s.n}곳에 갈 수 있어요<Icon name="next" size={18} /></button>)}
          {more > 0 && <button className="soft" onClick={() => change({ q: wider, filter: { ...filter, day: '' }, moved: undefined, shown: FIRST }, true)}>기간을 60일로 넓히면 {more.toLocaleString('ko-KR')}{unit} 더 있어요<Icon name="next" size={18} /></button>}
        </div>}
        {(cities ? far : beyond).length > 0 && <>
          <Fold open={!!over} set={() => change({ over: !over })}>{limit}이 넘는 {cities ? `곳 ${far.length}곳` : `${word} ${beyond.length.toLocaleString('ko-KR')}개`}</Fold>
          {over && (cities ? cityList(far, true) : <ul className="rows">{beyond.slice(0, PAGE).map(row)}</ul>)}
        </>}
        {([['bag', unbagged, '부치는 짐 값을 알 수 없는 표', '짐 값을 더 내면 순위가 바뀔 수 있어서 따로 모았어요. 판매처에서 짐 값을 확인하세요.'], ['untimed', untimed, '시간 미확인으로 제외한 표', `비행 시각을 몰라서 ${q.leave !== undefined ? '연차를 셀' : '돌아오는 시각을 맞출'} 수 없는 표예요. 판매처에서 시각을 확인하세요.`]] as const).map(([k, l, name, why]) => l.length > 0 && (
          <div key={k}>
            <Fold open={aside === k} set={() => setAside(aside === k ? undefined : k)}>{name} {l.length.toLocaleString('ko-KR')}개</Fold>
            {aside === k && <><p className="saying">{why}{l.length > PAGE && ` 싼 것부터 ${PAGE}개만 보여 드려요.`}</p><ul className="rows">{l.slice(0, PAGE).map(row)}</ul></>}
          </div>
        ))}

        <section className="keep"><button className="btn sub wide" onClick={share}><Icon name="send" />{said ?? '이 목록 보내기'}</button></section>
        <Elsewhere />
      </>}
    </main>
  );
}
