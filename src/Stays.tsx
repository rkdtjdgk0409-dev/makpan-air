import { useEffect, useRef, useState } from 'react';
import type { Hit, Query } from '../shared/types.ts';
import { AIRPORT_AT } from '../shared/airports.ts';
import { cityOf, place } from '../shared/places.ts';
import { short } from '../shared/dates.ts';
import { distance, nightsOf, pickStays, roomsFor, stayLink, stayPath, type Choice, type Found } from '../shared/stays.ts';
import { PREVIEW, useRelay } from './api.ts';
import { checked, staySums, stayWhy } from './format.ts';
import { dots } from './Row.tsx';
import { askKey, StayMap } from './StayMap.tsx';
import { Icon } from './Sticker.tsx';
import { openOutside, track } from './toss.ts';

const WHY: Record<Choice['why'], string> = { low: '총액이 가장 싼 곳', most: '후기가 가장 많은 곳', best: '평이 가장 좋은 곳' };

/** 비행 시각에 맞춰 방을 잡을 날과, 그 도시에서 그 날짜에 묵을 숙소. 표를 열 때마다 새로 물어요. */
export function useRooms(h: Hit, q: Query, today: string) {
  const trip = nightsOf(h), now = trip && trip.in >= today && place(h.to) ? trip : undefined, path = now && stayPath(h.to, now.in, now.out);
  const { got, retry } = useRelay<Found>(path ? [path] : []), found = path ? got[path] : undefined, picks = found ? pickStays(found.rooms, h.confirmed === false) : [];
  const people = q.adult + q.child, rooms = roomsFor(q);
  /** 항공권은 사람 수만큼, 방은 방 수만큼 더해서 한 사람 몫으로 나눠요. */
  const each = (total: number) => Math.round((h.price * people + total * rooms) / people / 100) * 100;
  return { now, state: found === undefined ? 'asking' : !found ? 'failed' : picks.length ? 'ok' : 'none', retry, people, rooms, each, at: found?.at, picks } as const;
}
type Rooms = ReturnType<typeof useRooms>;

export function StaySection({ h, q, stay }: { h: Hit; q: Query; stay: Rooms }) {
  const { now, state, retry, people, rooms, each, at, picks } = stay, city = cityOf(h.to), box = useRef<HTMLElement>(null), [seen, see] = useState(false);
  useEffect(askKey, []);
  // 숙소가 화면에 보인 것까지 세어야, 본 사람 가운데 몇이 눌렀는지 알 수 있어요.
  useEffect(() => {
    if (state !== 'ok' || !box.current) return;
    const eye = new IntersectionObserver((l) => { if (l.some((e) => e.isIntersecting)) { eye.disconnect(); see(true); track('show_stays', { city }, 'impression'); } });
    eye.observe(box.current);
    return () => eye.disconnect();
  }, [state]);
  if (!now) return null;
  const why = stayWhy(now);
  return (
    <section id="stays" ref={box}>
      <h2>이 일정에 맞는 {city} 숙소</h2>
      <p className="hint">{!now.unsure && `${short(now.in)} ~ ${short(now.out)}, ${now.nights}박. `}{why}</p>
      {state === 'asking' ? <div role="status"><p className="hide">숙소를 찾고 있어요</p><div className="ghost stay" /><div className="ghost stay" /><div className="ghost stay" /></div>
        : state === 'failed' ? <p className="ask" role="alert">{PREVIEW ? '미리보기에는 도시마다 싼 표 몇 개의 숙소만 담았어요. 실제 사이트에서는 이 표에도 나와요.' : <>숙소 가격을 받지 못했어요. <button className="link" onClick={retry}>다시 찾기</button></>}</p>
        : state === 'none' ? <p className="ask">{h.confirmed === false ? '출발이 아직 확정되지 않은 표라 무료취소 되는 방만 찾았는데, 이 날짜에는 없어요.' : '이 날짜에는 추천할 만한 숙소를 찾지 못했어요.'}</p>
        : <>
          {h.confirmed === false && <p className="hint">출발이 아직 확정되지 않은 표라서, 무료취소 되는 방이 있는 곳만 골랐어요.</p>}
          <ul className="stays">
            {picks.map((p, i) => (
                <li key={p.gid}><a href={stayLink(p.gid, now.in, now.out, q)} target="_blank" rel="noreferrer" onClick={(e) => { track('open_stay', { why: p.why, city }); openOutside(e); }}>
                  <em><i>{i + 1}</i>{WHY[p.why]}</em>
                  <b>{p.name}<Icon name="out" size={16} /></b>
                  <span>{dots([p.grade, p.area, `평점 ${p.rating}`, `후기 ${p.reviews.toLocaleString('ko-KR')}개`])}</span>
                  <span>{dots([p.where && `공항에서 ${distance(p.where.at, AIRPORT_AT[h.to])}km`, p.where?.checkIn && `입실 ${p.where.checkIn}부터`, p.free && '무료취소 되는 방 있음'])}</span>
                  <span className="sums">{staySums(now.nights, p.total * rooms, each(p.total)).map(([name, sum]) => <span key={name}>{name} <b>{sum}</b></span>)}</span>
                </a></li>
            ))}
          </ul>
          <p className="hint">{now.nights > 1 ? `1박과 ${now.nights}박은` : '1박은'} 세금을 더한 2인실 {rooms}개 값이고, 1인 값은 방값을 {people > 1 ? `${people}명이 나눠` : '그대로'} 항공권에 더한 거예요.</p>
          <StayMap to={h.to} picks={picks} seen={seen} />
          <p className="hint">숙소는 마이리얼트립에서 따로 예약해요. 항공권과 묶인 상품이 아니라서, 항공편이 취소돼도 숙소는 따로 취소해야 해요. 항공권 예약이 확정된 다음에 잡으세요.</p>
          <p className="hint">{at && `숙소 가격은 ${checked(at)}했어요. `}취소 기한과 새벽 입실은 마이리얼트립에서 확인하세요.</p>
        </>}
    </section>
  );
}
