import { useId, type CSSProperties } from 'react';
import type { CityDeal, Hit, Overview, Query, RegularFare } from '../shared/types.ts';
import { cityOf, fromLabel, toLabel } from '../shared/places.ts';
import { addDays } from '../shared/dates.ts';
import { weekendOf } from '../shared/leave.ts';
import { cityLinks, INTRO, TERMS } from './about.ts';
import { inBudget, sureFirst } from './budget.ts';
import { NO_FILTER } from './filter.ts';
import { condLine, dateLabel, man, outdated, passengerLabel, seenAt, together } from './format.ts';
import { Loosen } from './Loosen.tsx';
import { PicksLink } from './Picks.tsx';
import { CityRow, DealRow } from './Row.tsx';
import { newOnes, shelves } from './shelves.ts';
import { Icon, Sticker } from './Sticker.tsx';
import { SPAN, type ResultsView, type Sort } from './view.ts';

export type Field = 'from' | 'to' | 'dates' | 'people';
interface FormProps { q: Query; patch: (p: Partial<Query>) => void; open: (v: Field) => void }
interface Props extends Omit<FormProps, 'open'> {
  open: (v: 'edit' | 'go') => void;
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
  run: (p?: Partial<Query>, sort?: Sort, view?: Partial<ResultsView>) => void;
  show: (h: Hit, regular: RegularFare[]) => void;
  today: string; picks: Hit[]; saved: number; openPicks: () => void;
  /** 지금 조건을 저장했는지, 저장하거나 지우기 */
  kept: boolean; keep: () => void;
  /** 토스 안에서는 위쪽 막대가 없어서 저장한 표 단추를 여기에 그려요. */
  bare: boolean;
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

function Hero({ q, patch, info, busy, today, cities, budget, range: { min, max }, setBudget }: Props & { info: Overview }) {
  const trip = q.trip === 'round' ? '왕복' : '편도', reach = inBudget(cities, budget).length, old = outdated(info.collectedAt);
  if (!cities.length) {
    return (
      <div className="none" aria-busy={busy}>
        <h1>이 조건으로는<br />나온 표가 없어요</h1>
        <Loosen q={q} filter={NO_FILTER} today={today} go={(r) => patch(r.q)} />
      </div>
    );
  }
  const low = cities[0].price, up = Math.ceil(low / 10000);
  return (
    <div className="live" aria-busy={busy}>
      <h1>{trip} <span className="tag">{budget}만원</span>으로<br />{reach ? <>갈 수 있는 여행지 {reach}곳</> : <>갈 수 있는 {info.bulk ? '땡처리가' : '곳이'} 아직 없어요</>}</h1>
      {!reach && <p className="lead">1인당 {man(low - budget * 10000)}을 올리면 {together(q)} 갈 수 있어요</p>}
      {old && <p className="lead">{old}</p>}
      <Range name="budget" label={`1인 ${trip} 예산`} value={budget} min={min} max={max} say={`${budget}만원, ${reach}곳`} set={setBudget} />
      <p className="ends" aria-hidden="true"><span>{min}만원</span><span>1인 {trip} 예산</span><span>{max}만원</span></p>
      {!reach && <button className="btn light" onClick={() => setBudget(up)}>예산을 {up}만원으로 올리기</button>}
    </div>
  );
}

/** 자주 쓰는 조건. 한 번 누르면 켜지고 다시 누르면 꺼져요. */
function Quick({ q, patch, today, open }: Pick<Props, 'q' | 'patch' | 'today' | 'open'>) {
  const w = weekendOf(today), weekend = q.dateMode === 'within' && q.start === w.start && q.end === w.end;
  return (
    <div className="quick" role="group" aria-label="자주 쓰는 조건">
      <button className="chip" aria-pressed={weekend} onClick={() => patch({ dateMode: 'within', ...(weekend ? { start: today, end: addDays(today, SPAN) } : { start: w.start, end: w.end }) })}>{w.name}</button>
      <button className="chip" aria-pressed={q.leave === 1} onClick={() => patch({ leave: q.leave === 1 ? undefined : 1 })}>연차 하루</button>
      <button className="chip" aria-pressed={q.adult === 2 && !q.child} onClick={() => patch(q.adult === 2 && !q.child ? { adult: 1, infant: 0 } : { adult: 2, child: 0, infant: 0 })}>둘이 가기</button>
      <button className="chip" onClick={() => open('edit')}>전체 조건</button>
    </div>
  );
}

/** lean은 바로 아래에 필터가 따로 있는 넓은 화면이에요. 같은 조건을 두 번 보여 주지 않아요. */
export function SearchForm({ q, patch, open, run, action, lean }: FormProps & { run: () => void; action?: string; lean?: boolean }) {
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
      {!lean && <Flags q={q} patch={patch} />}
      <button className="btn wide" onClick={run}>{action ?? '항공권 검색'}</button>
    </section>
  );
}

/** 켜고 끄는 조건과 연차. 검색 조건과 필터가 같이 써요. */
export function Flags({ q, patch }: Pick<FormProps, 'q' | 'patch'>) {
  return (
    <>
      <div className="checks">
        {([['directOnly', '직항만'], ['sureOnly', '출발 미확정 제외'], ['cheaperOnly', '일반 항공권보다 싼 표만']] as const).map(([k, label]) => (
          <label key={k}><input type="checkbox" name={k} checked={q[k]} onChange={(e) => patch({ [k]: e.target.checked })} />{label}</label>
        ))}
      </div>
      {q.trip === 'round' && (
        <div className="leave" role="group" aria-labelledby="leave">
          <b id="leave">쓸 수 있는 연차</b>
          <div>{([undefined, 0, 1, 2, 3] as const).map((n) => <button key={n ?? 'any'} className="chip" aria-pressed={q.leave === n} onClick={() => patch({ leave: n })}>{n === undefined ? '상관없어요' : n ? `${n}일` : '안 써요'}</button>)}</div>
          {q.leave !== undefined && <p className="hint">밤 9시 뒤에 떠나거나 새벽 6시 전에 돌아오는 날은 빼고 세요. 비행 시각을 알려 주지 않는 표는 셀 수 없어서 나오지 않아요.</p>}
        </div>
      )}
    </>
  );
}

