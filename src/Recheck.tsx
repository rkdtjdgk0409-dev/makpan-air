import { useState } from 'react';
import type { Hit, Query } from '../shared/types.ts';
import { partyPath, type PartyFares } from '../shared/party.ts';
import { SOURCES } from '../shared/sources.ts';
import { answered, PREVIEW, useRelay } from './api.ts';
import { recheck, recheckText, type Recheck } from './recheck.ts';
import { openOutside, track } from './toss.ts';

/** 표를 지금 인원으로 판매처에 다시 물어요. 물을 수 있는 횟수가 적어서 손님이 눌러야 묻고(ask), 조금 전에 물어 둔 답은 바로 보여 줘요. */
export function useRecheck(hits: Hit[], q: Query) {
  const each = hits.map((h) => (PREVIEW ? undefined : partyPath(h, q))), paths = [...new Set(each.filter((p): p is string => !!p))], key = paths.join();
  const [on, set] = useState(''), asked = !!key && (on === key || paths.every(answered));
  const { got, retry } = useRelay<PartyFares>(asked ? paths : [], 0);
  return {
    list: hits.map((h, i): Recheck => (each[i] ? recheck(h, q, got[each[i]], asked) : { state: 'none' })), retry,
    ask: () => { track('recheck', { people: q.adult + q.child, count: paths.length }); set(key); },
  };
}

/** 표 아래에서, 적힌 합계가 곱한 값인지 다시 확인한 값인지 알려 주고 다시 물어볼 수 있게 해요. */
export function RecheckStrip({ h, q, r, cap, ask, retry, others }: { h: Hit; q: Query; r: Recheck; cap: number; ask: () => void; retry: () => void; others: () => void }) {
  const text = recheckText(h, q, r, cap), people = q.adult + q.child, { low } = r;
  if (!text) return null;
  return (
    <div className={r.state === 'found' || r.state === 'missing' ? 'asked news' : 'asked'}>
      <p role="status">{text}</p>
      {r.state === 'idle' && <button className="btn light" onClick={ask}>{people > 1 ? `${people}명 가격 다시 확인하기` : '지금 가격 다시 확인하기'}</button>}
      {r.state === 'failed' && <button className="link" onClick={retry}>다시 묻기</button>}
      {low && <a className="link" href={low.url} target="_blank" rel="noreferrer" onClick={(e) => { track('open_seller', { seller: h.source, special: false, in_budget: !cap || low.price / people <= cap }); openOutside(e); }}>{SOURCES[h.source].name}에서 {low.airline} 표 보기</a>}
      {(r.state === 'missing' || (r.hit && cap > 0 && r.hit.price > cap)) && <button className="link" onClick={others}>다른 표 찾기</button>}
    </div>
  );
}
