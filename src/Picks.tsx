import { type ReactNode } from 'react';
import type { Hit } from '../shared/types.ts';
import { cityOf, fromLabel, toLabel } from '../shared/places.ts';
import { byCity, isBulk } from '../shared/search.ts';
import { useApi } from './api.ts';
import { sureFirst } from './budget.ts';
import { applyFilter, conditions } from './filter.ts';
import { condLine, man, won } from './format.ts';
import type { Cond } from './kept.ts';
import { CityRow, days, DealRow, Failed } from './Row.tsx';
import { newOnes } from './shelves.ts';
import { Icon, Sticker } from './Sticker.tsx';
import type { ResultsView } from './view.ts';

/** 저장한 뒤로 가격이 내린 표의 수 */
function useDown(picks: Hit[]) {
  const now = useApi('deals', picks.map((p) => p.id)).data;
  return picks.filter((p) => now?.some((h) => h.id === p.id && h.price < p.price)).length;
}
/** 저장한 것으로 가는 단추. 그사이 가격이 내린 표가 있으면 바로 알려 줘요. */
export function PicksLink({ picks, saved, open }: { picks: Hit[]; saved: number; open: () => void }) {
  const down = useDown(picks);
  return <button className="saved" onClick={open}><Icon name="save" size={18} />{down ? `가격이 내린 표 ${down}` : `저장 ${saved}`}</button>;
}
/** 첫 화면 맨 위에 길게 놓는 단추 */
export function PicksPill({ picks, conds, open }: { picks: Hit[]; conds: number; open: () => void }) {
  const down = useDown(picks);
  return <button className="pill" onClick={open}><Icon name="save" size={18} />저장한 {[picks.length && `표 ${picks.length}개`, conds && `조건 ${conds}개`].filter(Boolean).join(', ')}{down > 0 && `, ${down}개가 내렸어요`}<Icon name="next" size={16} /></button>;
}

/** 저장한 조건 한 줄. 지금 나온 표와, 지난번에 본 뒤로 새로 나온 표를 세어요. */
function CondRow({ c, open, drop }: { c: Cond; open: () => void; drop: () => void }) {
  const { q, filter } = c.view, { data } = useApi('search', q), hits = data && applyFilter(data.hits, filter), fresh = hits && newOnes(hits, c.seen).length;
  const more = conditions({ ...q, directOnly: false, sureOnly: false, cheaperOnly: false, leave: undefined }, filter).map((x) => x.label);
  return (
    <div className="cond-row">
      <button className="row" onClick={open}>
        <span className="what"><b>{fromLabel(q.from)} → {toLabel(q.to)}</b><span>{condLine(q, true)}</span>{more.length > 0 && <span>{more.join(' · ')}</span>}</span>
        <span className="how">{!hits ? <span>세고 있어요</span> : <>{fresh! > 0 && <span className="good">새 표 {fresh}개</span>}<span>{hits.length ? `표 ${hits.length.toLocaleString('ko-KR')}개` : '지금은 없어요'}</span>{hits[0] && <span>{man(hits[0].price)}부터</span>}</>}</span>
      </button>
      <button className="mark" aria-label={`${fromLabel(q.from)}에서 ${toLabel(q.to)} 조건 지우기`} onClick={drop}><Icon name="x" size={18} /></button>
    </div>
  );
}

interface Props { picks: Hit[]; conds: Cond[]; show: (h: Hit) => void; more: (h: Hit) => void; drop: (h: Hit) => void; openCond: (c: Cond) => void; dropCond: (c: Cond) => void }

