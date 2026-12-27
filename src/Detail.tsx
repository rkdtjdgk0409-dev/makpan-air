import { useState } from 'react';
import type { Hit, Leg, Query, RegularFare } from '../shared/types.ts';
import { cityOf, place } from '../shared/places.ts';
import { diffDays, short } from '../shared/dates.ts';
import { compareLinks, compareReturn, homeward, tradeoffs } from '../shared/search.ts';
import { SOURCES } from '../shared/sources.ts';
import { passengerLabel, seenAt, shareText, won } from './format.ts';
import { Links } from './Links.tsx';
import { Icon, Sticker } from './Sticker.tsx';
import { openOutside, send } from './toss.ts';
import { useCheck } from './api.ts';

const DAY: Record<number, string> = { [-1]: '전날 ', 1: '다음 날 ', 2: '이틀 뒤 ' };
/** 시각과 편명은 줄이 바뀌어도 가운데가 끊기지 않게 붙여 둬요. 갈아타는 표는 편명이 길어서 끊어도 돼요. */
const times = (l?: Leg) => (l?.dep ? ' ' + [l.dep, l.arr && `${DAY[l.arrDayOffset ?? 0] ?? ''}${l.arr} 도착`, l.flight].flatMap((t) => (t ? (t.includes('·') ? t : t.replaceAll(' ', '\u00a0')) : [])).join(', ') : '');

export interface DetailView { name: 'detail'; hit: Hit; q: Query; regular: RegularFare[] }
/** 표 하나를 여는 주소. 새로고침하거나 친구가 받은 링크로 열어도 같은 표가 나와요. */
export const dealUrl = (id: string) => `?${new URLSearchParams({ deal: id })}`;

function Acts({ hit, saved, save }: { hit: Hit; saved: boolean; save: () => void }) {
  const [said, setSaid] = useState<string | void>();
  const share = async () => {
    // 웹사이트에서는 이 표를 여는 우리 주소를 보내요. 미리보기는 남이 못 여니까 파는 곳의 주소를 보내요.
    const said = await send(shareText(hit), dealUrl(hit.id), import.meta.env.MODE === 'web' ? new URL(dealUrl(hit.id), location.href).href : hit.url);
    setSaid(said);
    if (said) setTimeout(setSaid, 2000);
  };
  return (
    <div className="acts" aria-live="polite">
      <button className={saved ? 'on' : ''} onClick={save}><Icon name="save" />{saved ? '저장했어요' : '저장하기'}</button>
      <button onClick={share}><Icon name="send" />{said ?? '보내기'}</button>
    </div>
  );
}

