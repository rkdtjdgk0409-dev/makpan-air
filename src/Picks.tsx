import { useEffect, useMemo, type ReactNode } from 'react';
import type { Hit } from '../shared/types.ts';
import { cityOf, fromLabel, toLabel } from '../shared/places.ts';
import { byCity, isBulk } from '../shared/search.ts';
import { useApi, useMany } from './api.ts';
import { sureFirst } from './budget.ts';
import { applyFilter, conditions } from './filter.ts';
import { condLine, days, man, won } from './format.ts';
import { change, glance, mergeNews, newsLine, newsOf, newsText, pickNews, seeConds, seePicks, type Cond, type Kept, type News } from './kept.ts';
import { CityRow, DealRow, dots, Failed } from './Row.tsx';
import { Icon, Sticker } from './Sticker.tsx';
import type { ResultsView } from './view.ts';

/** 저장한 조건과 표에서 지난번에 본 뒤로 달라진 것. 첫 화면을 그리는 일이 먼저라서 ready일 때부터 세요. */
export function useNews(picks: Kept[], conds: Cond[], today: string, ready: boolean, enabled = true) {
  const lists = useMany('search', enabled && ready ? conds.map((c) => c.view.q) : []), now = useApi('deals', picks.map((p) => p.id), enabled).data;
  return useMemo(() => {
    const none: News = { fresh: [], down: [], up: [], gone: [] };
    const of = conds.map((c, i) => {
      const hits = lists[i] && applyFilter(lists[i]!.hits, { ...c.view.filter, maxPrice: 0 }), cap = c.view.filter.maxPrice;
      // 날짜가 지나서 다음 주말로 바꾼 조건은 지난번과 견줄 표가 없어요.
      return hits && { hits, near: hits.filter((h) => !cap || h.price <= cap), news: c.past ? none : newsOf(hits, c, cap, today) };
    });
    const mine = now && pickNews(picks, now, today), all = of.every(Boolean) && mine;
    return { of, now, total: all ? mergeNews([...of.map((o) => o!.news), mine]) : undefined };
  }, [picks, conds, now, today, lists.map((l) => l?.hits.length).join()]);
}
type Told = ReturnType<typeof useNews>;

/** 저장한 것으로 가는 단추. 그사이 가격이 내린 표가 있으면 바로 알려 줘요. */
export function PicksLink({ news, saved, open }: { news: Told; saved: number; open: () => void }) {
  const down = news.total?.down;
  return <button className="saved" onClick={open}><Icon name="save" size={18} />{down ? `내린 표 ${down}` : `저장 ${saved}`}</button>;
}
/** 첫 화면 맨 위에 길게 놓는 단추. 지난번에 저장 화면을 본 뒤로 달라진 것을 세어 줘요. */
export function PicksPill({ news, picks, conds, open }: { news: Told; picks: number; conds: number; open: () => void }) {
  const [top, more] = newsText(news.total, picks, conds);
  return <button className="pill" onClick={open}><Icon name="save" size={18} /><span>{top}{more && <small>{more}</small>}</span><Icon name="next" size={16} /></button>;
}

/** 저장한 조건 한 줄과, 그 조건에서 내렸거나 새로 나온 표. */
function CondRow({ c, told, open, drop, show }: { c: Cond; told: Told['of'][number]; open: () => void; drop: () => void; show: (h: Hit) => void }) {
  const { q, filter } = c.view, more = conditions({ ...q, directOnly: false, sureOnly: false, cheaperOnly: false, leave: undefined, by: undefined }, filter).map((x) => x.label);
  const line = told && newsLine(mergeNews([told.news]));
  const picks = told ? [...told.news.down.map(({ h, was }) => ({ h, say: change(was, h.price), good: true })), ...told.news.fresh.map((h) => ({ h, say: '새로 나왔어요', good: true })), ...told.news.up.map(({ h, was }) => ({ h, say: change(was, h.price), good: false }))].slice(0, 3) : [];
  return (
    <div className="cond-row">
      <button className="row" onClick={open}>
        <span className="what"><b>{fromLabel(q.from)} → {toLabel(q.to)}</b><span>{dots(condLine(q, true).split(' · '))}</span>{more.length > 0 && <span>{more.join(' · ')}</span>}
          {c.past ? <span className="dawn">정해 둔 날짜가 지나서 다음 주말로 찾았어요</span> : line && <span className={told!.news.fresh.length || told!.news.down.length ? 'good' : 'dawn'}>{line}</span>}</span>
        <span className="how">{!told ? <span>세고 있어요</span> : <><span>{told.near.length ? `표 ${told.near.length.toLocaleString('ko-KR')}개` : '지금은 없어요'}</span>{told.near[0] && <span>{man(Math.min(...told.near.map((h) => h.price)))}부터</span>}</>}</span>
      </button>
      <button className="mark" aria-label={`${fromLabel(q.from)}에서 ${toLabel(q.to)} 조건 지우기`} onClick={drop}><Icon name="x" size={18} /></button>
      {picks.length > 0 && <ul className="moves">{picks.map(({ h, say, good }) => <li key={h.id}><button onClick={() => show(h)}><span><b>{cityOf(h.to)}</b> {days(h)}</span><span>{won(h.price)} <em className={good ? 'good' : ''}>{say}</em></span></button></li>)}</ul>}
    </div>
  );
}

