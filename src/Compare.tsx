import { useContext, useState, type CSSProperties } from 'react';
import type { Hit, Query } from '../shared/types.ts';
import { cityOf } from '../shared/places.ts';
import { SOURCES } from '../shared/sources.ts';
import { compareRows } from './compare.ts';
import { useApi } from './api.ts';
import { sorted } from './filter.ts';
import { condLine, passengerLabel, won } from './format.ts';
import { days, Failed, FEES, Tools } from './Row.tsx';
import { Icon, Sticker } from './Sticker.tsx';
import { send } from './toss.ts';
import { compareUrl } from './view.ts';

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

/** 표 두세 개를 같은 순서로 견줘요. */
export function Compare({ ids, q, given, today, show, home }: { ids: string[]; q: Query; given: Hit[]; today: string; show: (h: Hit) => void; home: () => void }) {
  const { data, failed, retry } = useApi('deals', ids);
  const [sort, setSort] = useState<'price' | 'leave'>('price');
  const [said, setSaid] = useState<string>();
  const live = data ?? given, hits = sorted(ids.flatMap((id) => live.find((h) => h.id === id) ?? []), sort), gone = data ? ids.length - hits.length : 0;
  const rows = compareRows(hits, q, today, () => '판매처 확인'), cities = [...new Set(hits.map((h) => cityOf(h.to)))];
  const share = async () => {
    const url = compareUrl(ids, q);
    setSaid(await send(`${cities.join(', ')} 항공권 ${hits.length}개 비교\n${hits.map((h) => `${days(h)} ${won(h.price)}`).join('\n')}`, url, new URL(url, import.meta.env.MODE === 'web' ? location.href : __SITE__).href) || undefined);
  };
  return (
    <main className="results versus-page" tabIndex={-1}>
      <header className="top">
        <h1>표 {hits.length || ids.length}개 비교</h1>
        <button className="link" onClick={share}>{said ?? '링크 보내기'}</button>
        <p>{passengerLabel(q)} · {FEES}</p>
        {gone > 0 && <p className="moved" role="status">그사이 마감된 표 {gone}개는 뺐어요</p>}
      </header>
      {failed ? <Failed retry={retry} /> : !hits.length ? data ? (
        <div className="state"><Sticker city="none" size={104} /><h2>모두 마감된 표예요</h2><p>{condLine(q)} 조건으로 지금 파는 표를 찾아 보세요.</p><button className="btn" onClick={home}>지금 파는 표 보기</button></div>
      ) : <div className="state" role="status"><p>항공권을 찾고 있어요…</p></div> : <>
        <div className="kinds" role="group" aria-label="순서">
          <button aria-pressed={sort === 'price'} onClick={() => setSort('price')}>총액 낮은순</button>
          <button aria-pressed={sort === 'leave'} onClick={() => setSort('leave')}>연차 적은순</button>
        </div>
        <table className="versus-table" style={{ '--n': hits.length } as CSSProperties}>
          <thead><tr>{hits.map((h) => <th key={h.id} scope="col"><b>{cityOf(h.to)}</b><span>{cityOf(h.from)} 출발</span><span>{h.airline}</span><span>{SOURCES[h.source].name}</span></th>)}</tr></thead>
          {rows.map((r) => (
            <tbody key={r.name}>
              <tr><th colSpan={hits.length} scope="rowgroup">{r.name}</th></tr>
              <tr>{r.cells.map((c, i) => <td key={hits[i].id} className={r.best?.[i] ? 'best' : ''}>{c}{r.best?.[i] && <Icon name="check" size={16} />}</td>)}</tr>
            </tbody>
          ))}
          <tfoot><tr>{hits.map((h) => <td key={h.id}><button className="btn sub" onClick={() => show(h)} aria-label={`${cityOf(h.to)} ${days(h)} 표 보기`}>표 보기</button></td>)}</tr></tfoot>
        </table>
        <p className="fine">‘판매처 확인’은 목록에 나와 있지 않아 표를 파는 곳에서 봐야 하는 항목이에요. 부치는 짐과 비행 시각이 다르면 일반 항공권과의 가격 차이는 참고만 하세요.</p>
      </>}
    </main>
  );
}
