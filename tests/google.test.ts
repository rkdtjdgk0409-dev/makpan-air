import test from 'node:test';
import assert from 'node:assert/strict';
import type { Spot } from '../shared/stays.ts';
import { frame } from '../src/map.ts';

/** 구글을 흉내 낸 지도. 만든 횟수와 맞춘 자리를 세고, 그리기와 그림 도착을 손으로 일으켜요. */
function pretend(key: string) {
  const scripts: string[] = [], fits: object[] = [], maps: { emit: (name: string) => void; zoom: number; hides: string[] }[] = [], logs: unknown[][] = [];
  class El {
    parentNode?: El; kids: El[] = []; src = ''; top = false; clientWidth = 350; clientHeight = 300; y = 400;
    getBoundingClientRect() { return { top: this.y, bottom: this.y + 300 }; }
    get isConnected(): boolean { return this.top || !!this.parentNode?.isConnected; }
    append(k: El) { k.remove(); this.kids.push(k); k.parentNode = this; if (k.src) { scripts.push(k.src); queueMicrotask(() => (globalThis as any)[new URL(k.src).searchParams.get('callback')!]()); } }
    remove() { if (this.parentNode) this.parentNode.kids = this.parentNode.kids.filter((k) => k !== this); this.parentNode = undefined; }
  }
  class Map {
    on: Record<string, (() => void)[]> = {}; el: El; zoom = 13; hides: string[] = [];
    constructor(el: El, options: google.maps.MapOptions) { this.el = el; this.setOptions(options); maps.push(this); }
    addListener(name: string, f: () => void) { (this.on[name] ??= []).push(f); return { remove: () => { this.on[name] = this.on[name].filter((g) => g !== f); } }; }
    emit(name: string) { for (const f of this.on[name] ?? []) f(); }
    getCenter() { return { lat: 16, lng: 108 }; }
    getZoom() { return this.zoom; }
    setOptions({ styles, center, zoom }: google.maps.MapOptions) { if (center) fits.push({ center, zoom }); if (styles) this.hides.push(styles.map((s) => `${s.featureType} ${s.elementType}`).join()); }
  }
  class OverlayView {
    onAdd() {} draw() {}
    getPanes() { return { overlayMouseTarget: new El() }; }
    getProjection() { return { fromLatLngToDivPixel: ({ lat, lng }: { lat: number; lng: number }) => ({ x: lng * 10, y: -lat * 10 }), fromLatLngToContainerPixel: () => ({ x: 175, y: 150 }) }; }
    setMap(map: Map) { map.on.draw = [() => this.draw()]; this.onAdd(); }
  }
  const slot = () => Object.assign(new El(), { top: true });
  Object.assign(globalThis, {
    window: globalThis, innerHeight: 800, fetch: async () => Response.json({ key }), document: { hidden: false, createElement: () => new El(), head: slot() },
    google: { maps: { importLibrary: async () => ({ Map, OverlayView }) } }, console: { ...console, error: (...l: unknown[]) => logs.push(l) },
  });
  return { scripts, fits, maps, logs, slot: () => slot() as unknown as HTMLElement & { kids: unknown[]; top: boolean; y: number } };
}
/** 지도는 화면에 하나뿐이라, 시험마다 새로 불러와요. */
let n = 0;
const fresh = () => import(`../src/google.ts?${n++}`) as Promise<typeof import('../src/google.ts')>;
const real = { ...globalThis.console }, spots: Spot[] = [[16.03, 108.23], [16.07, 108.2], [16.05, 108.25]];
/** 타이머 안에서 다시 건 타이머까지 돌게, 1초씩 보내요. */
const pass = (seconds: number) => { for (let i = 0; i < seconds; i++) test.mock.timers.tick(1000); };
test.beforeEach(() => { test.mock.timers.enable({ apis: ['setTimeout'] }); });
test.afterEach(() => { test.mock.timers.reset(); Object.assign(globalThis, { console: real }); });

