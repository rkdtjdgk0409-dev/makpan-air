import type { Spot } from '../shared/stays.ts';
import { GAP, type Box, type XY } from './map.ts';

/** 구글 지도에서 핀을 둘 자리. pane에 넣은 것은 지도를 움직이면 함께 움직여요. put은 그 안에서 놓일 자리를, screen은 그 안에서 지금 보이는 곳을 알려 줘요. */
export interface View { pane: HTMLElement; put: (at: Spot) => XY; screen: Box }

/** 기다리는 동안은 undefined, 구글 지도를 쓸 수 없으면 null이에요. 한번 못 쓰게 되면 앱을 다시 열 때까지 그대로 둬요. */
let view: View | null | undefined, tell = () => {};
export const shown = () => view;
export const watch = (f: () => void) => { tell = f; return () => { tell = () => {}; }; };
const show = (next: typeof view) => { view = next; tell(); };

let library: Promise<google.maps.MapsLibrary> | undefined, made: { el: HTMLElement; map: google.maps.Map; ready: () => void } | undefined;
const fail = () => { made?.el.remove(); show(null); };

/** 가게 이름까지 다 나오면 핀과 명소 이름을 읽기 어려워서, 이 단계보다 멀리서 볼 때는 구글의 장소 이름을 숨겨요. */
const CLOSE = 15, CALM = ['poi', 'transit'].map((featureType) => ({ featureType, elementType: 'labels', stylers: [{ visibility: 'off' }] }));

/** 구글 지도 프로그램을 받아요. */
async function load(keyUrl: string) {
  const { key } = await (await fetch(keyUrl)).json();
  if (!key) throw new Error('구글 지도 키가 없어요');
  // 키가 틀리거나 하루 한도를 넘으면 구글이 지도 자리에 오류 상자를 띄워요. 한도를 넘은 것은 gm_authFailure로 알려 준다는 말이 없어서, 콘솔에 남기는 오류도 봐요.
  const { error } = console;
  window.gm_authFailure = fail;
  console.error = (...l) => { error(...l); if (/^Google Maps (JavaScript )?API error/.test(String(l[0]))) fail(); };
  await new Promise<void>((done, stop) => {
    window.onGoogleMaps = done;
    document.head.append(Object.assign(document.createElement('script'), { onerror: stop, src: `https://maps.googleapis.com/maps/api/js?${new URLSearchParams({ key, loading: 'async', callback: 'onGoogleMaps', language: 'ko', region: 'KR' })}` }));
  });
  return google.maps.importLibrary('maps');
}

function make({ Map, OverlayView }: google.maps.MapsLibrary, slot: HTMLElement) {
  const el = document.createElement('div'), pane = Object.assign(document.createElement('div'), { className: 'pins' }), overlay = new OverlayView();
  let tiles = false, drawn: View | undefined, calm = true;
  const ready = () => { if (tiles && drawn && view !== null && el.isConnected) show(drawn); };
  slot.append(el);
  // 두 손가락으로 움직이게 해서, 화면을 내리다가 지도에 걸리지 않아요.
  const map = new Map(el, { disableDefaultUI: true, zoomControl: true, gestureHandling: 'cooperative', clickableIcons: false, styles: CALM });
  map.addListener('tilesloaded', () => { if (!tiles) { tiles = true; ready(); } });
  map.addListener('zoom_changed', () => { if (calm !== map.getZoom()! < CLOSE) { calm = !calm; map.setOptions({ styles: calm ? CALM : [] }); } });
  overlay.onAdd = () => { overlay.getPanes()!.overlayMouseTarget.append(pane); };
  overlay.onRemove = () => {};
  overlay.draw = () => {
    const projection = overlay.getProjection(), here = map.getCenter()!, a = projection.fromLatLngToDivPixel(here)!, b = projection.fromLatLngToContainerPixel(here)!, [left, top] = [a.x - b.x, a.y - b.y];
    drawn = { pane, put: ([lat, lng]) => { const at = projection.fromLatLngToDivPixel({ lat, lng })!; return [at.x, at.y]; }, screen: [left, top, left + el.clientWidth, top + el.clientHeight] };
    ready();
  };
  overlay.setMap(map);
  return { el, map, ready };
}

/** 지도 자리가 보이는데도 10초 동안 지도가 안 나오면 그만 기다려요. 화면 밖이나 다른 탭에 가려진 지도는 구글이 그리지 않을 수 있어서 세지 않아요. */
function wait(slot: HTMLElement, left = 10) {
  setTimeout(() => {
    if (view !== undefined || !slot.isConnected) return;
    const { top, bottom } = slot.getBoundingClientRect(), seen = !document.hidden && bottom > 0 && top < innerHeight;
    if (seen && left === 1) fail(); else wait(slot, seen ? left - 1 : left);
  }, 1000);
}

/** slot에 구글 지도를 띄우고 spots가 모두 보이게 맞춰요. 지도를 만들 때마다 한 번 쓴 것으로 세여서(한 달 1만 번까지 무료), 한번 만든 지도를 돌려써요. */
export async function openGoogle(keyUrl: string, slot: HTMLElement, spots: Spot[]) {
  wait(slot);
  try {
    const maps = await (library ??= load(keyUrl));
    if (view === null || !slot.isConnected) return;
    made ??= make(maps, slot);
    if (made.el.parentNode !== slot) slot.append(made.el);
    const [lats, lngs] = [0, 1].map((n) => spots.map((s) => s[n]));
    made.map.fitBounds({ south: Math.min(...lats), north: Math.max(...lats), west: Math.min(...lngs), east: Math.max(...lngs) }, GAP);
    made.ready();
  } catch { fail(); }
}
/** 지도가 있던 화면을 떠났어요. 다음에 열 때는 다시 기다려요. */
export const closeGoogle = () => { if (view) show(undefined); };
