import type { ReactNode } from 'react';
import type { Hit } from '../shared/types.ts';
import { cityOf } from '../shared/places.ts';
import { useApi } from './api.ts';
import { whenLines } from './format.ts';
import { DealRow, Failed } from './Row.tsx';
import { Icon, Sticker } from './Sticker.tsx';

/** 첫 화면에서 저장한 표로 가는 단추. 그사이 가격이 내린 표가 있으면 바로 알려 줘요. */
export function PicksLink({ picks, open }: { picks: Hit[]; open: () => void }) {
  const now = useApi('deals', picks.map((p) => p.id)).data;
  const down = picks.filter((p) => now?.some((h) => h.id === p.id && h.price < p.price)).length;
  return <button className="pill" onClick={open}><Icon name="save" size={18} />저장한 표 {picks.length}개{down > 0 && `, ${down}개가 내렸어요`}<Icon name="next" size={16} /></button>;
}

interface Props { picks: Hit[]; today: string; show: (h: Hit) => void; more: (city: string) => void; drop: (h: Hit) => void }

export function Picks({ picks, today, show, more, drop }: Props) {
  const { data, failed, retry } = useApi('deals', picks.map((p) => p.id));
  return (
    <main className="results" tabIndex={-1}>
      <header className="band">
        <div><h1>저장한 표</h1><p>저장할 때와 지금 가격을 견줘 드려요</p></div>
        <Sticker size={116} now />
      </header>
      {failed ? <Failed retry={retry} /> : !picks.length ? (
        <div className="state"><Sticker city="none" size={104} /><h2>저장한 표가 없어요</h2><p>표를 열고 저장하기를 누르면 여기에 모여요.</p></div>
      ) : (
        <ul className="rows">
          {picks.map((p) => {
            const now = data?.find((h) => h.id === p.id), city = cityOf(p.to);
            if (now || !data) return <li key={p.id}><DealRow h={now ?? p} was={now && p.price} today={today} from="" open={() => show(now ?? p)} /></li>;
            return (
              <li key={p.id}><div className="row gone">
                <Sticker city={city} size={56} />
                <div className="what"><b>{city}</b>{whenLines(p).map((l) => <span key={l}>{l}</span>)}<span className="mind">지금은 목록에 없는 표예요</span>
                  <p><button onClick={() => more(city)}>{city} 다른 표</button><button onClick={() => drop(p)}>지우기</button></p></div>
              </div></li>
            );
          })}
        </ul>
      )}
    </main>
  );
}

/** 공유받은 링크로 열린 표. 그사이 없어졌으면 그렇게 알려 줘요. */
export function Shared({ id, view, home }: { id: string; view: (h: Hit) => ReactNode; home: () => void }) {
  const { data, failed, retry } = useApi('deals', [id]);
  if (data?.[0]) return view(data[0]);
  return (
    <main className="results" tabIndex={-1}>
      {failed ? <Failed retry={retry} /> : !data ? <div className="state" role="status"><p>항공권을 찾고 있어요…</p></div> : (
        <div className="state">
          <Sticker city="none" size={104} /><h2>지금은 목록에 없는 표예요</h2><p>판매가 끝났거나 좌석이 다 나갔을 수 있어요.</p>
          <button className="btn" onClick={home}>지금 파는 표 보기</button>
        </div>
      )}
    </main>
  );
}
