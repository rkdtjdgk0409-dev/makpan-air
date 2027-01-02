import { Fragment, useContext, useEffect, useMemo, useState, type CSSProperties } from 'react';
import type { Hit, Query } from '../shared/types.ts';
import { cityOf } from '../shared/places.ts';
import { SOURCES } from '../shared/sources.ts';
import { useApi } from './api.ts';
import { askText, caps, compareRows, costOf, extraNight, fits, replyText, similar } from './compare.ts';
import { bagIn, sorted } from './filter.ts';
import { BY, byLabel, cantSeat, condLine, days, leaveLabel, md, man, passengerLabel, pickDay } from './format.ts';
import { Wait } from './Picks.tsx';
import { useRecheck } from './Recheck.tsx';
import { Failed, FEES, Tools } from './Row.tsx';
import { Icon, Sticker } from './Sticker.tsx';
import { useStays } from './Stays.tsx';
import { send, track, trackOnce } from './toss.ts';
import { compareUrl, MAX_COMPARE, newResults, stricter, type CompareView, type ResultsView } from './view.ts';

/** 아래에 떠 있는 비교 바구니. 하나라도 담으면 나와요. */
export function Tray({ open }: { open: () => void }) {
  const { chosen, choose } = useContext(Tools);
  if (!chosen.length) return null;
  return (
    <div className="tray" role="region" aria-label="비교할 표">
      <button className="link" onClick={() => chosen.forEach(choose)}>비우기</button>
      <span role="status">{chosen.length < 2 ? '하나 더 담으면 비교할 수 있어요' : `표 ${chosen.length}개를 담았어요`}</span>
      <button className="btn" disabled={chosen.length < 2} onClick={open}>비교하기</button>
    </div>
  );
}

interface Props {
  view: CompareView; today: string;
  /** 화면을 열기 전에 담아 둔 표. 다시 받는 동안 먼저 보여 줘요. */
  given: Hit[];
  change: (p: Partial<CompareView>) => void;
  /** 인원을 고르는 시트 열기 */
  askPeople: () => void;
  show: (h: Hit) => void; open: (v: ResultsView) => void;
  kept: (v: ResultsView) => boolean; keep: (v: ResultsView) => void;
}

/** 견주던 표가 마감됐을 때. 같은 예산과 연차로 갈 수 있는 다른 일정으로 자리를 채우거나, 새 표를 기다려요. */
function Gone({ gone, have, view, change, open, kept, keep }: Omit<Props, 'given' | 'today' | 'askPeople' | 'show'> & { gone: number; have: Hit[] }) {
  // 한 도시의 표끼리 견주고 있었으면 그 도시에서, 아니면 어디든지 찾아요.
  const { ids, q, max } = view, same = new Set(have.map((h) => cityOf(h.to))).size === 1, list = newResults({ ...q, to: same ? q.to : '' }, max);
  const { data } = useApi('search', list.q), ids0 = have.map((h) => h.id);
  const near = useMemo(() => (data ? similar(data.hits.filter((h) => !max || h.price <= max), have, MAX_COMPARE - have.length) : []), [data, max, String(ids0)]);
  return (
    <section className="lost" role="status">
      {!have.length && <Sticker city="none" size={88} />}
      <h2>{have.length ? `여행 후보 ${ids.length}개 중 ${gone}개가 마감됐어요` : '모두 마감된 일정이에요'}</h2>
      <p>{near.length ? `${have.length ? '남은 일정과 같은' : '같은'} ${max ? '예산과 ' : ''}조건으로 갈 수 있는 다른 일정을 같이 볼 수 있어요.` : data ? `${condLine(q)} 조건으로 지금 파는 다른 표는 없어요.` : '비슷한 일정을 찾고 있어요.'}</p>
      {near.length > 0 && <button className="btn wide" onClick={() => { track('similar', { count: near.length }); change({ ids: [...ids0, ...near.map((h) => h.id)], pick: undefined }); }}>비슷한 일정과 비교하기</button>}
      <Wait on={kept(list)} keep={() => keep(list)} />
      {!have.length && <button className="link" onClick={() => open(list)}>지금 파는 표 모두 보기</button>}
    </section>
  );
}

