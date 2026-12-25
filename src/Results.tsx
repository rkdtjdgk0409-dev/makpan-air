import { Fragment, useLayoutEffect, useMemo, useRef } from 'react';
import type { CityDeal, Hit, Query, RegularFare } from '../shared/types.ts';
import { CITIES, cityIn, cityOf, fromLabel, toLabel } from '../shared/places.ts';
import { addDays, short, weekday } from '../shared/dates.ts';
import { byCity, bySaving, compareLinks, regularTrip } from '../shared/search.ts';
import { SOURCES } from '../shared/sources.ts';
import { useApi } from './api.ts';
import { applyFilter, countFilter, NO_FILTER } from './filter.ts';
import { dateLabel, man, outdated, passengerLabel } from './format.ts';
import { Links } from './Links.tsx';
import { COMPARED, DealRow, Failed, Price } from './Row.tsx';
import { Icon, Sticker } from './Sticker.tsx';
import { PAGE, SORTS, type ResultsView, type Sort } from './view.ts';

function CityRow({ c, exact, best, open }: { c: CityDeal; exact: boolean; best: boolean; open: () => void }) {
  return (
    <button className="row" onClick={open}>
      <Sticker city={c.city} size={64} />
      <span className="what"><b>{c.city}</b><span>{short(c.soonest)}{!exact && '부터'} 출발</span>{c.unsure && <span className="mind">최저가는 출발 미확정</span>}</span>
      <span className="how"><Price n={c.price} from best={best} />{c.save >= 0.01 && <span className="good">최대 {Math.floor(c.save * 100)}% 싸요</span>}<span>표 {c.count}개</span></span>
      <Icon name="next" size={18} />
    </button>
  );
}

/** 가는 날마다 가장 싼 표의 가격. 막대를 누르면 그날 떠나는 표만 남아요. */
function DayPrices({ hits, day, pick }: { hits: Hit[]; day: string; pick: (day: string) => void }) {
  const box = useRef<HTMLUListElement>(null);
  const low = new Map<string, number>();
  // 날짜를 고르는 표는 어느 날의 가격인지 몰라서 빼요.
  const fixed = hits.filter((h) => h.departFrom === h.departTo);
  for (const h of fixed) low.set(h.depart, Math.min(low.get(h.depart) ?? Infinity, h.price));
  const days = [...low].sort(([a], [b]) => a.localeCompare(b)), all = [...low.values()], min = Math.min(...all), max = Math.max(...all);
  useLayoutEffect(() => {
    // 가장 싼 날이 가운데에 보이게 옆으로 넘겨 둬요.
    const ul = box.current, li = ul?.querySelector<HTMLElement>('.low');
    if (ul && li) ul.scrollLeft = li.offsetLeft - (ul.clientWidth - li.clientWidth) / 2;
  }, [min, days.length]);
  if (days.length < 3) return null;
  return (
    <section className="daily" aria-labelledby="daily">
      <h3 id="daily">가는 날마다 최저가 <small>만원</small></h3>
      <p>누르면 그날 표만 보여요.{fixed.length < hits.length && ' 날짜를 고르는 표는 빼고 셌어요.'}</p>
      <ul ref={box}>
        {days.map(([d, n]) => (
          <li key={d} className={n === min ? 'low' : ''}><button aria-pressed={d === day} aria-label={`${short(d)} ${man(n)}`} onClick={() => pick(d === day ? '' : d)}>
            <b>{(Math.ceil(n / 1000) / 10).toFixed(1)}</b><i style={{ height: `${(n / max) * 64}px` }} /><span>{+d.slice(5, 7)}.{+d.slice(8)}<br />{weekday(d)}</span>
          </button></li>
        ))}
      </ul>
    </section>
  );
}

