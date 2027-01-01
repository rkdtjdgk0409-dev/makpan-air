import type { Spot } from '../shared/stays.ts';
import { frame, pixel, type Box, type XY } from './map.ts';

/** 구글 지도에서 핀을 둘 자리. pane에 넣은 것은 지도를 움직이면 함께 움직여요. put은 그 안에서 놓일 자리를, screen은 그 안에서 지금 보이는 곳을 알려 줘요. still은 그림 한 장뿐이라 움직일 수 없는 지도예요. */
export interface View { pane: HTMLElement; put: (at: Spot) => XY; screen: Box; still: boolean }

/** 기다리는 동안은 undefined예요. late는 구글이 4초 넘게 안 오거나 막힌 것(늦게라도 오면 보여 줘요), off는 키가 없거나 구글이 거절한 것(앱을 다시 열 때까지 그대로 둬요)이에요. */
let view: View | 'late' | 'off' | undefined, tell = () => {};
export const shown = () => view;
export const watch = (f: () => void) => { tell = f; return () => { tell = () => {}; }; };
const show = (next: typeof view) => { view = next; tell(); };

let library: Promise<google.maps.MapsLibrary> | undefined, came = false, made: ReturnType<typeof make> | undefined;
const off = () => { made?.el.remove(); show('off'); };

/** 가게 이름까지 다 나오면 핀과 명소 이름을 읽기 어려워서, 이 단계보다 멀리서 볼 때는 구글의 장소 이름을 숨겨요. 명소를 따로 적어 두지 않은 도시에서는 구글이 아는 명소의 이름만 남겨요. */
const CLOSE = 15, label = (featureType: string, visibility: 'on' | 'off') => ({ featureType, elementType: 'labels', stylers: [{ visibility }] });
const CALM = [label('poi', 'off'), label('transit', 'off')], SIGHTS = [label('poi', 'off'), label('poi.attraction', 'on'), label('transit', 'off')];

let asked: Promise<string> | undefined;
const keyAt = (url: string) => asked ??= fetch(url).then((r) => r.json()).then(({ key }) => { if (!key) off(); return key; });
/** 키가 있는지만 먼저 봐요. 없으면 지도 자리를 비워 두고 기다리지 않게 바로 알려요. */
export const findKey = (url: string) => { keyAt(url).catch(() => { asked = undefined; }); };

/** 구글 지도 프로그램을 받아요. */
async function load(keyUrl: string) {
  const key = await keyAt(keyUrl);
  if (!key) throw new Error('구글 지도 키가 없어요');
  // 키가 틀리거나 하루 한도를 넘으면 구글이 지도 자리에 오류 상자를 띄워요. 한도를 넘은 것은 gm_authFailure로 알려 준다는 말이 없어서, 콘솔에 남기는 오류도 봐요.
  const { error } = console;
  if (window.gm_authFailure !== off) console.error = (...l) => { error(...l); if (/^Google Maps (JavaScript )?API error/.test(String(l[0]))) off(); };
  window.gm_authFailure = off;
  await new Promise<void>((done, stop) => {
    window.onGoogleMaps = done;
    document.head.append(Object.assign(document.createElement('script'), { onerror: stop, src: `https://maps.googleapis.com/maps/api/js?${new URLSearchParams({ key, loading: 'async', callback: 'onGoogleMaps', language: 'ko', region: 'KR' })}` }));
  });
  return google.maps.importLibrary('maps');
}

/** 그림 조각이 안 오는 브라우저예요. 광고 차단이 구글의 기록 파일(log.js)이나 물음 하나만 막아도 구글은 알리지 않고 조각을 하나도 안 받아요. 그래도 먼저 깔아 주는 움직이지 않는 그림은 오는데, 장소 이름을 숨기면 안 깔아 줘요(3.67에서 확인). */
let bare = false;

