import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { CITIES } from '../shared/places.ts';
import { distance, STAY_CITIES, type Pick3, type Place, type Spot } from '../shared/stays.ts';
import { closeGoogle, openGoogle, shown, watch } from './google.ts';
import { arrange, inTown, layout, placeUrl, routeUrl, type Chart } from './map.ts';
import { Icon } from './Sticker.tsx';
import { openOutside, track } from './toss.ts';

/** 구글 지도 키를 받을 곳. 토스 앱도 웹사이트에서 받아요. 인터넷을 쓰지 않는 미리보기에는 없어요. */
const KEY = import.meta.env.MODE === 'preview' ? '' : `${import.meta.env.MODE === 'web' ? '/' : __SITE__}map-key.json`;
/** 도시마다 그려 둔 지도(scripts/map.py). 구글 지도를 못 쓸 때만 받아요. */
const CHARTS = import.meta.glob<Chart>('./maps/*.json', { import: 'default' });
/** 직선거리. 길찾기는 구글 지도가 해요. */
const away = (a: Spot, b: Spot) => { const km = distance(a, b); return km < .1 ? '100m 안' : km < 1 ? `${Math.round(km * 1000)}m` : `${km}km`; };

/** 추천한 숙소와 공항, 명소를 표시한 구글 지도. 누른 곳을 구글 지도 앱으로 바로 열어요. 구글 지도를 못 쓰면 그려 둔 지도를 대신 보여 줘요. */
export function StayMap({ city, picks }: { city: string; picks: Pick3[] }) {
  const { airport, sights } = STAY_CITIES[city], far = sights.filter((s) => s.far).map((s) => s.name).join(', '), hotels = picks.flatMap((p, i) => (p.hotel.at ? [{ ...p, no: i + 1, at: p.hotel.at }] : []));
  const [chart, setChart] = useState<Chart | null>(), [w, setW] = useState(0), box = useRef<HTMLDivElement>(null);
  const [gid, setGid] = useState<number>(), [place, setPlace] = useState<Place>(), now = hotels.find((h) => h.gid === gid) ?? hotels[0];
  const google = useSyncExternalStore(watch, shown), live = KEY ? google : null, slot = useRef<HTMLDivElement>(null), [near, setNear] = useState(false), spots = hotels.map((o) => o.at);
  // 구글 지도는 띄운 횟수로 요금이 세여서, 지도까지 내려온 사람에게만 띄워요.
  useEffect(() => {
    const eye = new IntersectionObserver(([e]) => { if (e.isIntersecting) { eye.disconnect(); setNear(true); } });
    eye.observe(box.current!);
    return () => { eye.disconnect(); closeGoogle(); };
  }, []);
  useEffect(() => { if (KEY && near) openGoogle(KEY, slot.current!, inTown(spots, airport, sights)); }, [near, String(spots)]);
  useEffect(() => { if (live === null) CHARTS[`./maps/${CITIES.find((c) => c.city === city)?.codes[0]}.json`]().then(setChart, () => setChart(null)); }, [city, live === null]);
  useLayoutEffect(() => {
    const el = box.current!, measure = () => setW(el.clientWidth), eye = new ResizeObserver(measure);
    measure();
    eye.observe(el);
    return () => eye.disconnect();
  }, []);
  // 그림을 못 받으면 고를 곳이 없어요.
  if (chart === null) return null;
  const h = Math.round(Math.min(Math.max(w * .86, 300), 360)), drawn = live === null && chart && w > 0 && layout(chart, w, h, spots, airport, sights), at = live ? arrange(live.put, spots, airport, sights, live.screen) : drawn;
  const points = at && <>
    <svg className="stems" aria-hidden="true">{at.pins.map((p, i) => <g key={i}><line x1={p.x} y1={p.y} x2={p.spot[0]} y2={p.spot[1]} /><circle cx={p.spot[0]} cy={p.spot[1]} r="3" /></g>)}</svg>
    {at.pins.map((p, i) => <button key={hotels[i].gid} type="button" className="pin" aria-pressed={!place && hotels[i] === now} aria-label={`${hotels[i].no}번 숙소 ${hotels[i].hotel.name}`} style={{ left: p.x, top: p.y }} onClick={() => { setGid(hotels[i].gid); setPlace(undefined); }}>{hotels[i].no}</button>)}
    {at.marks.map(({ place: p, x, y, box: [left, top, right, bottom], turn }) => (
      <button key={p.name} type="button" className="spot" aria-pressed={p === place} style={{ left, top, width: right - left, height: bottom - top, textAlign: x < left ? 'left' : x > right ? 'right' : 'center' }} onClick={() => setPlace(p)}>
        <i className={turn !== undefined ? 'far' : p === airport ? 'port' : undefined} style={{ left: x - left, top: y - top }}>{turn !== undefined ? <span style={{ rotate: `${turn}deg` }}><Icon name="to" size={16} /></span> : p === airport && <Icon name="plane" size={16} />}</i>
        <span>{p.name}</span>
      </button>
    ))}
  </>;
  const link = (how: 'place' | 'route', href: string, text: string) => (
    <a href={href} target="_blank" rel="noreferrer" onClick={(e) => { track('open_map', { city, how, what: !place ? 'stay' : place === airport ? 'airport' : 'sight' }); openOutside(e); }}>{text}<Icon name="out" size={16} /></a>
  );
  return (
    <div className="where">
      <h3>숙소 위치</h3>
      <p className="hint">번호나 이름을 고른 뒤 구글 지도로 열어 보세요.{live !== null && far && ` 지도를 축소하면 ${far}도 보여요.`}</p>
      <div className="map" ref={box} style={{ height: h }} role="group" aria-label="지도에서 고르기">
        {live === undefined && <p>지도를 불러오고 있어요</p>}
        <div className="google" ref={slot} style={{ visibility: live ? undefined : 'hidden' }} onClick={openOutside} />
        {live ? createPortal(points, live.pane) : drawn && <>
          <svg className="chart" viewBox={drawn.view.join(' ')} aria-hidden="true">
            {(['land', 'green', 'sand', 'airport', 'runway', 'water', 'road', 'edge', 'main'] as const).map((k) => <path key={k} className={k} d={chart![k === 'edge' ? 'main' : k]} />)}
          </svg>
          {points}
        </>}
      </div>
      <div aria-live="polite">
        <p><b>{place ? place.name : `${now.no}. ${now.hotel.name}`}</b></p>
        <p>직선거리로 {(place ? hotels.map((o) => [`${o.no}번 숙소`, away(o.at, place.at)]) : sights.filter((s) => !s.far).map((s) => [s.name, away(now.at, s.at)])).map((l) => l.join(' ').replace(/ /g, '\u00a0')).join(', ')}</p>
      </div>
      <p className="links">
        {link('place', placeUrl(place ? place.query : [now.hotel.name, now.hotel.address].filter(Boolean).join(', ')), '구글 지도로 보기')}
        {!place || place === airport ? link('route', routeUrl(airport.query, now.at), place ? `${now.no}번 숙소까지 길찾기` : '공항에서 길찾기') : link('route', routeUrl(now.at, place.query), `${now.no}번 숙소에서 길찾기`)}
      </p>
      {/* 구글 지도의 약관(3.2.2)은 이용약관과 개인정보처리방침을 알리게 하고, 그린 지도의 자료는 출처를 적게 해요. */}
      <p className="credit" onClick={openOutside}>{live === null
        ? <>지도 자료 <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>, Overture Maps</>
        : <>이 지도에는 구글 지도의 <a href="https://maps.google.com/help/terms_maps/" target="_blank" rel="noreferrer">이용약관</a>과 구글의 <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">개인정보처리방침</a>이 적용돼요.</>}</p>
    </div>
  );
}
