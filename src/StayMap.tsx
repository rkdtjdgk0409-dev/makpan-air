import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CITIES } from '../shared/places.ts';
import { distance, STAY_CITIES, type Pick3, type Place, type Spot } from '../shared/stays.ts';
import { layout, placeUrl, routeUrl, type Chart } from './map.ts';
import { Icon } from './Sticker.tsx';
import { openOutside, track } from './toss.ts';

/** 도시마다 그려 둔 지도(scripts/map.py). 숙소를 추천할 때만 받아요. */
const CHARTS = import.meta.glob<Chart>('./maps/*.json', { import: 'default' });
/** 직선거리. 길찾기는 구글 지도가 해요. */
const away = (a: Spot, b: Spot) => { const km = distance(a, b); return km < .1 ? '100m 안' : km < 1 ? `${Math.round(km * 1000)}m` : `${km}km`; };

/**
 * 추천한 숙소와 공항, 명소의 자리. 누른 곳을 구글 지도로 바로 열어요.
 * 구글 지도를 화면에 넣으려면 구글 키와 결제 카드가 필요하고, 토스 미니앱은 다른 사이트를 화면에 끼우지 못하게 해서 직접 그려요.
 */
export function StayMap({ city, picks }: { city: string; picks: Pick3[] }) {
  const { airport, sights } = STAY_CITIES[city], hotels = picks.flatMap((p, i) => (p.hotel.at ? [{ ...p, no: i + 1, at: p.hotel.at }] : []));
  const [chart, setChart] = useState<Chart | null>(), [w, setW] = useState(0), box = useRef<HTMLDivElement>(null);
  const [gid, setGid] = useState<number>(), [place, setPlace] = useState<Place>(), now = hotels.find((h) => h.gid === gid) ?? hotels[0];
  useEffect(() => { CHARTS[`./maps/${CITIES.find((c) => c.city === city)?.codes[0]}.json`]().then(setChart, () => setChart(null)); }, [city]);
  useLayoutEffect(() => {
    const el = box.current!, measure = () => setW(el.clientWidth), eye = new ResizeObserver(measure);
    measure();
    eye.observe(el);
    return () => eye.disconnect();
  }, []);
  // 그림을 못 받으면 고를 곳이 없어요.
  if (chart === null) return null;
  const h = Math.round(Math.min(Math.max(w * .86, 280), 360)), drawn = chart && w > 0 && layout(chart, w, h, hotels.map((o) => o.at), airport, sights);
  const link = (how: 'place' | 'route', href: string, text: string) => (
    <a href={href} target="_blank" rel="noreferrer" onClick={(e) => { track('open_map', { city, how, what: !place ? 'stay' : place === airport ? 'airport' : 'sight' }); openOutside(e); }}>{text}<Icon name="out" size={16} /></a>
  );
  return (
    <div className="where">
      <h3>숙소 위치</h3>
      <p className="hint">번호나 이름을 고른 뒤 구글 지도로 열어 보세요.</p>
      <div className="map" ref={box} style={{ height: h }} role="group" aria-label="지도에서 고르기">
        {drawn && <>
          <svg viewBox={drawn.view.join(' ')} aria-hidden="true">
            {(['land', 'green', 'sand', 'airport', 'runway', 'water', 'road', 'edge', 'main'] as const).map((k) => <path key={k} className={k} d={chart[k === 'edge' ? 'main' : k]} />)}
          </svg>
          <svg className="stems" aria-hidden="true">{drawn.pins.map((p, i) => <g key={i}><line x1={p.x} y1={p.y} x2={p.spot[0]} y2={p.spot[1]} /><circle cx={p.spot[0]} cy={p.spot[1]} r="3" /></g>)}</svg>
          {drawn.pins.map((p, i) => <button key={hotels[i].gid} type="button" className="pin" aria-pressed={!place && hotels[i] === now} aria-label={`${hotels[i].no}번 숙소 ${hotels[i].hotel.name}`} style={{ left: p.x, top: p.y }} onClick={() => { setGid(hotels[i].gid); setPlace(undefined); }}>{hotels[i].no}</button>)}
          {drawn.marks.map(({ place: p, x, y, box: [left, top, right, bottom], turn }) => (
            <button key={p.name} type="button" className="spot" aria-pressed={p === place} style={{ left, top, width: right - left, height: bottom - top, textAlign: x < left ? 'left' : x > right ? 'right' : 'center' }} onClick={() => setPlace(p)}>
              <i className={turn !== undefined ? 'far' : p === airport ? 'port' : undefined} style={{ left: x - left, top: y - top }}>{turn !== undefined ? <span style={{ rotate: `${turn}deg` }}><Icon name="to" size={16} /></span> : p === airport && <Icon name="plane" size={16} />}</i>
              <span>{p.name}</span>
            </button>
          ))}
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
      <p className="credit">지도 자료 <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" onClick={openOutside}>© OpenStreetMap contributors</a>, Overture Maps</p>
    </div>
  );
}