function make({ Map, OverlayView }: google.maps.MapsLibrary, slot: HTMLElement, quiet: google.maps.MapTypeStyle[]) {
  const el = document.createElement('div'), pane = Object.assign(document.createElement('div'), { className: 'pins' }), overlay = new OverlayView();
  let tiles = false, over = false, drawn: View | undefined, aim: ReturnType<typeof frame>, far = true, timer: ReturnType<typeof setTimeout> | undefined;
  slot.append(el);
  // 두 손가락으로 움직이게 해서, 화면을 내리다가 지도에 걸리지 않아요. 한 장뿐인 그림은 끌면 빈 곳이 나와서 못 움직이게 해요.
  const hand = () => ({ gestureHandling: bare ? 'none' : 'cooperative', zoomControl: !bare }), names = () => ({ styles: far && !bare ? quiet : [] });
  const map = new Map(el, { disableDefaultUI: true, clickableIcons: false, ...hand(), ...names() });
  const has = (src: string) => [...el.querySelectorAll<HTMLImageElement>(`img[src*="${src}"]`)].some((i) => i.naturalWidth);
  const alive = () => tiles || has('/maps/vt'), fine = () => alive() && over;
  /** 구글은 조각이 다 왔을 때만 알려 줘서(tilesloaded), 보여 줄 그림이 하나라도 왔는지는 직접 살펴봐요. */
  const look = () => {
    clearTimeout(timer);
    if (view === 'off' || !el.isConnected) return;
    if (fine()) hold(false); else timer = setTimeout(look, view === drawn ? 1000 : 250);
    // 조각이 모두 막히면 구글은 먼저 깔아 준 그림까지 걷어 가요.
    if (!(alive() || has('GetMapImage'))) { if (drawn && view === drawn) show('late'); return; }
    // 핀 자리를 알려 주는 프로그램(overlay.js)이 막히면, 멈춰 둔 지도에 우리가 셈한 자리로 놓아요.
    if (!drawn && bare) { el.append(pane); drawn = { pane, put: pixel(aim, el.clientWidth, el.clientHeight), screen: [0, 0, el.clientWidth, el.clientHeight], still: bare }; }
    if (!drawn) return;
    if (drawn.still !== bare) drawn = { ...drawn, still: bare };
    if (view !== drawn) show(drawn);
  };
  const place = (next: typeof aim) => { aim = next; if (!over) drawn = undefined; map.setOptions(next); look(); };
  const hold = (on: boolean) => { if (bare === on) return; bare = on; map.setOptions({ ...hand(), ...names() }); look(); };
  // 조각이 모두 막혀도 다 왔다고 알려 줘서, 정말 온 그림이 있는지 봐요. 조각 대신 캔버스에 그리기도 해요.
  map.addListener('tilesloaded', () => { tiles = alive() || !!el.querySelector('canvas'); look(); });
  map.addListener('zoom_changed', () => { if (far !== map.getZoom()! < CLOSE) { far = !far; map.setOptions(names()); } });
  overlay.onAdd = () => { overlay.getPanes()!.overlayMouseTarget.append(pane); };
  overlay.onRemove = () => {};
  overlay.draw = () => {
    over = true;
    const projection = overlay.getProjection(), here = map.getCenter()!, a = projection.fromLatLngToDivPixel(here)!, b = projection.fromLatLngToContainerPixel(here)!, [left, top] = [a.x - b.x, a.y - b.y];
    drawn = { pane, put: ([lat, lng]) => { const at = projection.fromLatLngToDivPixel({ lat, lng })!; return [at.x, at.y]; }, screen: [left, top, left + el.clientWidth, top + el.clientHeight], still: bare };
    look();
  };
  overlay.setMap(map);
  /** 먼저 깔아 주는 그림은 지도마다 처음 자리의 한 장뿐이에요. 그 그림만 있는 지도는 자리를 옮겨 쓸 수 없어요. */
  const spent = () => !alive() && !names().styles.length;
  return { el, fine, place, hold, spent, hush: (next: typeof quiet) => { if (next !== quiet) { quiet = next; map.setOptions(names()); } } };
}

/** 지도 자리가 보인 지 left초가 되도록 need가 그대로면 then을 불러요. 화면 밖이나 다른 탭에 가려진 지도는 구글이 그리지 않을 수 있어서 세지 않아요. */
function wait(slot: HTMLElement, need: () => boolean, then: () => void, left: number) {
  setTimeout(() => {
    if (!need() || !slot.isConnected) return;
    const { top, bottom } = slot.getBoundingClientRect(), seen = !document.hidden && bottom > 0 && top < innerHeight;
    if (seen && left === 1) then(); else wait(slot, need, then, seen ? left - 1 : left);
  }, 1000);
}

/** slot에 구글 지도를 띄우고 spots가 모두 보이게 맞춰요. spots가 비어 있으면 구글 지도 프로그램만 미리 받아요. named는 명소의 이름을 우리가 적는 도시예요. 지도를 만들 때마다 한 번 쓴 것으로 세여서(한 달 1만 번까지 무료), 한번 만든 지도를 돌려써요. */
export async function openGoogle(keyUrl: string, slot: HTMLElement, spots: Spot[], named = true) {
  // 숙소 자리를 기다리는 동안은 구글이 늦은 것이 아니에요.
  wait(slot, () => view === undefined && (!came || spots.length > 0), () => show('late'), 4);
  try {
    const maps = await (library ??= load(keyUrl).catch((e) => { library = asked = undefined; throw e; }));
    came = true;
    if (view === 'off' || !slot.isConnected || !spots.length) return;
    const quiet = named ? CALM : SIGHTS;
    if (made?.spent()) { made.el.remove(); made = undefined; if (typeof view === 'object') show(undefined); }
    const here = made ??= make(maps, slot, quiet);
    here.hush(quiet);
    if (here.el.parentNode !== slot) slot.append(here.el);
    here.place(frame(spots, slot.clientWidth, slot.clientHeight));
    wait(slot, () => here === made && !here.fine(), () => here.hold(true), 2);
  } catch { if (view !== 'off' && slot.isConnected) show('late'); }
}
/** 지도가 있던 화면을 떠났어요. 다음에 열 때는 다시 기다려요. 구글에 한 번도 닿지 못했으면 늦은 채로 둬서, 다음 표부터는 기다리지 않아요. */
export const closeGoogle = () => { if (came && view && view !== 'off') show(undefined); };
