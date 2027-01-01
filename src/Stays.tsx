import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import type { Hit, Query } from '../shared/types.ts';
import { AIRPORT_AT } from '../shared/airports.ts';
import { cityOf } from '../shared/places.ts';
import { short } from '../shared/dates.ts';
import { distance, doorsOf, stayLink, type Choice, type Found } from '../shared/stays.ts';
import { PREVIEW, useRelay } from './api.ts';
import { checked, passengerLabel, roomNote, splitLabel, staySums, stayWhy, won } from './format.ts';
import { lastNight, nightSum, roomAsk, roomsOf } from './rooms.ts';
import { dots } from './Row.tsx';
import { askKey, StayMap } from './StayMap.tsx';
import { Icon } from './Sticker.tsx';
import { openOutside, track } from './toss.ts';

const WHY: Record<Choice['why'], string> = { low: '총액이 가장 싼 곳', one: '다 같이 객실 하나에 묵는 가장 싼 곳', most: '후기가 가장 많은 곳', best: '평이 가장 좋은 곳' };

/** 표마다 비행 시각에 맞춰 방을 잡을 날과, 그 도시에서 그 날짜에 이 인원이 묵을 숙소. 표를 열거나 인원을 바꿀 때마다 새로 물어요. */
export function useStays(hits: Hit[], q: Query, today: string) {
  const asks = hits.map((h) => roomAsk(h, q, today)), paths = [...new Set(asks.flatMap((a) => a.sizes.map((s) => s.path)))], key = paths.join();
  const { got, retry } = useRelay<Found>(paths), some = paths.some((p) => got[p]), waiting = paths.some((p) => got[p] === undefined), [late, setLate] = useState('');
  // 한꺼번에 많이 물은 때는 하나가 1분까지 늦어요. 다 오기를 5초만 기다리고 온 것부터 보여 줘요.
  useEffect(() => { if (!waiting || !some) return; const t = setTimeout(() => setLate(key), 5000); return () => clearTimeout(t); }, [key, waiting, some]);
  return { asks, list: hits.map((h, i) => roomsOf(h, q, asks[i], got, late === key)), retry };
}
export function useRooms(h: Hit, q: Query, today: string) {
  const { asks: [ask], list: [rooms], retry } = useStays([h], q, today);
  return { ...rooms, ask, retry };
}
type Rooms = ReturnType<typeof useRooms>;

