import { useContext, useEffect, useId, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import type { Hit, Overview, Query, RegularFare } from '../shared/types.ts';
import { fromLabel, isKorea, toLabel } from '../shared/places.ts';
import { addDays } from '../shared/dates.ts';
import { quickAsks, type QuickAsk } from '../shared/quick.ts';
import { isBulk } from '../shared/search.ts';
import { cityLinks, INTRO, TERMS } from './about.ts';
import { useMany } from './api.ts';
import { budgetShortcuts, inBudget, pool } from './budget.ts';
import { NO_FILTER } from './filter.ts';
import { BY, byLabel, checked, dateLabel, keyFacts, leaveLabel, man, md, outdated, passengerLabel, pickDay, seenAt, together, won } from './format.ts';
import { planFor, SimContext, SimLine } from './SimBridge.tsx';
import { priceNote } from './quotes.ts';
import { Loosen } from './Loosen.tsx';
import { eased, heroOf, raise, reach } from './reach.ts';
import { StickerRow, Tools } from './Row.tsx';
import { shelves } from './shelves.ts';
import { Icon, Sticker } from './Sticker.tsx';
import { trackOnce } from './toss.ts';
import { newResults, type ResultsView, type Sort } from './view.ts';

export type Field = 'from' | 'to' | 'dates' | 'people';
interface FormProps { q: Query; patch: (p: Partial<Query>) => void; open: (v: Field) => void }
interface Props extends FormProps {
  wide: boolean;
  info?: Overview; busy: boolean; failed: boolean; retry: () => void;
  /** 1인 예산과 막대의 양 끝, 만원 */
  budget: number; range: { min: number; max: number }; setBudget: (n: number) => void;
  openShare: () => void;
  /** 첫 화면 아래 목록 가운데 고른 것. 표를 보고 돌아와도 그대로 있어요. */
  shelf: Sort; setShelf: (s: Sort) => void;
  /** 지난번에 다녀간 시각 */
  last?: string;
  /** 예산 안의 표 보기 */
  run: (p?: Partial<Query>, sort?: Sort, view?: Partial<ResultsView>) => void;
  /** 바로 가기를 누르면 그 조건의 목록 보기 */
  quick: (a: QuickAsk) => void;
  /** 검색 칸에 고른 조건으로 찾기 */
  search: () => void;
  show: (h: Hit, regular: RegularFare[]) => void;
  today: string;
  /** 지금 조건을 저장했는지, 저장하기 */
  kept: (v: ResultsView) => boolean; keep: (v: ResultsView) => void;
  /** 맨 위에 놓는 '지난번 이후' 단추. 저장한 것이 없으면 없어요. */
  news: ReactNode;
}

/** 만원 단위 막대. 홈의 예산과 필터의 최대 가격이 같이 써요. */
export function Range({ name, label, value, min, max, say, set }: { name: string; label: string; value: number; min: number; max: number; say: string; set: (n: number) => void }) {
  const id = useId();
  const at = max > min ? (Math.max(min, Math.min(value, max)) - min) / (max - min) : 1;
  return (
    <div className="range">
      <label className="hide" htmlFor={id}>{label}</label>
      <input id={id} name={name} type="range" min={min} max={max} value={value} aria-valuetext={say} style={{ '--at': at } as CSSProperties} onChange={(e) => set(+e.target.value)} />
    </div>
  );
}

/** 가장 먼저 정하는 것. 예산 위에 둬서, 아래에 보이는 값이 누구의 어떤 조건인지 바로 알 수 있어요. */
function Asked({ q, patch, open }: FormProps) {
  const days = [...new Set([0, 1, 2, 3, ...(q.leave === undefined ? [] : [q.leave])])];
  return (
    <div className="asks">
      <button onClick={() => open('from')}><span className="hide">출발 공항 바꾸기, 지금 </span>{q.from ? fromLabel(q.from) : '전국'} 출발<Icon name="down" size={16} /></button>
      <button onClick={() => open('people')}><span className="hide">인원 바꾸기, 지금 </span>{passengerLabel(q)}<Icon name="down" size={16} /></button>
      {q.trip === 'round' && (
        <select name="leave" aria-label="쓸 수 있는 연차" value={q.leave ?? ''} onChange={(e) => patch({ leave: e.target.value ? +e.target.value : undefined })}>
          <option value="">연차 상관없이</option>{days.map((n) => <option key={n} value={n}>{leaveLabel(n)}</option>)}
        </select>
      )}
    </div>
  );
}

/** 땡처리가 없을 때, 조건을 하나만 바꾸면 몇 곳이 나오고 얼마가 드는지 */
function Offers({ q, patch, info, today, budget, setBudget }: Props & { info: Overview }) {
  const list = useMemo(() => eased({ ...q, to: '' }, today).slice(0, 2), [q, today]), got = useMany('overview', list.map((e) => e.q)), up = raise(info.bulk, budget);
  const rows = [
    ...list.flatMap((e, i) => { const l = inBudget(got[i]?.bulk ?? [], budget); return l.length ? [{ label: e.label, say: `땡처리 ${l.length}곳, 1인 ${won(l[0].price)}부터`, go: () => patch({ ...e.q, to: q.to }) }] : []; }),
    ...(up ? [{ label: `예산을 ${up.budget}만원으로 올리기`, say: `땡처리 ${up.cities}곳, 1인 ${won(up.over)} 더 들어요`, go: () => setBudget(up.budget) }] : []),
  ];
  return rows.length > 0 && <>
    <p className="lead">조건을 하나만 바꾸면 땡처리가 나와요</p>
    <ul className="loosen">{rows.map((r) => <li key={r.label}><button onClick={r.go}><b>{r.label}</b><span>{r.say}</span></button></li>)}</ul>
  </>;
}

function Hero(p: Props & { info: Overview }) {
  const { q, patch, info, busy, today, budget, range: { min, max }, setBudget, run, kept, keep } = p;
  const trip = q.trip === 'round' ? '왕복' : '편도', old = outdated(info.collectedAt), state = heroOf(info, budget), got = reach(info, budget), view = newResults({ ...q, to: '' }, state === 'none' ? 0 : budget * 10000), saved = kept(view);
  /** 땡처리는 없고 일반 항공권만 있어요. */
  const some = state === 'normal' || state === 'wait', dates = `${md(q.start)} ~ ${md(q.end)}`;
  useEffect(() => { if (!busy) trackOnce('home', 'home', { state, special: got.bulk, normal: got.normal, all: got.total, budget, people: q.adult + q.child, leave: q.leave }, 'impression'); }, [busy]);
  const save = (main: boolean) => <>
    <button className={main ? 'btn light wide' : 'btn clear wide'} aria-pressed={saved} onClick={() => keep(view)}><Icon name="save" />{saved ? '저장한 조건이에요' : '이 조건 저장하기'}</button>
    {saved && <p className="lead" role="status">다음에 열면 새로 나온 표와 내린 표를 여기에서 알려 드려요.</p>}
  </>;
  if (state === 'none') {
    return (
      <div aria-busy={busy}>
        <div className="none"><h1>이 조건으로는<br />나온 표가 없어요</h1><Sticker city="none" size={92} now /></div>
        <Loosen q={{ ...q, to: '' }} filter={NO_FILTER} today={today} go={(r) => patch({ ...r.q, to: q.to })} />
        {save(false)}
      </div>
    );
  }
  const low = pool(info)[0].price, up = Math.ceil(low / 10000);
  const regular = (main: boolean) => <button className={main ? 'btn light wide' : 'btn clear wide'} disabled={busy} onClick={() => run({ to: '', bulkOnly: false, cheaperOnly: false }, undefined, { tab: 'normal' })}>일반 항공권 {got.normal}곳 보기</button>;
  return (
    <div className="live" aria-busy={busy}>
      <h1>{trip} 항공권 <span className="tag">{budget}만원</span>{some ? ' 안에' : '이면'}<br />{{ all: `${got.total}곳에 갈 수 있어요`, normal: `${got.normal}곳에 갈 수 있어요`, wait: '땡처리는 아직 없어요', low: '갈 수 있는 곳이 없어요' }[state]}</h1>
      <p className="lead">{{
        all: `${dates} · 1인 항공권 값 기준, 유심은 별도`, normal: `${dates} · 1인 일반 항공권 값 기준, 유심은 별도`,
        wait: `${dates}에 떠나는 일반 항공권은 ${got.normal}곳 있어요.`, low: `1인당 ${man(low - budget * 10000)}을 올리면 ${together(q)} 갈 수 있어요`,
      }[state]}</p>
      {old && <p className="lead">{old}</p>}
      <Range name="budget" label={`1인 ${trip} 예산`} value={budget} min={min} max={max} say={`${budget}만원, 땡처리 ${got.bulk}곳, 일반 항공권 ${got.normal}곳`} set={setBudget} />
      <p className="ends" aria-hidden="true"><span>{min}만원</span><span>{max}만원</span></p>
      {state === 'all' && <button className="btn light wide" disabled={busy} onClick={() => run({ to: '' })}>예산 안에 있는 {got.total}곳 보기<Icon name="to" /></button>}
      {state === 'low' ? <button className="btn light" onClick={() => setBudget(up)}>예산을 {up}만원으로 올리기</button> : state === 'normal' ? regular(true) : state === 'wait' && <>{save(true)}{regular(false)}</>}
      {state === 'wait' && <Offers {...p} />}

      {got.untimed > 0 && <p className="small">비행 시각 미확인으로 {got.untimed.toLocaleString('ko-KR')}개 제외</p>}
    </div>
  );
}

/** 첫 화면에서는 켜고 끄는 조건만 보여 줘요. sheet는 연차까지 고르는 시트, pane은 바로 아래에 필터가 따로 있는 넓은 화면이에요. */
export function SearchForm({ q, patch, open, run, action, place = 'home' }: FormProps & { run: () => void; action?: string; place?: 'home' | 'sheet' | 'pane' }) {
  return (
    <section className="form" aria-label="항공권 검색">
      <div className="trip" role="group" aria-label="여정">
        {(['round', 'oneway'] as const).map((t) => (
          <button key={t} aria-pressed={q.trip === t} onClick={() => patch({ trip: t, end: t === 'round' && q.end <= q.start ? addDays(q.start, 3) : q.end })}>{t === 'round' ? '왕복' : '편도'}</button>
        ))}
      </div>
      <div className="route">
        <button onClick={() => open('from')}><span>출발</span><b>{fromLabel(q.from)}</b></button>
        <Icon name="to" size={22} />
        <button onClick={() => open('to')}><span>도착</span><b>{toLabel(q.to)}</b></button>
      </div>
      <div className="cells">
        <button onClick={() => open('dates')}><span>{q.dateMode === 'within' ? '이 기간 안에서' : q.trip === 'round' ? '가는 날과 오는 날' : '가는 날'}</span><b>{dateLabel(q)}</b></button>
        {/* 첫 화면은 바로 위 단추에서 인원을 골라요. */}
        {place !== 'home' && <button onClick={() => open('people')}><span>인원</span><b>{passengerLabel(q)}</b></button>}
      </div>
      {place !== 'pane' && <Flags q={q} patch={patch} leave={place === 'sheet'} />}
      <button className="btn wide" onClick={run}>{action ?? '항공권 검색'}</button>
    </section>
  );
}

/** 켜고 끄는 조건. leave면 쓸 수 있는 연차와 돌아오는 시각도 골라요. 고르는 칸이 없는 곳에서도, 골라 둔 것은 숨기지 않고 끌 수 있게 해요. */
export function Flags({ q, patch, leave }: Pick<FormProps, 'q' | 'patch'> & { leave?: boolean }) {
  return (
    <>
      <div className="checks">
        {([['directOnly', '직항만'], ['bulkOnly', '땡처리만'], ['cheaperOnly', '일반 항공권보다 싼 표만'], ['sureOnly', '출발 미확정 제외']] as const).map(([k, label]) => (
          <label key={k}><input type="checkbox" name={k} checked={q[k]} onChange={(e) => patch({ [k]: e.target.checked })} />{label}</label>
        ))}
        {!leave && q.leave !== undefined && <label><input type="checkbox" name="leave" checked onChange={() => patch({ leave: undefined })} />{leaveLabel(q.leave)}</label>}
        {!leave && q.by && <label><input type="checkbox" name="by" checked onChange={() => patch({ by: undefined })} />{byLabel(q.by)}</label>}
      </div>
      {leave && q.trip === 'round' && <>
        <div className="leave" role="group" aria-labelledby="leave">
          <b id="leave">쓸 수 있는 연차</b>
          <div>{([undefined, 0, 1, 2, 3] as const).map((n) => <button key={n ?? 'any'} className="chip" aria-pressed={q.leave === n} onClick={() => patch({ leave: n })}>{n === undefined ? '상관없어요' : n ? `${n}일` : '안 써요'}</button>)}</div>
        </div>
        <div className="leave" role="group" aria-labelledby="by">
          <b id="by">돌아오는 날 도착 시각</b>
          <div><button className="chip" aria-pressed={!q.by} onClick={() => patch({ by: undefined })}>상관없어요</button>{BY.map(([t, name]) => <button key={t} className="chip" aria-pressed={q.by === t} onClick={() => patch({ by: t })}>{name}까지</button>)}</div>
        </div>
        {(q.leave !== undefined || q.by) && <p className="hint">{q.leave !== undefined && '연차는 밤 9시 뒤에 떠나거나 새벽 6시 전에 돌아오는 날을 빼고 세요. '}비행 시각을 알려 주지 않는 표는 따질 수 없어서 따로 모아 둬요.</p>}
      </>}
    </>
  );
}

/** 바로 볼 만한 표. 목록이 여럿이면 단추로 바꿔 봐요. */
function Shelves({ q, info, today, budget, last, show, run, shelf, setShelf }: Props & { info: Overview }) {
  const lists = shelves(info.hits, budget * 10000, today, last), now = lists.find((l) => l.sort === shelf) ?? lists[0];
  if (!now) return null;
  const many = lists.length > 1, seen = now.hits.map((h) => h.collectedAt).sort()[0];
  return (
    <section className="part">
      <h2 className={many ? 'hide' : ''}>{many ? '바로 볼 만한 표' : now.name}</h2>
      {many && <div className="trip" role="group" aria-label="목록 고르기">{lists.map((l) => <button key={l.sort} aria-pressed={l === now} onClick={() => setShelf(l.sort)}>{l.name}</button>)}</div>}
      <p>1인 {budget}만원 안에서 골랐어요. {checked(seen)}한 값이에요.</p>
      <ul className="rows">{now.hits.map((h) => <li key={h.id}><StickerRow h={h} today={today} from={q.from} people={q.adult + q.child} open={() => show(h, info.regular)} /></li>)}</ul>
      <button className="more" onClick={() => run({ to: '' }, now.sort, { grouped: false })}>더 보기</button>
    </section>
  );
}

/** 스티커와 가격, 실제 일정을 같은 줄에 두고 같은 조건의 도시별 검색으로 이어 줘요. */
function Board(p: Props & { info: Overview }) {
  const { info, q, budget, today, quick, run, kept, keep, busy } = p;
  const { total, setTotal } = useContext(Tools);
  const [domestic, setDomestic] = useState(false);
  const people = q.adult + q.child, sum = total && people > 1;
  const got = reach(info, budget);
  const local = got.abroad === 0 || (domestic && got.home > 0);
  // 유심까지 더한 값이 싼 도시부터. 유심 자료가 없는 도시는 항공권 값으로 같은 자리에 섞어요.
  const { map } = useContext(SimContext);
  const options = useMemo(() => inBudget(info.cities, budget).filter((c) => isKorea(c.low.to) === local)
    .map((c) => ({ ...c, sim: planFor(map, c.low)?.price })).sort((a, b) => a.low.price + (a.sim ?? 0) - b.low.price - (b.sim ?? 0)), [info, budget, local, map]);
  const shown = options.slice(0, 4), overlap = got.bulk + got.normal - got.total;
  const view = newResults({ ...q, to: '' }, budget * 10000);
  const asks = budgetShortcuts(quickAsks(q, today), info, budget);
  return (
    <section className="board" aria-label="예산 안의 여행지" aria-busy={busy}>
      {asks.length > 0 && <div className="shortcuts" role="group" aria-label="바로 가기">
        {asks.map((a) => <button key={a.name} disabled={busy} onClick={() => quick(a)}>{a.name}{a.n !== undefined && <b>{a.n}곳</b>}</button>)}
      </div>}
      {got.total > 0 && <>
        <div className="board-head">
          <h2>예산에 맞는 여행지</h2>
          <button disabled={busy} aria-pressed={kept(view)} onClick={() => keep(view)}><Icon name="save" size={17} />{kept(view) ? '저장됨' : '조건 저장'}</button>
        </div>
        <div className="city-switch">
          <button aria-pressed={!local} disabled={!got.abroad} onClick={() => setDomestic(false)}>해외 {got.abroad}곳</button>
          <button aria-pressed={local} disabled={!got.home} onClick={() => setDomestic(true)}>국내 {got.home}곳</button>
          {people > 1 ? <select value={sum ? 'total' : 'one'} aria-label="가격 표시 기준" onChange={(e) => setTotal(e.target.value === 'total')}>
            <option value="total">{people}명 합계</option><option value="one">1인 가격</option>
          </select> : <span>1인 가격</span>}
        </div>
        <ul className="routes">{shown.map(({ city, low: h, sim }) => {
          const one = Math.round(h.price + (sim ?? 0)), kind = isBulk(h) ? '땡처리' : '일반';
          const day = pickDay(h) ? md(h.depart) + '부터 출발' : md(h.depart) + (h.ret ? ' ~ ' + md(h.ret) : '');
          const detail = [...keyFacts(h, 1), priceNote(h)].filter(Boolean).join(' · ');
          return <li key={city}><button disabled={busy} onClick={() => run({ to: 'city:' + city })}>
            <Sticker city={city} size={54} now />
            <span className="itinerary"><b>{city}</b><span>{day}{h.direct !== undefined && (h.direct ? ' · 직항' : ' · 경유')}</span></span>
            <span className="time">{detail || h.airline}</span>
            <span className="fare"><b>{won(one * (sum ? people : 1))}{h.priceIsFrom && '~'}</b>
              <span>{sim === undefined ? '항공권만' : '항공권+유심'} · {people > 1 ? (sum ? '1인 ' : people + '명 ') + won(one * (sum ? 1 : people)) : kind}</span>
            </span>
            <Icon name="next" size={18} />
          </button><SimLine h={h} budget={budget} /></li>;
        })}</ul>
        {options.length > shown.length && <button className="board-more" onClick={() => run({ to: local ? 'region:국내' : 'region:해외' })}>{local ? '국내' : '해외'} {options.length}곳 모두 보기<Icon name="next" size={17} /></button>}
        <p className="inventory">땡처리 {got.bulk}곳{!q.bulkOnly && !q.cheaperOnly && <> · 일반 {got.normal}곳{overlap > 0 && ' · 중복 ' + overlap + '곳'}</>}</p>
        <p className="estimate">세금·유류할증료 포함{people > 1 && ' · 인원별 예상 금액'}입니다. 최종 가격과 좌석은 판매처에서 확인하세요.</p>
      </>}
      {asks[0]?.more && <button className="uncap" disabled={busy} onClick={() => quick({ ...asks[0], max: 0 })}>{asks[0].name} 예산 풀고 {asks[0].more}곳 보기<Icon name="next" size={15} /></button>}
      {heroOf(info, budget) === 'normal' && <div className="other-dates"><Offers {...p} /></div>}
      {!got.total && <p className="estimate">조건을 바꾸면 이곳에 날짜와 가격이 함께 나와요.</p>}
    </section>
  );
}

export function Home(p: Props) {
  const { info, failed, retry, search, news, openShare } = p;
  return (
    <main className="home" tabIndex={-1}>
      <div className="home-start">
        <div className="planner">
          <div className="hero">
            {news}
            <Asked {...p} />
            {info ? <Hero {...p} info={info} /> : failed ? (
              <div role="alert"><h1>항공권을<br />불러오지 못했어요</h1><p className="lead">인터넷 연결을 확인하고 다시 시도해 주세요.</p><button className="btn light" onClick={retry}>다시 시도</button></div>
            ) : (
              <div role="status" aria-label="항공권을 찾고 있어요…"><div className="ghost title" /><div className="ghost line" /><div className="wall">{Array.from({ length: 6 }, (_, i) => <div className="ghost round" key={i} />)}</div></div>
            )}
          </div>
          <details className="specific" open={!!p.q.to}>
            <summary>도시와 날짜로 직접 검색<Icon name="down" /></summary>
            <SearchForm {...p} run={search} />
          </details>
        </div>
        {info && <Board {...p} info={info} />}
      </div>

      {info && <Shelves {...p} info={info} />}
      <section className="part share"><button className="more" onClick={openShare}>친구에게 공유하기</button></section>

      {import.meta.env.MODE === 'web' && (
        <section className="part note">
          <h2>{INTRO.title}</h2>
          {INTRO.text.map((t) => <p key={t}>{t}</p>)}
        </section>
      )}
      {import.meta.env.MODE === 'web' && (
        <section className="part note">
          <h2>도시별 땡처리 항공권</h2>
          <div dangerouslySetInnerHTML={{ __html: cityLinks() }} />
        </section>
      )}
      <section className="part note">
        <h2>{TERMS.title}</h2>
        {TERMS.text.map((t) => <p key={t}>{t}</p>)}
        <ul>{TERMS.list?.map((t) => <li key={t}>{t}</li>)}</ul>
        {info?.collectedAt && <p className="seen">가장 오래된 가격은 {seenAt(info.collectedAt)}에 확인했어요. 표를 누르면 그 표를 확인한 시각이 나와요.</p>}
      </section>
    </main>
  );
}