interface Props {
  picks: Kept[]; conds: Cond[]; news: Told; today: string; people: number;
  show: (h: Hit) => void; drop: (h: Hit) => void;
  /** 그 도시의 지금 파는 표. late면 떠나는 날이 지난 표라서 다음 주말로 찾아요. */
  more: (h: Hit, late: boolean) => void;
  openCond: (c: Cond) => void; dropCond: (c: Cond) => void;
  /** 달라진 것이 없을 때 볼 다음 주말 표 */
  weekend: () => void;
}

export function Picks({ picks, conds, news, today, people, show, more, drop, openCond, dropCond, weekend }: Props) {
  const { data, failed, retry } = useApi('deals', picks.map((p) => p.id)), { total } = news, same = total && !newsLine(total);
  // 여기서 본 값을 남겨서, 다음에는 오늘 본 것과 견줘요. 화면에 보이는 소식은 첫 화면으로 돌아갈 때까지 그대로 둬요.
  useEffect(() => {
    if (!total) return;
    seeConds(conds.flatMap((c, i) => (c.past ? [] : [[c.url, glance(news.of[i]!.hits)]]))).then(() => seePicks(news.now!, today));
  }, [!!total]);
  return (
    <main className="results" tabIndex={-1}>
      <header className="top"><h1>저장</h1><p>이 기기에만 남아 있어요. 알림은 가지 않으니 열어서 확인해 주세요.</p></header>
      {failed ? <Failed retry={retry} /> : !picks.length && !conds.length ? (
        <div className="state"><Sticker city="none" size={104} /><h2>저장한 것이 없어요</h2><p>표에 있는 책갈피를 누르거나 검색 결과에서 조건을 저장하면 여기에 모여요.</p></div>
      ) : <>
        {same && <p className="asked news">지난번과 달라진 것이 없어요. <button className="link" onClick={weekend}>다음 주말 표 보기</button></p>}
        {conds.length > 0 && <section className="group"><h2>저장한 조건</h2><p>지난번에 본 뒤로 달라진 표를 알려 드려요</p><ul className="rows">{conds.map((c, i) => <li key={c.url}><CondRow c={c} told={news.of[i]} show={show} open={() => openCond(c)} drop={() => dropCond(c)} /></li>)}</ul></section>}
        {picks.length > 0 && <section className="group"><h2>저장한 표</h2><p>저장할 때와 지금 가격을 견줘 드려요</p>
          <ul className="rows">
            {picks.map((p) => {
              const now = data?.find((h) => h.id === p.id), late = p.departTo < today;
              if (now || (!data && !late)) return <li key={p.id}><DealRow h={now ?? p} was={now && p.price} from="" people={people} mixed open={() => show(now ?? p)} /></li>;
              return (
                <li key={p.id}><div className="row gone">
                  <div className="what"><b><s>{cityOf(p.to)} {days(p)}</s></b><span>{late ? '떠나는 날이 지났어요.' : '마감됐거나 목록에서 내려갔어요.'} 저장할 때는 {won(p.price)}이었어요.</span>
                    <p><button onClick={() => more(p, late)}>{late ? '다음 주말로 찾기' : `${cityOf(p.to)} 지금 파는 표`}</button><button onClick={() => drop(p)}>지우기</button></p></div>
                </div></li>
              );
            })}
          </ul>
        </section>}
      </>}
    </main>
  );
}