/** 예산 안에서 갈 수 있는 도시. 누르면 예산과 인원, 기간을 그대로 두고 그 도시의 표가 열려요. */
function Cities({ q, patch, info, cities, budget, last, today, run, kept, keep }: Props & { info: Overview }) {
  const reach = sureFirst(inBudget(cities, budget)), fresh = last ? newOnes(info.hits, last).filter((h) => h.price <= budget * 10000).length : 0;
  return (
    <section className="part cities">
      {fresh > 0 && <button className="soft" onClick={() => run({ to: '' }, 'new', { grouped: false })}>지난 방문 뒤 새로 나온 표 {fresh.toLocaleString('ko-KR')}개<Icon name="next" size={18} /></button>}
      {reach.length > 0 && <>
        <header><h2>예산 안의 여행지</h2><button className="link" onClick={() => run({ to: '' })}>{reach.length}곳 모두 보기</button></header>
        <p>{info.cheaper ? '일반 항공권보다 싼 땡처리' : info.bulk ? '땡처리 표' : '일반 항공권'}{reach.some((c) => c.unsure) ? ', 출발이 정해진 표부터' : ', 1인 최저가'}</p>
        <ul className="rows">{reach.slice(0, 5).map((c) => <li key={c.city}><CityRow c={c} from open={() => run({ to: `city:${c.city}` })} /></li>)}</ul>
      </>}
      {!reach.length && cities.length > 0 && (
        <div className="empty"><Loosen q={{ ...q, to: '', bulkOnly: info.bulk }} filter={{ ...NO_FILTER, maxPrice: budget * 10000 }} today={today} fixed
          go={(r) => (info.bulk && !r.q.bulkOnly ? run({ to: '' }) : patch({ ...r.q, bulkOnly: q.bulkOnly }))} /></div>
      )}
      <button className="soft" aria-pressed={kept} onClick={keep}><Icon name="save" size={18} />{kept ? '이 조건을 저장했어요' : `${budget}만원 이하 조건 저장하기`}</button>
      <p className="hint">{kept ? '다음에 열면 새로 나온 표를 세어 드려요. 위쪽 저장에서 볼 수 있어요.' : '저장해 두면 다음에 열 때 새로 나온 표만 골라 볼 수 있어요.'}</p>
    </section>
  );
}

/** 바로 볼 만한 표. 목록이 여럿이면 단추로 바꿔 봐요. */
function Shelves({ q, info, today, budget, last, show, run, shelf, setShelf }: Props & { info: Overview }) {
  const lists = shelves(info.hits, budget * 10000, today, last), now = lists.find((l) => l.sort === shelf) ?? lists[0];
  if (!now) return null;
  return (
    <section className="part shelf">
      <h2>예산 안에서 골랐어요</h2>
      <div className="quick" role="group" aria-label="목록 고르기">{lists.map((l) => <button key={l.sort} className="chip" aria-pressed={l === now} onClick={() => setShelf(l.sort)}>{l.name}</button>)}</div>
      <ul className="rows">{now.hits.map((h) => <li key={h.id}><DealRow h={h} from={q.from} mixed open={() => show(h, info.regular)} /></li>)}</ul>
      <button className="more" onClick={() => run({ to: '' }, now.sort, { grouped: false })}>더 보기</button>
    </section>
  );
}

export function Home(p: Props) {
  const { q, info, failed, retry, picks, saved, openPicks, openShare, open, bare } = p;
  return (
    <main className="home" tabIndex={-1}>
      <div className="col">
        <div className="hero">
          <div className="cond"><button onClick={() => open('edit')}>{condLine(q)}<b>변경</b></button>{bare && saved > 0 && <PicksLink picks={picks} saved={saved} open={openPicks} />}</div>
          {info ? <Hero {...p} info={info} /> : failed ? (
            <div role="alert"><h1>항공권을<br />불러오지 못했어요</h1><p className="lead">인터넷 연결을 확인하고 다시 시도해 주세요.</p><button className="btn light" onClick={retry}>다시 시도</button></div>
          ) : (
            <div role="status" aria-label="항공권을 찾고 있어요…"><div className="ghost title" /><div className="ghost line" /></div>
          )}
        </div>
        <Quick {...p} />
        <button className="seek" onClick={() => open('go')}><Icon name="find" />가고 싶은 도시 찾기</button>
      </div>
      <div className="col">
        {info ? <Cities {...p} info={info} /> : !failed && <div className="part" aria-hidden="true"><div className="rows">{Array.from({ length: 5 }, (_, i) => <div className="row" key={i}><div className="ghost pic" /><div className="ghost line" /></div>)}</div></div>}
      </div>
      <div className="col">
        {info && <Shelves {...p} info={info} />}
        <section className="part share"><button className="more" onClick={openShare}>친구에게 공유하기</button></section>
      </div>

      <div className="col notes">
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
          {info?.collectedAt && <p className="seen">가장 오래된 가격은 {seenAt(info.collectedAt)}에 확인했어요. 표마다 확인한 시각이 따로 적혀 있어요.</p>}
        </section>
      </div>
    </main>
  );
}