export function Picks({ picks, conds, show, more, drop, openCond, dropCond }: Props) {
  const { data, failed, retry } = useApi('deals', picks.map((p) => p.id));
  return (
    <main className="results" tabIndex={-1}>
      <header className="top"><h1>저장</h1><p>이 기기에만 남아 있어요. 알림은 가지 않으니 열어서 확인해 주세요.</p></header>
      {failed ? <Failed retry={retry} /> : !picks.length && !conds.length ? (
        <div className="state"><Sticker city="none" size={104} /><h2>저장한 것이 없어요</h2><p>표에 있는 책갈피를 누르거나 검색 결과에서 조건을 저장하면 여기에 모여요.</p></div>
      ) : <>
        {conds.length > 0 && <section className="group"><h2>저장한 조건</h2><ul className="rows">{conds.map((c) => <li key={c.url}><CondRow c={c} open={() => openCond(c)} drop={() => dropCond(c)} /></li>)}</ul></section>}
        {picks.length > 0 && <section className="group"><h2>저장한 표</h2><p>저장할 때와 지금 가격을 견줘 드려요</p>
          <ul className="rows">
            {picks.map((p) => {
              const now = data?.find((h) => h.id === p.id);
              if (now || !data) return <li key={p.id}><DealRow h={now ?? p} was={now && p.price} from="" mixed open={() => show(now ?? p)} /></li>;
              return (
                <li key={p.id}><div className="row gone">
                  <div className="what"><b><s>{cityOf(p.to)} {days(p)}</s></b><span>마감됐거나 목록에서 내려갔어요. 저장할 때는 {won(p.price)}이었어요.</span>
                    <p><button onClick={() => more(p)}>{cityOf(p.to)} 지금 파는 표</button><button onClick={() => drop(p)}>지우기</button></p></div>
                </div></li>
              );
            })}
          </ul>
        </section>}
      </>}
    </main>
  );
}

/** 공유받은 링크로 열린 표. 그사이 마감됐으면 같은 조건으로 지금 살 수 있는 표를 보여 줘요. */
export function Shared({ id, list, view, show, open, home }: { id: string; list: ResultsView; view: (h: Hit) => ReactNode; show: (h: Hit) => void; open: (v: ResultsView) => void; home: () => void }) {
  const { data, failed, retry } = useApi('deals', [id]);
  const gone = data && !data.length, known = !!list.q.to;
  if (data?.[0]) return view(data[0]);
  return (
    <main className="results" tabIndex={-1}>
      {failed ? <Failed retry={retry} /> : !gone ? <div className="state" role="status"><p>항공권을 찾고 있어요…</p></div> : <>
        <div className="state short"><Sticker city="none" size={88} /><h2>이 표는 마감됐어요</h2><p>좌석이 다 나갔거나 판매처가 목록에서 내렸어요.</p>{!known && <button className="btn" onClick={home}>지금 파는 표 보기</button>}</div>
        {known && <Instead list={list} show={show} open={open} />}
      </>}
    </main>
  );
}

/** 마감된 표 대신 볼 표. 같은 노선과, 같은 예산으로 갈 수 있는 다른 도시예요. */
export function Instead({ list, except, show, open }: { list: ResultsView; except?: string; show: (h: Hit) => void; open: (v: ResultsView) => void }) {
  const { q, filter } = list, city = toLabel(q.to), cap = filter.maxPrice || Infinity;
  const same = useApi('search', q).data?.hits.filter((h) => h.price <= cap && h.id !== except), any = useApi('search', { ...q, to: '' }).data;
  const near = same && [...same.filter(isBulk), ...same.filter((h) => !isBulk(h))].slice(0, 3);
  const others = any && sureFirst(byCity(any.hits.filter((h) => h.price <= cap && isBulk(h) && cityOf(h.to) !== city))).slice(0, 3);
  return (
    <>
      {near && (near.length > 0 ? (
        <section className="group"><h2>{city} 지금 파는 표</h2><p>{condLine(q)}{filter.maxPrice > 0 && ` · ${filter.maxPrice / 10000}만원 이하`}</p>
          <ul className="rows">{near.map((h) => <li key={h.id}><DealRow h={h} from={q.from} open={() => show(h)} /></li>)}</ul>
          <button className="more" onClick={() => open(list)}>{city} 표 {same!.length.toLocaleString('ko-KR')}개 모두 보기</button>
        </section>
      ) : <section className="group"><h2>{city} 표가 지금은 없어요</h2><p>{condLine(q)}</p><button className="more" onClick={() => open(list)}>조건을 바꿔서 찾기</button></section>)}
      {!!others?.length && (
        <section className="group"><h2>같은 조건으로 갈 수 있는 다른 도시</h2>
          <ul className="rows">{others.map((c) => <li key={c.city}><CityRow c={c} from open={() => open({ ...list, q: { ...q, to: `city:${c.city}` } })} /></li>)}</ul>
        </section>
      )}
    </>
  );
}