/** 조건을 저장해서 새 표를 기다리기 */
export const Wait = ({ on, keep }: { on: boolean; keep: () => void }) => <>
  <button className="btn sub wide" aria-pressed={on} onClick={keep}><Icon name="save" size={18} />{on ? '저장한 조건이에요' : '이 조건으로 새 표 기다리기'}</button>
  {on && <p className="hint" role="status">다음에 열면 새로 나온 표와 값이 내린 표를 첫 화면에서 알려 드려요.</p>}
</>;

/** 마감된 표 대신 볼 것을 찾는 데 필요한 것 */
export interface Lost { list: ResultsView; show: (h: Hit) => void; open: (v: ResultsView) => void; kept: (v: ResultsView) => boolean; keep: (v: ResultsView) => void }
/** 공유받은 링크로 열린 표. 그사이 마감됐으면 같은 조건으로 지금 살 수 있는 표를 보여 줘요. */
export function Shared({ id, view, home, ...lost }: Lost & { id: string; view: (h: Hit) => ReactNode; home: () => void }) {
  const { data, failed, retry } = useApi('deals', [id]), gone = data && !data.length, known = !!lost.list.q.to;
  if (data?.[0]) return view(data[0]);
  return (
    <main className="results" tabIndex={-1}>
      {failed ? <Failed retry={retry} /> : !gone ? <div className="state" role="status"><p>항공권을 찾고 있어요…</p></div> : <>
        <div className="state short"><Sticker city="none" size={88} /><h2>이 표는 마감됐어요</h2><p>좌석이 다 나갔거나 판매처가 목록에서 내렸어요.{known && ' 같은 인원과 예산으로 갈 수 있는 표를 찾아 뒀어요.'}</p>{!known && <button className="btn" onClick={home}>지금 파는 표 보기</button>}</div>
        {known && <Instead {...lost} />}
      </>}
    </main>
  );
}

/** 마감된 표 대신 볼 표. 같은 노선과, 같은 예산으로 갈 수 있는 다른 도시예요. */
export function Instead({ list, except, show, open, kept, keep }: Lost & { except?: string }) {
  const { q, filter } = list, city = toLabel(q.to), cap = filter.maxPrice || Infinity, people = q.adult + q.child;
  const same = useApi('search', q).data?.hits.filter((h) => h.price <= cap && h.id !== except), any = useApi('search', { ...q, to: '' }).data;
  const near = same && [...same.filter(isBulk), ...same.filter((h) => !isBulk(h))].slice(0, 3);
  const away = any?.hits.filter((h) => h.price <= cap && cityOf(h.to) !== city) ?? [], bulk = away.filter(isBulk);
  const others = sureFirst(byCity(bulk.length ? bulk : away)).slice(0, 3);
  return (
    <>
      {near && (near.length > 0 ? (
        <section className="group"><h2>{city} 지금 파는 표</h2><p>{condLine(q)}{filter.maxPrice > 0 && ` · 1인 ${filter.maxPrice / 10000}만원 이하`}</p>
          <ul className="rows">{near.map((h) => <li key={h.id}><DealRow h={h} from={q.from} people={people} open={() => show(h)} /></li>)}</ul>
          <button className="more" onClick={() => open(list)}>{city} 표 {same!.length.toLocaleString('ko-KR')}개 모두 보기</button>
        </section>
      ) : <section className="group"><h2>{city} 표가 지금은 없어요</h2><p>{condLine(q)}</p><button className="more" onClick={() => open(list)}>조건을 바꿔서 찾기</button></section>)}
      {others.length > 0 && (
        <section className="group"><h2>같은 조건으로 갈 수 있는 다른 도시</h2>
          <ul className="rows">{others.map((c) => <li key={c.city}><CityRow c={c} people={people} from open={() => open({ ...list, q: { ...q, to: `city:${c.city}` }, tab: isBulk(c.low) ? undefined : 'normal' })} /></li>)}</ul>
        </section>
      )}
      {near && <div className="pair"><Wait on={kept(list)} keep={() => keep(list)} /></div>}
    </>
  );
}
