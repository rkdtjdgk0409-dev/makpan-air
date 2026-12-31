import { useEffect, useRef, useState } from 'react';
import type { Hit, Query } from '../shared/types.ts';
import { cityOf } from '../shared/places.ts';
import { short } from '../shared/dates.ts';
import { firstNights, nightsOf, pickStays, roomsFor, STAY_CITIES, stayLink, type Nights, type Pick3 } from '../shared/stays.ts';
import { useStays } from './api.ts';
import { checked, won } from './format.ts';
import { dots } from './Row.tsx';
import { StayMap } from './StayMap.tsx';
import { Icon } from './Sticker.tsx';
import { openOutside, track } from './toss.ts';

const CHOICE: Record<Nights['kind'], [name: string, why: (n: Nights) => string]> = {
  save: ['첫날 비용 아끼기', (n) => `새벽에 내려서 ${short(n.in)} 낮에 들어가요. 그때까지는 방이 없어요.`],
  rest: ['도착하자마자 쉬기', (n) => `${short(n.in)} 밤부터 잡아 두고 새벽에 바로 들어가요. 예약할 때 새벽에 도착한다고 적어 주세요.`],
  early: ['전날 나오기', (n) => `${short(n.out)} 낮에 나와서 새벽 비행기를 기다려요.`],
  last: ['떠나는 밤까지 쓰기', () => '새벽에 공항으로 갈 때까지 방을 써요.'],
  plain: ['', () => ''],
  unknown: ['', () => ''],
};
const WHY: Record<Pick3['why'], string> = { low: '총액이 가장 싼 곳', near: '공항에서 가까운 곳', best: '평이 가장 좋은 곳' };

/** 비행 시각에 맞춰 방을 잡을 날과, 그 날짜의 숙소 가격 */
export function useRooms(h: Hit, q: Query) {
  const city = cityOf(h.to), known = !!STAY_CITIES[city], data = useStays(known)?.[city];
  const nights = nightsOf(h), [kind, choose] = useState(firstNights(nights)?.kind);
  const now = nights.find((n) => n.kind === kind) ?? nights[0], found = now && pickStays(data, now.in, now.out, h.confirmed === false);
  const people = q.adult + q.child, rooms = roomsFor(q);
  /** 항공권은 사람 수만큼, 방은 방 수만큼 더해서 한 사람 몫으로 나눠요. */
  const each = (total: number) => Math.round((h.price * people + total * rooms) / people / 100) * 100;
  /** 그날 밤들로 잡았을 때 가장 싼 방까지 더한 1인 값. 고르기 전에 얼마나 달라지는지 견줘요. */
  const lowest = (n: Nights) => { const [low] = pickStays(data, n.in, n.out, h.confirmed === false)?.picks ?? []; return low && each(low.total); };
  return { city, nights, now, choose, rooms, people, each, lowest, at: found?.at, picks: found?.picks ?? [] };
}
type Rooms = ReturnType<typeof useRooms>;

export function StaySection({ h, q, stay }: { h: Hit; q: Query; stay: Rooms }) {
  const { city, nights, now, choose, rooms, each, lowest, at, picks } = stay, box = useRef<HTMLElement>(null), any = picks.length > 0, mapped = picks.some((p) => p.hotel.at);
  // 숙소가 화면에 보인 것까지 세어야, 본 사람 가운데 몇이 눌렀는지 알 수 있어요.
  useEffect(() => {
    if (!any || !box.current) return;
    const eye = new IntersectionObserver(([e]) => { if (e.isIntersecting) { eye.disconnect(); track('show_stays', { city, nights: now.kind }, 'impression'); } });
    eye.observe(box.current);
    return () => eye.disconnect();
  }, [any]);
  // 고를 날도 없고 가격도 모르면 할 말이 없어요.
  if (!now || (nights.length < 2 && !picks.length)) return null;
  const unknown = now.kind === 'unknown', ask = nights[0].kind === 'save' ? '도착하자마자 방이 필요하세요?' : '떠나는 날 밤에도 방이 필요하세요?';
  return (
    <section id="stays" ref={box}>
      <h2>{picks.length ? `이 일정에 맞는 ${city} 숙소` : '숙소는 이 날짜로 잡으세요'}</h2>
      {nights.length > 1 ? (
        <fieldset className="nights">
          <legend>{ask}</legend>
          {nights.map((n) => (
            <label key={n.kind}><input type="radio" name="nights" checked={n === now} onChange={() => choose(n.kind)} /><span><b>{CHOICE[n.kind][0]}</b>{short(n.in)} ~ {short(n.out)}, {n.nights}박</span>{lowest(n) !== undefined && <span><b>{won(lowest(n)!)}~</b>항공 + 숙소 1인</span>}</label>
          ))}
          <p className="hint">{CHOICE[now.kind][1](now)}</p>
        </fieldset>
      ) : <p className="hint">{unknown ? `도착 시각을 몰라서 ${short(now.in)}에 내리는 것으로 보고 골랐어요. 판매처에서 시각을 확인한 다음 잡으세요.` : `${short(now.in)} ~ ${short(now.out)}, ${now.nights}박`}</p>}
      {picks.length > 0 && <>
        {h.confirmed === false && <p className="hint">출발이 아직 확정되지 않은 표라서, 무료취소 되는 방이 있는 곳만 골랐어요.</p>}
        <ul className="stays">
          {picks.map(({ why, gid, hotel, total, free }, i) => (
            <li key={gid}><a href={stayLink(gid, now.in, now.out, q)} target="_blank" rel="noreferrer" onClick={(e) => { track('open_stay', { why, nights: now.kind, city }); openOutside(e); }}>
              <em>{mapped && <i>{i + 1}</i>}{WHY[why]}</em>
              <b>{hotel.name}<Icon name="out" size={16} /></b>
              <span>{dots([hotel.grade, hotel.area, `평점 ${hotel.rating}`, `후기 ${hotel.reviews.toLocaleString('ko-KR')}개`])}</span>
              <span>{dots([hotel.km !== undefined && `공항에서 ${hotel.km}km`, hotel.checkIn && `입실 ${hotel.checkIn}부터`, free && '무료취소 되는 방 있음'])}</span>
              <span className="sum"><b>{won(total * rooms)}</b> 방 {rooms}개 {now.nights}박</span>
              {!unknown && <span className="sum"><b>1인 {won(each(total))}</b> 항공권까지 더한 값</span>}
            </a></li>
          ))}
        </ul>
        {mapped && <StayMap city={city} picks={picks} />}
        <p className="hint">숙소는 마이리얼트립에서 따로 예약해요. 항공권과 묶인 상품이 아니라서, 항공편이 취소돼도 숙소는 따로 취소해야 해요. 항공권 예약이 확정된 다음에 잡으세요.</p>
        <p className="hint">세금을 더한 두 명 방 가격이에요. {at && `${checked(at)}했어요. `}취소 기한과 새벽 입실은 마이리얼트립에서 확인하세요.</p>
      </>}
    </section>
  );
}
