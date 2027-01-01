import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { CITIES, cityOf } from '../shared/places.ts';
import { airportOf, distance, SIGHTS, type Choice, type Place, type Spot, type Where } from '../shared/stays.ts';
import { useRelay } from './api.ts';
import { closeGoogle, findKey, openGoogle, shown, watch } from './google.ts';
import { arrange, cover, frame, inTown, layout, pixel, placeUrl, routeUrl, type Chart } from './map.ts';
import { Icon } from './Sticker.tsx';
import { openOutside, track } from './toss.ts';

/** 구글 지도 키를 받을 곳. 토스 앱도 웹사이트에서 받아요. 인터넷을 쓰지 않는 미리보기에는 없어요. */
const KEY = import.meta.env.MODE === 'preview' ? '' : `${import.meta.env.MODE === 'web' ? '/' : __SITE__}map-key.json`;
/** 숙소를 기다리는 동안 미리 물어 둬서, 키가 없을 때 빈 지도가 나왔다 사라지지 않게 해요. */
export const askKey = () => { if (KEY) findKey(KEY); };
/** 그려 둔 지도(scripts/map.py). 인터넷을 쓰지 않는 미리보기에서만 써요. 그려 두지 않은 도시에서는 번호만 늘어놓아요. */
const CHARTS = import.meta.glob<Chart>('./maps/*.json', { import: 'default' });
/** 직선거리. 길찾기는 구글 지도가 해요. */
const away = (a: Spot, b: Spot) => { const km = distance(a, b); return km < .1 ? '100m 안' : km < 1 ? `${Math.round(km * 1000)}m` : `${km}km`; };