interface Props { h: Hit; q: Query; stay: Rooms; askPeople: () => void; /** 이 인원이 이 표로 함께 못 가는 까닭과, 갈 수 있는 표로 가는 단추 */ cant: ReactNode; /** 다시 찾으니 안 보이는 표. 살 수 없을지 모르는 값과는 합치지 않아요. */ lost?: boolean }
export function StaySection({ h, q, stay, askPeople, cant, lost }: Props) {
  const { now, state, retry, people, part, at, picks } = stay, city = cityOf(h.to), box = useRef<HTMLElement>(null), [seen, see] = useState(false);
  useEffect(askKey, []);
  const more = lastNight(h, q, stay.ask, picks), [all, setAll] = useState(''), long = more?.sizes.map((s) => s.path) ?? [], on = long.length > 0 && all === String(long);
  const { got } = useRelay<Found>(on ? long : [], 0);
  // 숙소가 화면에 보인 것까지 세어야, 본 사람 가운데 몇이 눌렀는지 알 수 있어요.
  useEffect(() => {
    if (state !== 'ok' || !box.current) return;
    const eye = new IntersectionObserver((l) => { if (l.some((e) => e.isIntersecting)) { eye.disconnect(); see(true); track('show_stays', { city }, 'impression'); } });
    eye.observe(box.current);
    return () => eye.disconnect();
  }, [state]);
  if (!now) return null;
  const open = (gid: number, why: Choice['why'], guests: Pick<Query, 'adult' | 'child'>) => ({
    href: stayLink(gid, now.in, now.out, guests), target: '_blank', rel: 'noreferrer', onClick: (e: MouseEvent<HTMLElement>) => { track('open_stay', { why, city, people }); openOutside(e); },
  });
  return (
    <section id="stays" ref={box}>
      <div className="stay-head">
        <h2>이 일정에 맞는 {city} 숙소</h2>
        <button onClick={askPeople}><span className="hide">묵을 사람 바꾸기, 지금 </span>{passengerLabel(q)}<Icon name="down" size={18} /></button>
      </div>
      <p className="hint">{[!now.unsure && `${short(now.in)} ~ ${short(now.out)}, ${now.nights}박.`, roomNote(people), stayWhy(now)].filter(Boolean).join(' ')}</p>
      {cant && <p className="ask">{cant}</p>}
      {state === 'asking' ? <div role="status"><p className="hide">숙소를 찾고 있어요</p><div className="ghost stay" /><div className="ghost stay" /><div className="ghost stay" /></div>
        : state === 'failed' ? <p className="ask" role="alert">{PREVIEW ? '미리보기에는 도시마다 싼 표 몇 개에 혼자 묵을 숙소만 담았어요. 실제 사이트에서는 이 표에도 나와요.' : <>숙소 가격을 받지 못했어요. <button className="link" onClick={retry}>다시 찾기</button></>}</p>
        : state === 'none' ? <p className="ask">{h.confirmed === false ? '출발이 아직 확정되지 않은 표라 무료취소 되는 방만 찾았는데, 이 날짜에는 없어요.' : `이 날짜에 ${people > 2 ? `${people}명이 묵을 만한` : '추천할 만한'} 숙소를 찾지 못했어요.`}</p>
        : <>
          {h.confirmed === false && <p className="hint">출발이 아직 확정되지 않은 표라서, 무료취소 되는 방이 있는 곳만 골랐어요.</p>}
          {part && <p className="ask" role="status">{part === 'waiting' ? '방 크기를 바꿔 가며 더 찾고 있어요. 더 싼 곳이 나오면 바꿔 드릴게요.' : <>일부 방의 값을 받지 못해서, 더 싼 곳이 빠졌을 수 있어요. <button className="link" onClick={retry}>다시 찾기</button></>}</p>}
          {more && !on && <p className="ask"><button className="link" onClick={() => { track('last_night', { city, people }); setAll(String(long)); }}>떠나는 날 새벽까지 방을 쓰면 얼마인지 보기</button></p>}
          <ul className="stays">
            {picks.map((p, i) => {
              const doors = doorsOf(p.split, q), sum = on ? nightSum(p, more!, got) : undefined;
              return (
                <li key={p.gid}>
                  <a {...open(p.gid, p.why, doors[0])}>
                    <em><i>{i + 1}</i>{WHY[p.why]}</em>
                    <b>{p.name}<Icon name="out" size={16} /></b>
                    <span>{dots([p.grade, p.kind, p.area, `평점 ${p.rating}`, `후기 ${p.reviews.toLocaleString('ko-KR')}개`])}</span>
                    <span>{dots([p.where && `공항에서 ${distance(p.where.at, AIRPORT_AT[h.to])}km`, p.where?.checkIn && `입실 ${p.where.checkIn}부터`, p.free && '무료취소 되는 방 있음'])}</span>
                    {people > 2 && <span className="split">{splitLabel(p.split)}</span>}
                    <span className="sums">{staySums(now.nights, p.total, lost ? undefined : h.price, people).map((s) => <span key={s.name}>{s.name} <b>{s.sum}</b>{s.each && <small>{s.each}</small>}</span>)}</span>
                    {on && <span className="split" role="status">{sum === 'asking' ? `${more!.nights}박 값을 묻고 있어요` : sum === undefined ? `${more!.nights}박 값은 받지 못했어요` : `${more!.nights}박이면 ${won(sum)}, ${won(Math.abs(sum - p.total))} ${sum < p.total ? '덜' : '더'} 들어요`}</span>}
                  </a>
                  {doors.length > 1 && <p className="doors">{doors.map((d) => <a key={d.adult} {...open(p.gid, p.why, d)}>{d.adult}인실 보기<Icon name="out" size={16} /></a>)}</p>}
                </li>
              );
            })}
          </ul>
          <p className="hint">{now.nights > 1 ? `1박과 ${now.nights}박은` : '1박은'} 세금을 더한 {people > 1 && `${people}명 `}방값이에요.{picks.some((p) => splitLabel(p.split).includes('인실')) && ' 방을 나눈 곳은 마이리얼트립에서 방마다 따로 예약하고, 같은 방이 여러 개 필요하면 남은 수를 확인하세요.'}{picks.some((p) => p.kind === '펜션') && ' 펜션은 기준 인원을 넘으면 추가 요금을 받기도 해요.'}</p>
          <StayMap to={h.to} picks={picks} seen={seen} />
          <p className="hint">숙소는 마이리얼트립에서 따로 예약해요. 항공권과 묶인 상품이 아니라서, 항공편이 취소돼도 숙소는 따로 취소해야 해요. 항공권 예약이 확정된 다음에 잡으세요.</p>
          <p className="hint">{at && `숙소 가격은 ${checked(at)}했어요. `}취소 기한과 새벽 입실은 마이리얼트립에서 확인하세요.</p>
        </>}
    </section>
  );
}