test('키가 없으면 구글에 아무것도 묻지 않고 그림 지도로 바꾼다', async () => {
  const { scripts, maps, slot } = pretend(''), g = await fresh();
  assert.equal(g.shown(), undefined);
  await g.openGoogle('/map-key.json', slot(), spots);
  assert.deepEqual([scripts, maps, g.shown()], [[], [], null]);
});
test('구글이 10초 안에 지도를 못 보여 주면 그림 지도로 바꾸고, 늦게 와도 바꾸지 않는다', async () => {
  const { maps, slot } = pretend('열쇠'), g = await fresh();
  await g.openGoogle('/map-key.json', slot(), spots);
  maps[0].emit('draw');
  pass(9);
  assert.equal(g.shown(), undefined);
  pass(1);
  assert.equal(g.shown(), null);
  maps[0].emit('tilesloaded');
  assert.equal(g.shown(), null);
});
test('지도가 화면 밖에 있거나 다른 탭을 보는 동안은 기다린 시간에 넣지 않는다', async () => {
  const { slot } = pretend('열쇠'), g = await fresh(), box = slot();
  await g.openGoogle('/map-key.json', box, spots);
  for (const [hide, back] of [[() => { box.y = 900; }, () => { box.y = 400; }], [() => { box.y = -400; }, () => { box.y = 0; }], [() => { (document as any).hidden = true; }, () => { (document as any).hidden = false; }]]) {
    hide();
    pass(20);
    assert.equal(g.shown(), undefined);
    back();
  }
  pass(10);
  assert.equal(g.shown(), null);
});
test('지도가 나온 뒤나 화면을 떠난 뒤에는 기다린 시간을 따지지 않는다', async () => {
  const { maps, slot } = pretend('열쇠'), g = await fresh(), box = slot();
  await g.openGoogle('/map-key.json', box, spots);
  box.top = false;
  g.closeGoogle();
  pass(20);
  assert.equal(g.shown(), undefined);
  await g.openGoogle('/map-key.json', slot(), spots);
  maps[0].emit('draw'); maps[0].emit('tilesloaded');
  pass(20);
  assert.ok(g.shown());
});
test('지도 그림이 도착한 뒤에 구글 지도를 보여 주고, 숙소와 공항, 명소를 모두 담는다', async () => {
  const { scripts, fits, maps, slot } = pretend('열쇠'), g = await fresh(), told: unknown[] = [];
  g.watch(() => told.push(g.shown()));
  await g.openGoogle('/map-key.json', slot(), spots);
  const url = new URL(scripts[0]);
  assert.equal(url.origin + url.pathname, 'https://maps.googleapis.com/maps/api/js');
  assert.deepEqual(['key', 'loading', 'language'].map((k) => url.searchParams.get(k)), ['열쇠', 'async', 'ko']);
  assert.deepEqual(fits, [frame(spots, 350, 300)]);
  maps[0].emit('draw');
  assert.equal(g.shown(), undefined);
  maps[0].emit('tilesloaded');
  assert.deepEqual(g.shown()!.put([1, 2]), [20, -10]);
  // 지도를 옮기면 핀을 둘 자리의 좌표와 화면의 좌표가 어긋나서, 지금 보이는 곳도 함께 알려 줘요.
  assert.deepEqual(g.shown()!.screen, [905, -310, 1255, -10]);
  // 확대하면 자리가 바뀌니 다시 그리게 알려요.
  const before = g.shown();
  maps[0].emit('draw');
  assert.notEqual(g.shown(), before);
  assert.equal(told.length, 2);
});
test('다른 표로 옮겨 가도 지도를 새로 만들지 않는다', async () => {
  const { scripts, fits, maps, slot } = pretend('열쇠'), g = await fresh(), first = slot(), second = slot();
  await g.openGoogle('/map-key.json', first, spots);
  maps[0].emit('draw'); maps[0].emit('tilesloaded');
  g.closeGoogle();
  assert.equal(g.shown(), undefined);
  await g.openGoogle('/map-key.json', second, [spots[0], spots[1]]);
  assert.ok(g.shown());
  assert.deepEqual([scripts.length, maps.length, fits.length, first.kids.length, second.kids.length], [1, 1, 2, 0, 1]);
});
test('멀리서 볼 때는 구글의 장소 이름을 숨기고, 가까이 확대하면 보여 준다', async () => {
  const { maps, slot } = pretend('열쇠'), g = await fresh();
  await g.openGoogle('/map-key.json', slot(), spots);
  for (const zoom of [14, 15, 17, 14, 12]) { maps[0].zoom = zoom; maps[0].emit('zoom_changed'); }
  assert.deepEqual(maps[0].hides, ['poi labels,transit labels', '', 'poi labels,transit labels']);
});
test('명소를 따로 적어 두지 않은 도시에서는 구글이 아는 명소의 이름을 보여 준다', async () => {
  const { maps, slot } = pretend('열쇠'), g = await fresh();
  await g.openGoogle('/map-key.json', slot(), spots, false);
  g.closeGoogle();
  // 만들어 둔 지도를 돌려쓸 때도 그 도시에 맞춰요.
  await g.openGoogle('/map-key.json', slot(), spots, true);
  await g.openGoogle('/map-key.json', slot(), spots, false);
  const some = 'poi labels,poi.attraction labels,transit labels';
  assert.deepEqual(maps[0].hides, [some, 'poi labels,transit labels', some]);
});
test('키가 없는 것은 지도까지 내려가기 전에 알 수 있고, 키는 한 번만 받는다', async () => {
  const { slot } = pretend(''), g = await fresh(), real = globalThis.fetch;
  let n = 0;
  globalThis.fetch = ((...a: Parameters<typeof fetch>) => { n++; return real(...a); }) as typeof fetch;
  g.findKey('/map-key.json');
  await g.openGoogle('/map-key.json', slot(), spots);
  assert.deepEqual([g.shown(), n], [null, 1]);
});
test('구글을 기다리는 사이에 화면을 떠나면 지도를 만들지 않는다', async () => {
  const { maps, slot } = pretend('열쇠'), g = await fresh(), gone = slot(), wait = g.openGoogle('/map-key.json', gone, spots);
  gone.top = false;
  await wait;
  assert.equal(maps.length, 0);
});
test('키가 틀렸거나 하루 한도를 넘으면 구글의 오류 상자 대신 그림 지도로 돌아가고, 다시 묻지 않는다', async () => {
  for (const stop of [() => (globalThis as any).gm_authFailure(), () => console.error('Google Maps JavaScript API error: OverQuotaMapError\nhttps://developers.google.com/maps/'), () => console.error('Google Maps API error: OverQuotaMapError')]) {
    const { maps, logs, slot } = pretend('열쇠'), g = await fresh(), box = slot();
    await g.openGoogle('/map-key.json', box, spots);
    maps[0].emit('draw'); maps[0].emit('tilesloaded');
    console.error('다른 오류');
    assert.ok(g.shown());
    stop();
    assert.deepEqual([g.shown(), box.kids.length], [null, 0]);
    maps[0].emit('draw');
    await g.openGoogle('/map-key.json', slot(), spots);
    assert.deepEqual([g.shown(), maps.length], [null, 1]);
    // 남의 오류를 숨기지 않아요.
    assert.deepEqual(logs[0], ['다른 오류']);
  }
});
