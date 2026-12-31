import { useId, type CSSProperties } from 'react';
import type { CityDeal, Hit, Overview, Query, RegularFare } from '../shared/types.ts';
import { cityOf, fromLabel, toLabel } from '../shared/places.ts';
import { addDays } from '../shared/dates.ts';
import { cityLinks, INTRO, TERMS } from './about.ts';
import { inBudget, showcase } from './budget.ts';
import { NO_FILTER } from './filter.ts';
import { dateLabel, man, outdated, passengerLabel, seenAt, together } from './format.ts';
import { Loosen } from './Loosen.tsx';
import { PicksPill } from './Picks.tsx';
import { StickerRow } from './Row.tsx';
import { shelves } from './shelves.ts';
import { Icon, Sticker } from './Sticker.tsx';
import type { ResultsView, Sort } from './view.ts';

export type Field = 'from' | 'to' | 'dates' | 'people';
interface FormProps { q: Query; patch: (p: Partial<Query>) => void; open: (v: Field) => void }
interface Props extends FormProps {
  info?: Overview; busy: boolean; failed: boolean; retry: () => void;
  /** 땡처리 표가 있는 도시. 가격 낮은순 */
  cities: CityDeal[];
  /** 1인 예산과 막대의 양 끝, 만원 */
  budget: number; range: { min: number; max: number }; setBudget: (n: number) => void;
  openShare: () => void;
  /** 첫 화면 아래 목록 가운데 고른 것. 표를 보고 돌아와도 그대로 있어요. */
  shelf: Sort; setShelf: (s: Sort) => void;
  /** 지난번에 다녀간 시각 */
  last?: string;
  /** 예산 안의 표 보기 */
  run: (p?: Partial<Query>, sort?: Sort, view?: Partial<ResultsView>) => void;
  /** 검색 칸에 고른 조건으로 찾기 */
  search: () => void;
  show: (h: Hit, regular: RegularFare[]) => void;
  today: string; picks: Hit[]; conds: number; openPicks: () => void;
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

function Hero({ q, patch, info, busy, today, cities, budget, range: { min, max }, setBudget, run }: Props & { info: Overview }) {
  const trip = q.trip === 'round' ? '왕복' : '편도', old = outdated(info.collectedAt);
  if (!cities.length) {
    return (
      <div aria-busy={busy}>
        <div className="none"><h1>이 조건으로는<br />나온 표가 없어요</h1><Sticker city="none" size={92} now /></div>
        <Loosen q={{ ...q, to: '' }} filter={NO_FILTER} today={today} go={(r) => patch({ ...r.q, to: q.to })} />
      </div>
    );
  }
  const reach = inBudget(cities, budget).length, shown = showcase(cities, budget, reach > 6 ? 5 : 6), rest = reach - shown.length;
  const low = cities[0].price, up = Math.ceil(low / 10000);
  return (
    <div className="live" aria-busy={busy}>
      <h1>{trip} <span className="tag">{budget}만원</span>이면<br />{reach ? `${reach}곳에 갈 수 있어요` : `갈 수 있는 ${info.bulk ? '땡처리가' : '곳이'} 없어요`}</h1>
      <p className="lead">{reach ? `${info.cheaper ? '일반 항공권보다 싼 땡처리' : `${q.from ? cityOf(q.from) : '전국'} 출발 ${info.bulk ? '땡처리 ' : ''}표`} ${info.hits.length.toLocaleString('ko-KR')}개 중 1인 최저가예요`
        : `1인당 ${man(low - budget * 10000)}을 올리면 ${together(q)} 갈 수 있어요`}</p>
      {old && <p className="lead">{old}</p>}
      <Range name="budget" label={`1인 ${trip} 예산`} value={budget} min={min} max={max} say={`${budget}만원, ${reach}곳`} set={setBudget} />
      <p className="ends" aria-hidden="true"><span>{min}만원</span><span>{max}만원</span></p>
      {!reach ? <button className="btn light" onClick={() => setBudget(up)}>예산을 {up}만원으로 올리기</button> : (
        <ul className="wall" style={{ '--rows': cities.length > 3 ? 2 : 1 } as CSSProperties}>
          {shown.map((c) => (
            <li key={c.city}><button onClick={() => run({ to: `city:${c.city}` })} aria-label={`${c.city} ${man(c.price)}부터, 표 ${c.count}개${c.unsure ? ', 최저가는 출발 미확정' : ''}`}>
              <Sticker city={c.city} size={92} now />
              <span className="tag"><span>{c.city}</span><b>{man(c.price)}<small>~</small></b></span>
            </button></li>
          ))}
          {rest > 0 && <li key="rest"><button className="rest" onClick={() => run({ to: '' })}>{rest}곳<br />더 보기</button></li>}
        </ul>
      )}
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

/** 켜고 끄는 조건. leave면 쓸 수 있는 연차도 골라요. 고르는 칸이 없는 곳에서도, 골라 둔 연차는 숨기지 않고 끌 수 있게 해요. */
export function Flags({ q, patch, leave }: Pick<FormProps, 'q' | 'patch'> & { leave?: boolean }) {
  return (
    <>
      <div className="checks">
        {([['directOnly', '직항만'], ['bulkOnly', '땡처리만'], ['cheaperOnly', '일반 항공권보다 싼 표만'], ['sureOnly', '출발 미확정 제외']] as const).map(([k, label]) => (
          <label key={k}><input type="checkbox" name={k} checked={q[k]} onChange={(e) => patch({ [k]: e.target.checked })} />{label}</label>
        ))}
        {!leave && q.leave !== undefined && <label><input type="checkbox" name="leave" checked onChange={() => patch({ leave: undefined })} />{q.leave ? `연차 ${q.leave}일까지` : '연차 없이'}</label>}
      </div>
      {leave && q.trip === 'round' && (
        <div className="leave" role="group" aria-labelledby="leave">
          <b id="leave">쓸 수 있는 연차</b>
          <div>{([undefined, 0, 1, 2, 3] as const).map((n) => <button key={n ?? 'any'} className="chip" aria-pressed={q.leave === n} onClick={() => patch({ leave: n })}>{n === undefined ? '상관없어요' : n ? `${n}일` : '안 써요'}</button>)}</div>
          {q.leave !== undefined && <p className="hint">밤 9시 뒤에 떠나거나 새벽 6시 전에 돌아오는 날은 빼고 세요. 비행 시각을 알려 주지 않는 표는 셀 수 없어서 나오지 않아요.</p>}
        </div>
      )}
    </>
  );
}

/** 바로 볼 만한 표. 목록이 여럿이면 단추로 바꿔 봐요. */
function Shelves({ q, info, today, budget, last, show, run, shelf, setShelf }: Props & { info: Overview }) {
  const lists = shelves(info.hits, budget * 10000, today, last), now = lists.find((l) => l.sort === shelf) ?? lists[0];
  if (!now) return null;
  const many = lists.length > 1;
  return (
    <section className="part">
      <h2 className={many ? 'hide' : ''}>{many ? '바로 볼 만한 표' : now.name}</h2>
      {many && <div className="trip" role="group" aria-label="목록 고르기">{lists.map((l) => <button key={l.sort} aria-pressed={l === now} onClick={() => setShelf(l.sort)}>{l.name}</button>)}</div>}
      <p>{budget}만원 안에서{now.hits.some((h) => h.usual) ? ', 같은 날짜의 일반 항공권과 견줬어요' : ' 골랐어요'}</p>
      <ul className="rows">{now.hits.map((h) => <li key={h.id}><StickerRow h={h} today={today} from={q.from} open={() => show(h, info.regular)} /></li>)}</ul>
      <button className="more" onClick={() => run({ to: '' }, now.sort, { grouped: false })}>더 보기</button>
    </section>
  );
}

export function Home(p: Props) {
  const { info, failed, retry, search, picks, conds, openPicks, openShare } = p;
  return (
    <main className="home" tabIndex={-1}>
      <div className="hero">
        {picks.length + conds > 0 && <PicksPill picks={picks} conds={conds} open={openPicks} />}
        {info ? <Hero {...p} info={info} /> : failed ? (
          <div role="alert"><h1>항공권을<br />불러오지 못했어요</h1><p className="lead">인터넷 연결을 확인하고 다시 시도해 주세요.</p><button className="btn light" onClick={retry}>다시 시도</button></div>
        ) : (
          <div role="status" aria-label="항공권을 찾고 있어요…"><div className="ghost title" /><div className="ghost line" /><div className="wall">{Array.from({ length: 6 }, (_, i) => <div className="ghost round" key={i} />)}</div></div>
        )}
      </div>
      <SearchForm {...p} run={search} />
      <section className="part share"><button className="more" onClick={openShare}>친구에게 공유하기</button></section>

      {info && <Shelves {...p} info={info} />}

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