export function Detail({ view: { hit: listed, q, regular }, today, saved, save }: { view: Omit<DetailView, 'name'>; today: string; saved: boolean; save: () => void }) {
  const src = SOURCES[listed.source], city = cityOf(listed.to);
  const now = useCheck(listed.id, src.bulk);
  // 다시 확인한 값이 있으면 화면의 값과 좌석을 그 값으로 바꿔요.
  const hit = typeof now === 'object' && now.state === 'ok' ? { ...listed, price: now.price, seats: now.seats, collectedAt: now.collectedAt } : listed;
  const state = now === 'asking' ? now : now?.state;
  const people = q.adult + q.child;
  const ret = compareReturn(hit, q);
  const open = hit.departFrom !== hit.departTo;
  const { usual } = hit, gap = usual ? usual.price - hit.price : 0, seller = SOURCES[usual?.source ?? 'myrealtrip'].name;
  const seen = regular.filter((r) => r.from === hit.from && r.to === hit.to)
    .sort((a, b) => Math.abs(diffDays(a.depart, hit.depart)) - Math.abs(diffDays(b.depart, hit.depart))).slice(0, 2);
  const refs = [...(usual ? [{ ...usual, seller }] : []), ...seen];
  const top = Math.max(hit.price, ...refs.map((r) => r.price));
  const links = compareLinks({ ...hit, ret }, q);
  const mind = [...tradeoffs(hit, today).filter((t) => t !== '귀국일 확인 필요' && t !== '출발 미확정'), ...(hit.notes ?? []),
    ...(!hit.out ? [`비행 시간은 ${src.name}에서 확인해야 해요`] : [])];
  const back = hit.trip === 'oneway' ? '편도라서 없어요'
    : !open && hit.ret ? `${short(hit.ret)}${times(hit.back)}`
    : hit.stayDays ? `떠나는 날 포함 ${hit.stayDays}일째${hit.ret ? `, ${short(hit.depart)}에 떠나면 ${short(hit.ret)}` : ''}`
    : `${src.name}에서 골라요`;
  return (
    <main className="detail" tabIndex={-1}>
      <header className="band">
        <div>
          <h1>{city}</h1>
          <p>{cityOf(hit.from)} 출발 {hit.trip === 'round' ? '왕복' : '편도'}<br />{hit.airline}</p>
          <span className="tag"><span>1인 {hit.priceIsFrom ? '최저가' : '가격'}</span><b>{won(hit.price)}{hit.priceIsFrom && <small>~</small>}</b></span>
        </div>
        <Sticker city={city} size={148} now />
        <Acts hit={hit} saved={saved} save={save} />
      </header>

      {state && state !== 'unknown' && (
        <p className={state === 'gone' || hit.price !== listed.price ? 'asked news' : 'asked'} role="status">
          {state === 'asking' ? `${src.name}에 지금 값을 다시 묻고 있어요`
            : state === 'gone' ? `방금 확인하니 ${src.name}에 이 표가 안 보여요. 마감됐을 수 있어요`
            : hit.price === listed.price ? `방금 ${src.name}에서 다시 확인한 값이에요`
            : `방금 확인하니 ${won(listed.price)}에서 ${won(hit.price)}으로 바뀌었어요`}
        </p>
      )}

      <section>
        <h2>일정</h2>
        <dl className="facts">
          <div><dt>출발</dt><dd>{open ? `${short(hit.departFrom < today ? today : hit.departFrom)} ~ ${short(hit.departTo)} 중에 골라요` : short(hit.depart)}{times(hit.out)}</dd></div>
          <div><dt>{homeward(hit.to)}</dt><dd>{back}</dd></div>
          <div><dt>도착 공항</dt><dd>{place(hit.to)?.name ?? hit.to}{hit.direct !== undefined && `, ${hit.direct ? '직항' : '경유'}`}</dd></div>
          {hit.confirmed !== undefined && <div><dt>출발 확정</dt><dd>{hit.confirmed ? '확정됐어요' : '아직 안 됐어요'}</dd></div>}
          {hit.seats !== undefined && <div><dt>남은 좌석</dt><dd>{hit.seats}석</dd></div>}
          <div><dt>파는 곳</dt><dd>{src.name}</dd></div>
          <div><dt>표 종류</dt><dd>{src.bulk ? '여행사 땡처리' : '일반 항공권'}</dd></div>
        </dl>
        {open && <p className="hint">가격은 이 기간의 최저가예요. 고른 날짜에 따라 더 비쌀 수 있어요.</p>}
      </section>

      <section>
        <h2>{src.bulk ? '일반 항공권과' : '다른 곳과'} 비교</h2>
        {usual && <p className="ask">{open ? '이 기간' : hit.ret ? '같은 날짜' : '같은 날 떠나는'} 일반 항공권 최저가{gap > 0 ? `보다 ${won(gap)} 싸요` : gap < 0 ? `가 ${won(-gap)} 더 싸요` : '와 같아요'}</p>}
        {refs.length > 0 && <>
          <ul className="bars">
            <li><span>이 {src.bulk && '땡처리 '}항공권</span><b>{won(hit.price)}{hit.priceIsFrom && '~'}</b><i className="deal" style={{ width: `${(hit.price / top) * 100}%` }} /></li>
            {refs.map((r) => (
              <li key={r.seller + r.depart}><span>{r.seller} {short(r.depart)} ~ {short(r.ret)}</span><b>{won(r.price)}</b><i style={{ width: `${(r.price / top) * 100}%` }} /></li>
            ))}
          </ul>
          {usual && <p className="hint">{seller} 가격은 {usual.airline !== seller && `${usual.airline} 표의 `}저장된 값이라 예약할 때 달라질 수 있어요.{usual.card && ` ${usual.card}로 결제할 때만 되는 값이에요.`}</p>}
          {seen.length > 0 && <p className="hint">{seen[0].seller} 가격은 {short(new Date(Date.parse(seen[0].collectedAt) + 9 * 3600000).toISOString().slice(0, 10))}에 홈페이지에서 확인했어요. 항공사와 날짜가 달라 참고용이에요.</p>}
        </>}
        <p className="ask">{short(hit.depart)}{ret && ` ~ ${short(ret)}`} 일반 항공권 가격 보기</p>
        <Links list={links.filter((l) => l.sameTrip)} />
        <p className="ask">항공사 홈페이지에서 직접 찾기</p>
        <Links list={links.filter((l) => !l.sameTrip)} />
      </section>

      <section>
        <h2>예약 전에 확인할 점</h2>
        <ul className="mindful">{mind.map((m) => <li key={m}>{m}</li>)}</ul>
        <p className="hint">{seenAt(hit.collectedAt)}에 확인한 가격이에요. 소아와 유아 요금, 유류할증료는 파는 곳에서 달라질 수 있어요. 예약과 결제, 취소는 {src.name}에서 해요.</p>
      </section>

      <div className="bar">
        <div><span>{passengerLabel(q)} 예상</span><b>{won(hit.price * people)}{hit.priceIsFrom && '~'}</b></div>
        <a className="btn" href={hit.url} target="_blank" rel="noreferrer" onClick={(e) => openOutside(e, hit.source)}>{src.name}에서 보기</a>
      </div>
    </main>
  );
}