/** 고른 도시에 표가 없을 때. 조건을 넓히면 나오는 표와 일반 항공권 검색으로 이어 줘요. */
function NoCity({ city, q, today, again }: { city: string; q: Query; today: string; again: (p: Partial<Query>) => void }) {
  // 두 명부터 파는 표가 많아서 인원도 두 명으로 넓혀 봐요.
  const wide: Query = { ...q, from: '', dateMode: 'within', start: today, end: addDays(today, 180), adult: Math.max(q.adult, 2), directOnly: false, bulkOnly: false, cheaperOnly: false };
  const n = useApi('search', wide).data?.hits.length;
  const code = CITIES.find((c) => c.city === city)?.codes[0], trip = code && regularTrip(q, code, today);
  return (
    <>
      <h2>이 조건에는 {city} 표가 없어요</h2>
      {!!n && <><p>출발지와 기간, 인원을 넓히면 표가 {n}개 있어요.</p><button className="btn" onClick={() => again(wide)}>{city} 표 {n}개 보기</button></>}
      {trip && (
        <section className="regular" aria-labelledby="regular">
          <h3 id="regular">다른 사이트에서 찾기</h3>
          <p>{short(trip.depart)}{trip.ret && ` ~ ${short(trip.ret)}`}, {cityOf(trip.from)} 출발로 열려요</p>
          <Links list={compareLinks(trip, q).filter((l) => l.sameTrip)} />
        </section>
      )}
      {n === 0 && <button className="btn" onClick={() => again({ to: '', dateMode: 'within', start: today, end: addDays(today, 60) })}>60일 안에 갈 수 있는 곳 보기</button>}
    </>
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

interface Props {
  view: ResultsView; today: string; change: (p: Partial<ResultsView>, toTop?: boolean) => void; edit: () => void;
  openFilter: (hits: Hit[]) => void; only: (p: Partial<Query>) => void; drill: (city: string) => void; show: (h: Hit, regular: RegularFare[]) => void; again: (p: Partial<Query>) => void;
}

export function Results({ view, today, change, edit, openFilter, only, drill, show, again }: Props) {
  const { q, filter, sort, shown, grouped } = view;
  const { data, failed, retry } = useApi('search', q);
  const city = cityIn(q.to);
  const hits = useMemo(() => {
    const l = applyFilter(data?.hits ?? [], filter);
    return sort === 'save' ? l.sort(bySaving) : sort === 'soon' ? l.sort((a, b) => a.depart.localeCompare(b.depart) || a.price - b.price) : l;
  }, [data, filter, sort]);
  const daily = useMemo(() => (city ? applyFilter(data?.hits ?? [], { ...filter, day: '' }) : []), [data, filter, city]);
  const cities = useMemo(() => {
    if (city || !grouped) return;
    const l = byCity(hits);
    return sort === 'save' ? l.sort((a, b) => b.save - a.save || a.price - b.price) : sort === 'soon' ? l.sort((a, b) => a.soonest.localeCompare(b.soonest) || a.price - b.price) : l;
  }, [hits, city, grouped, sort]);
  // 땡처리 표가 있는 도시를 먼저 보여 주고, 일반 항공권만 있는 도시는 아래에 따로 모아요.
  const groups = cities && [{ name: '땡처리 표가 있는 곳', list: cities.filter((c) => c.bulk) }, { name: '일반 항공권만 있는 곳', list: cities.filter((c) => !c.bulk) }].filter((g) => g.list.length);
  const lowest = (l: { price: number }[]) => l.reduce((n, x) => Math.min(n, x.price), Infinity);
  const low = lowest(hits);
  const total = cities ? cities.length : hits.length;
  const on = countFilter(filter), old = outdated(hits[0]?.collectedAt);
  const far = addDays(today, 60), wide = !q.to && q.dateMode === 'within' && q.end >= far;

  return (
    <main className="results" tabIndex={-1}>
      <header className="band">
        <div>
          <h1>{fromLabel(q.from)} <Icon name="to" /><span className="hide">에서</span> {toLabel(q.to)}</h1>
          <p>{dateLabel(q)}{q.dateMode === 'within' && ' 사이'}<br />{passengerLabel(q)}{q.directOnly && ', 직항만'}</p>
          <button onClick={edit}>조건 바꾸기</button>
        </div>
        <Sticker city={city} size={116} now />
      </header>
      <div className="chips" role="group" aria-label="정렬과 필터">
        <button className="chip" aria-pressed={on > 0} disabled={!data} onClick={() => openFilter(data!.hits)}>필터{on > 0 && ` ${on}`}</button>
        {filter.maxPrice > 0 && (
          <button className="chip" aria-pressed onClick={() => change({ filter: { ...filter, maxPrice: 0 } }, true)} aria-label={`${filter.maxPrice / 10000}만원 이하 조건 지우기`}>{filter.maxPrice / 10000}만원 이하<Icon name="x" size={14} /></button>
        )}
        {filter.day && <button className="chip" aria-pressed onClick={() => change({ filter: { ...filter, day: '' } }, true)} aria-label={`${short(filter.day)} 출발 조건 지우기`}>{short(filter.day)} 출발<Icon name="x" size={14} /></button>}
        <select className="chip" name="sort" aria-label="정렬" value={sort} onChange={(e) => change({ sort: e.target.value as Sort, shown: PAGE }, true)}>
          {Object.entries(SORTS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select>
        {!city && <button className="chip" aria-pressed={grouped} onClick={() => change({ grouped: !grouped, shown: PAGE }, true)}>도시별</button>}
        <button className="chip" aria-pressed={q.bulkOnly} onClick={() => only({ bulkOnly: !q.bulkOnly })}>땡처리만</button>
        <button className="chip" aria-pressed={q.cheaperOnly} onClick={() => only({ cheaperOnly: !q.cheaperOnly })}>일반보다 싼 표</button>
        <button className="chip" aria-pressed={q.sureOnly} onClick={() => only({ sureOnly: !q.sureOnly })} aria-label="출발 미확정 제외">미확정 제외</button>
      </div>

      <p className="hide" role="status">{failed ? '' : !data ? '항공권을 찾고 있어요…' : cities ? `${total}곳을 찾았어요` : `표 ${total}개를 찾았어요`}</p>
      {failed ? <Failed retry={retry} /> : !data ? (
        <div aria-hidden="true"><div className="head"><div className="ghost line" /></div><div className="rows">{Array.from({ length: 7 }, (_, i) => <div className="row" key={i}><div className="ghost pic" /><div className="ghost line" /></div>)}</div></div>
      ) : !total ? (
        <div className="state">
          <Sticker city="none" size={104} />
          {city && !on ? <NoCity city={city} q={q} today={today} again={again} /> : <>
            <h2>{q.to && !on ? `이 조건에는 ${q.to.slice(7)} 표가 없어요` : '조건에 맞는 표가 없어요'}</h2>
            {on > 0
              ? <><p>필터를 지우면 표 {data.hits.length}개를 볼 수 있어요.</p><button className="btn" onClick={() => change({ filter: NO_FILTER }, true)}>필터 지우기</button></>
              : !wide ? <><p>싼 표는 날짜와 목적지를 넓힐수록 잘 나와요.</p><button className="btn" onClick={() => again({ to: '', dateMode: 'within', start: today, end: far })}>60일 안에 갈 수 있는 곳 보기</button></>
              : q.from ? <><p>{fromLabel(q.from)}에서 떠나는 표가 지금은 없어요.</p><button className="btn" onClick={() => again({ from: '' })}>다른 출발지까지 보기</button></>
              : <p>표가 새로 나오면 여기에 보여요.</p>}
          </>}
        </div>
      ) : (
        <>
          <div className="head">
            <h2>{cities ? `${total}곳에 갈 수 있어요` : `표 ${total}개`}</h2>
            <p>1인 {q.trip === 'round' ? '왕복' : '편도'} {cities ? '최저가' : '가격'}, 세금과 유류할증료 포함</p>
            {hits.some((h) => h.usual) && <p>{COMPARED}</p>}
            {old && <p>{old}</p>}
          </div>
          {city && <DayPrices hits={daily} day={filter.day} pick={(day) => change({ filter: { ...filter, day }, shown: PAGE })} />}
          {groups ? groups.map(({ name, list }) => (
            <Fragment key={name}>
              {groups.length > 1 && <h3 className="kind">{name}</h3>}
              <ul className="rows">{list.map((c) => <li key={c.city}><CityRow c={c} exact={q.dateMode === 'exact'} best={c.price === lowest(list)} open={() => drill(c.city)} /></li>)}</ul>
            </Fragment>
          )) : <ul className="rows">{hits.slice(0, shown).map((h) => <li key={h.id}><DealRow h={h} today={today} from={q.from} exact={q.dateMode === 'exact'} best={h.price === low} alone={!!city} open={() => show(h, data.regular)} /></li>)}</ul>}
          {!cities && hits.length > shown && <button className="more" onClick={() => change({ shown: shown + PAGE })}>{hits.length - shown}개 더 보기</button>}
        </>
      )}
      {data && <Elsewhere />}
    </main>
  );
}
