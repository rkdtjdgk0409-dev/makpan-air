import { useId, type CSSProperties } from 'react';
import type { Hit, Overview, Query, RegularFare } from '../shared/types.ts';
import { cityOf, fromLabel, toLabel } from '../shared/places.ts';
import { addDays } from '../shared/dates.ts';
import { INTRO, TERMS } from './about.ts';
import { inBudget, priceRange, showcase } from './budget.ts';
import { cityLinks } from './landing.ts';
import { dateLabel, man, outdated, passengerLabel, seenAt } from './format.ts';
import { PicksLink } from './Picks.tsx';
import { COMPARED, DealRow } from './Row.tsx';
import { Icon, Sticker } from './Sticker.tsx';
import type { Sort } from './view.ts';

interface FormProps { q: Query; patch: (p: Partial<Query>) => void; open: (v: 'from' | 'to' | 'dates' | 'people') => void }
interface Props extends FormProps {
  info?: Overview; busy: boolean; failed: boolean; retry: () => void;
  budget: number; setBudget: (n: number) => void;
  openShare: () => void;
  /** 첫 화면 아래 목록 가운데 고른 것. 표를 보고 돌아와도 그대로 있어요. */
  shelf: Sort; setShelf: (s: Sort) => void;
  run: (p?: Partial<Query>, maxPrice?: number, sort?: Sort) => void;
  show: (h: Hit, regular: RegularFare[]) => void;
  today: string; picks: Hit[]; openPicks: () => void;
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

function Hero({ q, info, busy, budget, setBudget, run }: Props & { info: Overview }) {
  const { wall: cities } = info;
  if (!cities.length) {
    return (
      <div className="none">
        <div><h1>이 조건으로는<br />나온 표가 없어요</h1><p className="lead">아래에서 기간을 넓히거나 출발지를 바꿔 보세요.</p></div>
        <Sticker city="none" size={92} now />
      </div>
    );
  }
  const { min, max } = priceRange(cities), reach = inBudget(cities, budget);
  const shown = showcase(cities, budget, reach.length > 6 ? 5 : 6), rest = reach.length - shown.length;
  const trip = q.trip === 'round' ? '왕복' : '편도', old = outdated(info.collectedAt);
  return (
    <div className="live" aria-busy={busy}>
      <h1>{trip} <span className="tag">{budget}만원</span>이면<br />{reach.length}곳에 갈 수 있어요</h1>
      <p className="lead">{info.cheaper ? '일반 항공권보다 싼 땡처리' : `${q.from ? cityOf(q.from) : '전국'} 출발 ${info.bulk ? '땡처리 ' : ''}표`} {info.total.toLocaleString('ko-KR')}개 중 1인 최저가예요</p>
      {old && <p className="lead">{old}</p>}
      <Range name="budget" label={`${trip} 예산`} value={budget} min={min} max={max} say={`${budget}만원, ${reach.length}곳`} set={setBudget} />
      <p className="ends" aria-hidden="true"><span>{min}만원</span><span>{max}만원</span></p>
      <ul className="wall" style={{ '--rows': cities.length > 3 ? 2 : 1 } as CSSProperties}>
        {shown.map((c) => (
          <li key={c.city}><button onClick={() => run({ to: `city:${c.city}` })} aria-label={`${c.city} ${man(c.price)}부터, 표 ${c.count}개`}>
            <Sticker city={c.city} size={92} now />
            <span className="tag"><span>{c.city}</span><b>{man(c.price)}<small>~</small></b></span>
          </button></li>
        ))}
        {rest > 0 && <li key="rest"><button className="rest" onClick={() => run({ to: '', bulkOnly: info.bulk, cheaperOnly: info.cheaper }, budget * 10000)}>{rest}곳<br />더 보기</button></li>}
      </ul>
    </div>
  );
}

export function SearchForm({ q, patch, open, run }: FormProps & { run: () => void }) {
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
      <div className="checks">
        {([['directOnly', '직항만'], ['bulkOnly', '땡처리만'], ['cheaperOnly', '일반 항공권보다 싼 표만'], ['sureOnly', '출발 미확정 제외']] as const).map(([k, label]) => (
          <label key={k}><input type="checkbox" name={k} checked={q[k]} onChange={(e) => patch({ [k]: e.target.checked })} />{label}</label>
        ))}
      </div>
      <button className="btn wide" onClick={run}>항공권 검색</button>
    </section>
  );
}

/** 바로 볼 만한 표. 목록이 둘이면 단추로 바꿔 봐요. */
function Shelf({ q, info, today, show, run, shelf, setShelf }: Props & { info: Overview }) {
  const only = { to: '', bulkOnly: info.bulk, cheaperOnly: info.cheaper };
  const lists = ([['많이 싼 표', 'save', info.best], ['2주 안에 떠나는 표', 'soon', info.soon]] as const).filter(([, , l]) => l.length);
  const [name, sort, hits] = lists.find((l) => l[1] === shelf) ?? lists[0] ?? [];
  if (!hits) return null;
  return (
    <section className="part">
      <h2 className={lists.length > 1 ? 'hide' : ''}>{lists.length > 1 ? '바로 볼 만한 표' : name}</h2>
      {lists.length > 1 && <div className="trip" role="group" aria-label="목록 고르기">{lists.map(([n, s]) => <button key={s} aria-pressed={s === sort} onClick={() => setShelf(s)}>{n}</button>)}</div>}
      {hits.some((h) => h.usual) && <p>{COMPARED}</p>}
      <ul className="rows">{hits.map((h) => <li key={h.id}><DealRow h={h} today={today} from={q.from} open={() => show(h, info.regular)} /></li>)}</ul>
      <button className="more" onClick={() => run(only, 0, sort)}>더 보기</button>
    </section>
  );
}

export function Home(p: Props) {
  const { info, failed, retry, run, picks, openPicks, openShare } = p;
  return (
    <main className="home" tabIndex={-1}>
      <div className="hero">
        {picks.length > 0 && <PicksLink picks={picks} open={openPicks} />}
        {info ? <Hero {...p} info={info} /> : failed ? (
          <div role="alert"><h1>항공권을<br />불러오지 못했어요</h1><p className="lead">인터넷 연결을 확인하고 다시 시도해 주세요.</p><button className="btn light" onClick={retry}>다시 시도</button></div>
        ) : (
          <div role="status" aria-label="항공권을 찾고 있어요…"><div className="ghost title" /><div className="ghost line" /><div className="wall">{Array.from({ length: 6 }, (_, i) => <div className="ghost round" key={i} />)}</div></div>
        )}
      </div>
      <SearchForm {...p} run={() => run()} />
      <section className="part share"><button className="more" onClick={openShare}>친구에게 공유하기</button></section>

      {info && <Shelf {...p} info={info} />}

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
        {info?.collectedAt && <p className="seen">{seenAt(info.collectedAt)}에 확인한 가격이에요.</p>}
      </section>
    </main>
  );
}