/** 표 두세 개를 같은 순서로 견줘요. 항공권에 숙소까지 더한 값이 맨 위예요. 동행이 받은 링크로 열면(ask) 내 조건을 넣고 하나를 골라 답장해요. */
export function Compare({ view, given, today, change, askPeople, show, open, kept, keep }: Props) {
  const { ids, q, cap, bag, ask, pick } = view, people = q.adult + q.child, many = people > 1 ? `${people}명 ` : '';
  const { data, failed, retry } = useApi('deals', ids), live = data ?? given;
  const listed = sorted(ids.flatMap((id) => live.find((h) => h.id === id) ?? []), 'price'), gone = data ? ids.length - listed.length : 0;
  const { list: checks, ask: recheck, retry: reask } = useRecheck(listed, q), { list: stays, retry: restay } = useStays(listed, q, today);
  const hits = listed.map((h, i) => checks[i].hit ?? h), costs = checks.map((c, i) => costOf(c, stays[i], people));
  // 동행의 답장에는 두 사람 모두 갈 수 있는 조건이 담겨 와요.
  const [mine, setMine] = useState<Pick<Query, 'leave' | 'by'>>({}), need = stricter(q, mine), why = hits.map((h) => cantSeat(h, people) || (ask || pick ? fits(h, need) : '')), picked = hits.find((h) => h.id === pick);
  const [said, setSaid] = useState<string>();
  useEffect(() => { if (data) trackOnce(`compare ${ids}`, 'show_compare', { mode: ask ? 'ask' : pick ? 'reply' : 'own', count: listed.length, gone }, 'impression'); }, [!!data]);

  const pass = async (text: string, next: Partial<CompareView>) => {
    const url = compareUrl({ ...view, ...next });
    setSaid(await send(text, url, new URL(url, import.meta.env.MODE === 'web' ? location.href : __SITE__).href) || undefined);
  };
  const invite = () => { track('ask_friend', { count: hits.length, people }); pass(askText(hits, costs, people, bag), { ids: hits.map((h) => h.id), ask: true, pick: undefined }); };
  const reply = (h: Hit) => { track('reply', { count: hits.length, leave: mine.leave, by: mine.by }); pass(replyText(h, mine), { ids: hits.map((x) => x.id), q: { ...q, ...need }, ask: undefined, pick: h.id }); };

  const rows = compareRows(hits, q, today, { costs, cap, bag, ask: () => '판매처 확인' }), asking = checks.some((c) => c.state === 'asking');
  const more = extraNight(hits, costs, people, bag);
  const needsCheck = checks.some((c) => ['idle', 'expired', 'failed'].includes(c.state));
  const needsBag = bag && hits.some((h, i) => !(costs[i].bag ?? bagIn(h)));
  // 동행은 값과 연차, 오가는 시각까지 보고 고르고, 나는 값 바로 아래에서 다시 확인하거나 보내요.
  const at = ask ? rows.findIndex((r) => r.name === '오는 편') + 1 : rows.findIndex((r) => r.name === '쓰는 연차');
  const col = (i: number) => (why[i] ? ' off' : hits[i].id === pick ? ' chosen' : '');
  const acts = ask ? (
    <tr className="picks">{hits.map((h, i) => <td key={h.id} className={col(i)}><button className="btn" disabled={!!why[i] || costs[i].missing} onClick={() => reply(h)} aria-label={`${cityOf(h.to)} ${days(h)} 일정이 좋다고 답장하기`}>이 일정이 좋아요</button></td>)}</tr>
  ) : (
    <tr><td colSpan={hits.length} className="tools">
      <p>{costs.some((c) => c.stay !== undefined) && '숙소는 그 일정에 묵을 수 있는 곳 가운데 가장 싼 값이에요. '}식비, 공항 이동비, 추가 짐값은 빠져 있어요. 항공권과 숙소는 따로 예약해요.</p>
      <div>
        {(needsCheck || asking) && <button className="btn sub" disabled={asking} onClick={checks.some((c) => c.state === 'failed') ? reask : recheck}>{asking ? '판매처에 묻고 있어요' : `${many}가격 다시 확인하기`}</button>}
        <button className="btn" disabled={hits.every((h) => !!cantSeat(h, people))} onClick={invite}>{people > 1 ? '동행과 비교하기' : '친구에게 물어보기'}</button>
      </div>
      <p>받은 사람은 가입 없이 자기 연차와 돌아올 시각을 넣어 보고 답장할 수 있어요.</p>
    </td></tr>
  );
  return (
    <main className="results versus-page" tabIndex={-1}>
      <header className="top">
        <h1>{ask ? '어느 일정이 좋으세요?' : `표 ${hits.length || ids.length}개 비교`}</h1>
        <p>{ask ? `${passengerLabel(q)}${q.leave !== undefined ? ` · ${leaveLabel(q.leave)}` : ''}${q.by ? ` · ${byLabel(q.by)}` : ''} · ${FEES}` : FEES}</p>
      </header>
      {failed ? <Failed retry={retry} /> : !data && !hits.length ? <div className="state" role="status"><p>항공권을 찾고 있어요…</p></div> : <>
        {ask && hits.length > 0 && <p className="saying">내 조건을 고르고, 좋은 일정을 누르면 답장을 보낼 수 있어요.</p>}
        {pick && <p className="asked news" role="status">{picked ? `동행은 ${cityOf(picked.to)} ${days(picked)} 일정을 골랐어요.` : data && '동행이 고른 일정은 그사이 마감됐어요.'}{picked && (q.leave !== undefined || q.by) && <><br />모두에게 맞는 조건: {[q.leave !== undefined && leaveLabel(q.leave), q.by && byLabel(q.by)].filter(Boolean).join(', ')}</>}</p>}
        {gone > 0 && <Gone gone={gone} have={hits} view={view} change={change} open={open} kept={kept} keep={keep} />}
        {hits.length > 0 && <>
          <div className="chips" role="group" aria-label={ask ? '내 조건' : '비교 조건'}>
            {ask ? <>
              <select className="chip" name="mine" aria-label="내가 쓸 수 있는 연차" value={mine.leave ?? ''} onChange={(e) => setMine({ ...mine, leave: e.target.value ? +e.target.value : undefined })}>
                <option value="">내 연차 상관없이</option>{[0, 1, 2, 3].map((n) => <option key={n} value={n}>{leaveLabel(n)}</option>)}
              </select>
              <select className="chip" name="home" aria-label="내가 돌아와야 하는 시각" value={mine.by ?? ''} onChange={(e) => setMine({ ...mine, by: e.target.value || undefined })}>
                <option value="">도착 시각 상관없이</option>{BY.map(([t]) => <option key={t} value={t}>{byLabel(t)}</option>)}
              </select>
            </> : <>
              <button className="chip" onClick={askPeople}><span className="hide">인원 바꾸기, 지금 </span>{passengerLabel(q)}<Icon name="down" size={16} /></button>
              <select className="chip" name="total" aria-label="항공과 숙소를 합친 총예산" value={cap ?? ''} onChange={(e) => change({ cap: +e.target.value || undefined })}>
                <option value="">총예산 정하기</option>{caps(people, cap).map((n) => <option key={n} value={n}>총예산 {man(n)}</option>)}
              </select>
              <button className="chip" aria-pressed={!!bag} onClick={() => change({ bag: bag ? undefined : true })}>부치는 짐 필요</button>
            </>}
          </div>
          {needsBag && <p className="alert-cost" role="status">부치는 짐이 포함되지 않거나 요금을 모르는 표는 수하물 비용을 확인해야 예산과 비교할 수 있어요.</p>}
          {more && <p className="night-delta" role="status">{more}</p>}
          <table className="versus-table" style={{ '--n': hits.length } as CSSProperties}>
            <thead><tr>{hits.map((h, i) => <th key={h.id} scope="col" className={col(i)}><b>{cityOf(h.to)}</b>
              <strong>{md(h.depart)}{pickDay(h) ? '부터' : h.ret && ` ~ ${md(h.ret)}`}</strong>
              <span>{costs[i].nights ? `${costs[i].nights}박 · ` : ''}{cityOf(h.from)} 출발</span>{why[i] ? <em>{why[i]}</em> : h.id === pick && <em>동행이 골랐어요</em>}</th>)}</tr></thead>
            {rows.map((r, k) => (
              <Fragment key={r.name}>
                {k === at && <tbody>{acts}</tbody>}
                <tbody className={k ? undefined : 'main'}>
                  <tr><th colSpan={hits.length} scope="rowgroup">{r.name}</th></tr>
                  <tr>{r.cells.map((c, i) => <td key={hits[i].id} className={(r.best?.[i] ? 'best' : !k && !/^\d/.test(c) ? 'word' : '') + col(i)}>{c}{r.best?.[i] && <><Icon name="check" size={16} /><span className="hide"> 가장 나아요</span></>}</td>)}</tr>
                </tbody>
              </Fragment>
            ))}
            <tfoot><tr>{hits.map((h) => <td key={h.id}>
              <p>{h.airline}<br />{SOURCES[h.source].name}</p>
              {cantSeat(h, people)
                ? <button className="btn sub" onClick={() => open(newResults({ ...q, trip: h.trip, from: h.from, to: `city:${cityOf(h.to)}` }, view.max))}>{people}명이 탈 표 찾기</button>
                : <button className="btn sub" onClick={() => show(h)} aria-label={`${cityOf(h.to)} ${days(h)} 표 보기`}>표 보기</button>}
            </td>)}</tr></tfoot>
          </table>
          {said && <p className="saying" role="status">{said}</p>}
          <p className="fine">‘판매처 확인’은 목록에 나와 있지 않아 표를 파는 곳에서 봐야 하는 항목이에요.{stays.some((s) => s.state === 'failed') && <> 숙소 요금을 받지 못한 일정이 있어요. <button className="link" onClick={restay}>다시 묻기</button></>}</p>
        </>}
      </>}
    </main>
  );
}
