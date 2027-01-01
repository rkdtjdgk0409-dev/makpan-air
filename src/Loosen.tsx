import { useMemo } from 'react';
import type { Query } from '../shared/types.ts';
import { cityIn } from '../shared/places.ts';
import { useApi } from './api.ts';
import type { Filter } from './filter.ts';
import { won } from './format.ts';
import { relax, widest, type Relaxed } from './relax.ts';

/** 맞는 표가 없을 때, 조건 하나만 풀면 나오는 표를 세 가지까지 알려 줘요. 예산 올리기가 이미 화면에 있으면 fixed로 빼요. */
export function Loosen({ q, filter, today, go, fixed }: { q: Query; filter: Filter; today: string; go: (r: Relaxed) => void; fixed?: boolean }) {
  const { data } = useApi('search', widest(q, today));
  const list = useMemo(() => (data ? relax(data.hits, q, filter, today).filter((r) => !fixed || r.filter.maxPrice === filter.maxPrice).slice(0, 3) : undefined), [data, q, filter, today, fixed]);
  if (!list) return <p role="status">조건을 하나씩 바꿔 보고 있어요…</p>;
  if (!list.length) return <p>표가 새로 나오면 여기에 보여요.</p>;
  return (
    <>
      <p>조건을 하나만 바꾸면 이 표를 볼 수 있어요</p>
      <ul className="loosen">{list.map((r) => <li key={r.label}><button onClick={() => go(r)}><b>{r.label}</b><span>{cityIn(q.to) ? `${r.count.toLocaleString('ko-KR')}개` : `${r.cities}곳`}, {r.over ? `1인 ${won(r.over)} 더 들어요` : `1인 ${won(r.low)}부터`}</span></button></li>)}</ul>
    </>
  );
}
