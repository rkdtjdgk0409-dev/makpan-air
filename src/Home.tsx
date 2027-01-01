import { useEffect, useId, useMemo, type CSSProperties, type ReactNode } from 'react';
import type { Hit, Overview, Query, RegularFare } from '../shared/types.ts';
import { fromLabel, toLabel } from '../shared/places.ts';
import { addDays } from '../shared/dates.ts';
import { quickAsks, type QuickAsk } from '../shared/quick.ts';
import { isBulk } from '../shared/search.ts';
import { cityLinks, INTRO, TERMS } from './about.ts';
import { useMany } from './api.ts';
import { inBudget, pool, showcase } from './budget.ts';
import { NO_FILTER } from './filter.ts';
import { BY, byLabel, checked, dateLabel, keyFacts, leaveLabel, man, md, outdated, passengerLabel, seenAt, together, UNSURE, UNTIMED, won } from './format.ts';
import { Loosen } from './Loosen.tsx';
import { eased, heroOf, raise, reach } from './reach.ts';
import { StickerRow } from './Row.tsx';
import { shelves } from './shelves.ts';
import { Icon, Sticker } from './Sticker.tsx';
import { trackOnce } from './toss.ts';
import { newResults, type ResultsView, type Sort } from './view.ts';

export type Field = 'from' | 'to' | 'dates' | 'people';
interface FormProps { q: Query; patch: (p: Partial<Query>) => void; open: (v: Field) => void }
interface Props extends FormProps {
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
  const { q, patch, info, busy, today, budget, range: { min, max }, setBudget, run, quick, kept, keep } = p;
  const trip = q.trip === 'round' ? '왕복' : '편도', old = outdated(info.collectedAt), state = heroOf(info, budget), got = reach(info, budget), view = newResults({ ...q, to: '' }, state === 'none' ? 0 : budget * 10000), saved = kept(view);
  /** 땡처리는 없고 일반 항공권만 있어요. */
  const some = state === 'normal' || state === 'wait', dates = `${md(q.start)} ~ ${md(q.end)}`;
  const asks = quickAsks(q, today).map((a, i) => ({ ...a, n: info.quick[i] })).filter((a) => a.n);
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
  const shown = showcase(info.cities, budget, got.total > 6 ? 5 : 6), rest = got.total - shown.length, low = pool(info)[0].price, up = Math.ceil(low / 10000);
  const regular = (main: boolean) => <button className={main ? 'btn light wide' : 'btn clear wide'} onClick={() => run({ to: '', bulkOnly: false, cheaperOnly: false }, undefined, { tab: 'normal' })}>일반 항공권 {got.normal}곳 보기</button>;
  return (
    <div className="live" aria-busy={busy}>
      <h1>{some && '1인 '}{trip} <span className="tag">{budget}만원</span>{some ? ' 안에' : '이면'}<br />{{ all: `${got.total}곳에 갈 수 있어요`, normal: `일반 항공권은 ${got.normal}곳 있어요`, wait: '땡처리는 아직 없어요', low: '갈 수 있는 곳이 없어요' }[state]}</h1>
      <p className="lead">{{
        all: `${dates}, 1인 최저가예요`, normal: <>{dates}에 떠나는 땡처리는 없어요. <span className="whole">{[got.abroad && `해외 ${got.abroad}곳`, got.home && `국내 ${got.home}곳`].filter(Boolean).join(', ')}이에요.</span></>,
        wait: `${dates}에 떠나는 일반 항공권은 ${got.normal}곳 있어요.`, low: `1인당 ${man(low - budget * 10000)}을 올리면 ${together(q)} 갈 수 있어요`,
      }[state]}</p>
      {old && <p className="lead">{old}</p>}
      <Range name="budget" label={`1인 ${trip} 예산`} value={budget} min={min} max={max} say={`${budget}만원, 땡처리 ${got.bulk}곳, 일반 항공권 ${got.normal}곳`} set={setBudget} />
      <p className="ends" aria-hidden="true"><span>{min}만원</span><span>{max}만원</span></p>
      {got.total > 0 && <>
        <p className="legend"><span className="bulk">땡처리 {got.bulk}곳</span>{!q.bulkOnly && !q.cheaperOnly && <span>일반 항공권 {got.normal}곳</span>}</p>
        <ul className="wall" style={{ '--rows': info.cities.length > 3 ? 2 : 1 } as CSSProperties}>
          {shown.map((c) => {
            const note = keyFacts(c.low, 1).find((t) => t === UNSURE || t === UNTIMED), bulk = isBulk(c.low);
            return (
              <li key={c.city}><button onClick={() => run({ to: `city:${c.city}` }, undefined, { tab: bulk ? undefined : 'normal' })} aria-label={`${c.city} ${bulk ? '땡처리' : '일반 항공권'} ${man(c.price)}부터, 표 ${c.count}개${note ? `, 최저가는 ${note}` : ''}`}>
                <Sticker city={c.city} size={92} now />
                <span className={bulk ? 'tag' : 'tag plain'}><span>{c.city}</span><b>{man(c.price)}<small>~</small></b></span>
                {note && <em>{note}</em>}
              </button></li>
            );
          })}
          {rest > 0 && <li key="rest"><button className="rest" onClick={() => run({ to: '' })}>{rest}곳<br />더 보기</button></li>}
        </ul>
      </>}
      {state === 'low' ? <button className="btn light" onClick={() => setBudget(up)}>예산을 {up}만원으로 올리기</button> : state === 'normal' ? <>{regular(true)}{save(false)}</> : state === 'wait' && <>{save(true)}{regular(false)}</>}
      {some && <Offers {...p} />}
      {asks.length > 0 && <ul className="quick" aria-label="바로 가기">{asks.map((a) => <li key={a.name}><button onClick={() => quick(a)}>{a.name} <b>{a.n}곳</b></button></li>)}</ul>}
      <p className="small">{got.untimed > 0 && `시간 미확인으로 제외한 표 ${got.untimed.toLocaleString('ko-KR')}개. `}가격과 남은 좌석은 예약 전에 확인해 주세요.</p>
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
        <button onClick={() => open('people')}><span>인원</span><b>{passengerLabel(q)}</b></button>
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

export function Home(p: Props) {
  const { info, failed, retry, search, news, openShare } = p;
  return (
    <main className="home" tabIndex={-1}>
      <div className="hero">
        {news}
        <Asked {...p} />
        {info ? <Hero {...p} info={info} /> : failed ? (
          <div role="alert"><h1>항공권을<br />불러오지 못했어요</h1><p className="lead">인터넷 연결을 확인하고 다시 시도해 주세요.</p><button className="btn light" onClick={retry}>다시 시도</button></div>
        ) : (
          <div role="status" aria-label="항공권을 찾고 있어요…"><div className="ghost title" /><div className="ghost line" /><div className="wall">{Array.from({ length: 6 }, (_, i) => <div className="ghost round" key={i} />)}</div></div>
        )}
      </div>
      <SearchForm {...p} run={search} />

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