/** 추천한 숙소와 공항, 명소를 표시한 구글 지도. 누른 곳을 구글 지도 앱으로 바로 열어요. 구글 지도를 못 쓰면 공개 지도를 대신 보여 줘요. */
export function StayMap({ to, picks, seen }: { to: string; picks: Choice[]; seen: boolean }) {
  const city = cityOf(to), file = CHARTS[`./maps/${CITIES.find((c) => c.city === city)!.codes[0]}.json`], [chart, setChart] = useState<Chart | null>();
  const google = useSyncExternalStore(watch, shown), state = KEY ? google : 'off', live = typeof state === 'object' ? state : undefined;
  /** 구글 지도를 못 쓰거나 늦어지고 있어요. 구글 지도 서버에만 닿지 않는 인터넷도 있어서, 공개 지도를 대신 보여 줘요. */
  const missed = typeof state === 'string', [dead, setDead] = useState(false);
  /** 보여 줄 지도가 하나도 없어요. 번호만 늘어놓아요. */
  const flat = missed && (KEY ? dead : !file || chart === null);
  // 물을 수 있는 횟수가 적어서, 자리는 지도를 그릴 때만, 미리 알아 둔 숙소 말고만 물어요.
  const { got } = useRelay<Where>(seen && !flat ? picks.filter((p) => !p.where).map((p) => `/${p.gid}`) : []), all = picks.map((p, i) => ({ ...p, no: i + 1, where: p.where ?? got[`/${p.gid}`] }));
  const hotels = all.flatMap((o) => (o.where ? [{ ...o, at: o.where.at }] : [])), spots = hotels.map((o) => o.at);
  // 공항이 시내에서 먼 도시에서 공항까지 한 화면에 담으면 숙소가 한 점으로 모여요.
  const port = airportOf(to), airport: Place = spots.length && Math.min(...spots.map((s) => distance(s, port.at))) > 12 ? { ...port, far: true } : port, sights = SIGHTS[city] ?? [], far = [airport, ...sights].filter((s) => s.far).map((s) => s.name).join(', ');
  const [w, setW] = useState(0), box = useRef<HTMLDivElement>(null), slot = useRef<HTMLDivElement>(null), [near, setNear] = useState(false);
  const [gid, setGid] = useState<number>(), [place, setPlace] = useState<Place>(), now = all.find((h) => h.gid === gid) ?? all[0];
  // 구글 지도는 띄운 횟수로 요금이 세여서, 지도까지 내려온 사람에게만 띄워요.
  useEffect(() => {
    if (flat) return;
    // 화면이 바쁘면 들어오기 전과 들어온 뒤의 알림이 한꺼번에 와요. 첫 번째만 보면 지도를 영영 띄우지 않아요.
    const eye = new IntersectionObserver((l) => { if (l.some((e) => e.isIntersecting)) { eye.disconnect(); setNear(true); } });
    eye.observe(box.current!);
    return () => eye.disconnect();
  }, [flat]);
  useEffect(() => closeGoogle, []);
  // 숙소 자리는 하나씩 와요. 올 때마다 지도가 움직이면 어지러워서 다 오기를 기다리되, 2초가 지나면 온 것만 먼저 보여 줘요.
  const some = spots.length > 0, [waited, setWaited] = useState(false), full = some && (waited || picks.every((p) => p.where || got[`/${p.gid}`] !== undefined));
  useEffect(() => { if (!near || !some) return; const t = setTimeout(() => setWaited(true), 2000); return () => clearTimeout(t); }, [near, some]);
  useEffect(() => { if (KEY && near && slot.current) openGoogle(KEY, slot.current, full ? inTown(spots, airport, sights) : [], !!sights.length); }, [near, full, String(spots)]);
  useEffect(() => { if (!KEY && file) file().then(setChart, () => setChart(null)); }, [city]);
  useLayoutEffect(() => {
    if (flat) return;
    const el = box.current!, measure = () => setW(el.clientWidth), eye = new ResizeObserver(measure);
    measure();
    eye.observe(el);
    return () => eye.disconnect();
  }, [flat]);
  const h = Math.round(Math.min(Math.max(w * .86, 300), 360)), ask = missed && near && full && w > 0, aim = ask && KEY && frame(inTown(spots, airport, sights), w, h);
  // 아래 20px에는 공개 지도의 출처를 적어요.
  const open = aim && { tiles: cover(aim, w, h), ...arrange(pixel(aim, w, h), spots, airport, sights, [0, 0, w, h - 20], true) }, drawn = ask && !KEY && chart && layout(chart, w, h, spots, airport, sights);
  const at = live ? arrange(live.put, spots, airport, sights, live.screen, live.still) : open || drawn;
  // 숙소 자리가 늦어도 번호로 고를 수 있게 해요.
  const [slow, setSlow] = useState(false), empty = near && !at;
  useEffect(() => { if (!empty) return; const t = setTimeout(() => setSlow(true), 5000); return () => { clearTimeout(t); setSlow(false); }; }, [empty]);
  const pick = (o: typeof all[0]) => ({ type: 'button' as const, className: 'pin', 'aria-pressed': !place && o.gid === now.gid, 'aria-label': `${o.no}번 숙소 ${o.name}`, onClick: () => { setGid(o.gid); setPlace(undefined); } });
  const points = at && <>
    <svg className="stems" aria-hidden="true">{at.pins.map((p, i) => <g key={i}><line x1={p.x} y1={p.y} x2={p.spot[0]} y2={p.spot[1]} /><circle cx={p.spot[0]} cy={p.spot[1]} r="3" /></g>)}</svg>
    {at.pins.map((p, i) => <button key={hotels[i].gid} {...pick(hotels[i])} style={{ left: p.x, top: p.y }}>{hotels[i].no}</button>)}
    {at.marks.map(({ place: p, x, y, box: [left, top, right, bottom], turn }) => (
      <button key={p.name} type="button" className="spot" aria-pressed={p === place} style={{ left, top, width: right - left, height: bottom - top, textAlign: x < left ? 'left' : x > right ? 'right' : 'center' }} onClick={() => setPlace(p)}>
        <i className={turn !== undefined ? 'far' : p === airport ? 'port' : undefined} style={{ left: x - left, top: y - top }}>{turn !== undefined ? <span style={{ rotate: `${turn}deg` }}><Icon name="to" size={16} /></span> : p === airport && <Icon name="plane" size={16} />}</i>
        <span>{p.name}</span>
      </button>
    ))}
  </>;
  const nums = <div className="nums" role="group" aria-label="숙소 고르기">{all.map((o) => <button key={o.gid} {...pick(o)}>{o.no}</button>)}</div>;
  const link = (how: 'place' | 'route', href: string, text: string) => (
    <a href={href} target="_blank" rel="noreferrer" onClick={(e) => { track('open_map', { city, how, what: !place ? 'stay' : place === airport ? 'airport' : 'sight' }); openOutside(e); }}>{text}<Icon name="out" size={16} /></a>
  );
  // 자리를 못 받은 숙소도 이름으로 찾고 길을 물을 수 있어요.
  const named = `${now.name}, ${now.where?.address || city}`, apart = place ? hotels.map((o) => [`${o.no}번 숙소`, away(o.at, place.at)]) : now.where ? (sights.length ? sights.filter((s) => !s.far) : [airport]).map((s) => [s.name, away(now.where!.at, s.at)]) : [];
  return (
    <div className="where">
      <h3>숙소 위치</h3>
      <p className="hint">{flat ? '번호를 고르면 그 숙소를 구글 지도로 볼 수 있어요.' : `번호나 이름을 고른 뒤 구글 지도로 열어 보세요.${open ? ' 지금은 구글 지도에 연결되지 않아 공개 지도로 보여 드려요.' : live?.still ? ' 지금은 지도를 움직일 수 없어요. 광고 차단을 쓰고 있다면 이 사이트에서는 꺼 보세요.' : !missed && far ? ` 지도를 축소하면 ${far}도 보여요.` : ''}`}</p>
      {flat ? nums : (
        <div className="map" ref={box} style={{ height: h }} role="group" aria-label="지도에서 고르기">
          {!at && (slow ? <div className="late"><p>지도가 늦어지고 있어요</p>{nums}</div> : <p>지도를 불러오고 있어요</p>)}
          <div className="google" ref={slot} style={{ visibility: live ? undefined : 'hidden' }} onClick={openOutside} />
          {live ? createPortal(points, live.pane) : open ? <>
            {/* 조각이 하나도 안 오면 번호만 보여 줘요. */}
            <div className="tiles" aria-hidden="true">{open.tiles.map(({ src, x, y }) => <img key={src} src={src} alt="" style={{ left: x, top: y }} onError={(e) => { if ([...e.currentTarget.parentElement!.children].every((i) => (i as HTMLImageElement).complete && !(i as HTMLImageElement).naturalWidth)) setDead(true); }} />)}</div>
            {points}
            <small className="from" onClick={openOutside}>© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors</small>
          </> : drawn && <>
            <svg className="chart" viewBox={drawn.view.join(' ')} aria-hidden="true">
              {(['land', 'green', 'sand', 'airport', 'runway', 'water', 'road', 'edge', 'main'] as const).map((k) => <path key={k} className={k} d={chart![k === 'edge' ? 'main' : k]} />)}
            </svg>
            {points}
          </>}
        </div>
      )}
      <div aria-live="polite">
        <p><b>{place ? place.name : `${now.no}. ${now.name}`}</b></p>
        {apart.length > 0 && <p>직선거리로 {apart.map((l) => l.join(' ').replace(/ /g, '\u00a0')).join(', ')}</p>}
      </div>
      <p className="links">
        {link('place', placeUrl(place ? place.query : named), '구글 지도로 보기')}
        {!place || place.name === airport.name ? link('route', routeUrl(airport.query, now.where?.at ?? named), place ? `${now.no}번 숙소까지 길찾기` : '공항에서 길찾기') : link('route', routeUrl(now.where?.at ?? named, place.query), `${now.no}번 숙소에서 길찾기`)}
      </p>
      {/* 구글 지도의 약관(3.2.2)은 이용약관과 개인정보처리방침을 알리게 하고, 그린 지도의 자료는 출처를 적게 해요. 움직이지 않는 지도에는 구글이 출처를 적지 못해서 우리가 적어요. 공개 지도의 출처는 지도 위에 적어요. */}
      {!flat && !open && <p className="credit" onClick={openOutside}>{!KEY
        ? <>지도 자료 <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>, Overture Maps</>
        : <>{live?.still && '지도 데이터 © Google. '}이 지도에는 구글 지도의 <a href="https://maps.google.com/help/terms_maps/" target="_blank" rel="noreferrer">이용약관</a>과 구글의 <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">개인정보처리방침</a>이 적용돼요.</>}</p>}
    </div>
  );
}
