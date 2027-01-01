import test from 'node:test';
import assert from 'node:assert/strict';
import type { Spot } from '../shared/stays.ts';
import { frame } from '../src/map.ts';

/** 구글을 흉내 낸 지도. 만든 횟수와 맞춘 자리를 세고, 그리기와 그림 도착을 손으로 일으켜요. */
function pretend(key: string, net: { blocked?: boolean; hang?: boolean } = {}) {
  const scripts: string[] = [], fits: object[] = [], maps: Map[] = [], logs: unknown[][] = [];
  class El {
    pictures: { src: string; naturalWidth: number }[] = []; onerror?: () => void;
    parentNode?: El; kids: El[] = []; src = ''; top = false; clientWidth = 350; clientHeight = 300; y = 400;
    getBoundingClientRect() { return { top: this.y, bottom: this.y + 300 }; }
    get isConnected(): boolean { return this.top || !!this.parentNode?.isConnected; }
    append(k: El) { k.remove(); this.kids.push(k); k.parentNode = this; if (k.src) { scripts.push(k.src); if (!net.hang) queueMicrotask(() => net.blocked ? k.onerror!() : (globalThis as any)[new URL(k.src).searchParams.get('callback')!]()); } }
    /** 구글이 지도에 붙인 그림 */
    querySelector(name: string) { return this.pictures.find((p) => p.src === name) ?? null; }
    querySelectorAll(query: string) { return this.pictures.filter((p) => p.src.includes(query.match(/"(.+)"/)![1])); }
    remove() { if (this.parentNode) this.parentNode.kids = this.parentNode.kids.filter((k) => k !== this); this.parentNode = undefined; }
  }
  class Map {
    on: Record<string, (() => void)[]> = {}; el: El; zoom = 13; hides: string[] = []; gesture?: string | null; buttons?: boolean | null;
    constructor(el: El, options: google.maps.MapOptions) { this.el = el; this.setOptions(options); maps.push(this); }
    addListener(name: string, f: () => void) { (this.on[name] ??= []).push(f); return { remove: () => { this.on[name] = this.on[name].filter((g) => g !== f); } }; }
    emit(name: string) { for (const f of this.on[name] ?? []) f(); }
    getCenter() { return { lat: 16, lng: 108 }; }
    getZoom() { return this.zoom; }
    setOptions({ styles, center, zoom, gestureHandling, zoomControl }: google.maps.MapOptions) {
      if (gestureHandling) this.gesture = gestureHandling;
      if (zoomControl !== undefined) this.buttons = zoomControl;
      if (center) fits.push({ center, zoom });
      if (styles) this.hides.push(styles.map((s) => `${s.featureType} ${s.elementType}`).join());
    }
    /** 그림 조각이 와요. 다 오기 전에는 구글이 알려 주지 않아요. */
    tile(naturalWidth = 256) { this.el.pictures.push({ src: 'https://maps.googleapis.com/maps/vt?pb=1', naturalWidth }); }
    /** 그림 조각이 다 와요. */
    load() { this.tile(); this.emit('tilesloaded'); }
    /** 구글이 그림 조각보다 먼저 깔아 주는 움직이지 않는 그림. 장소 이름을 숨긴 지도에는 깔아 주지 않고, 자리를 옮겨도 처음 자리의 그림 한 장뿐이에요(3.67에서 확인). */
    lay() { if (!this.hides.at(-1) && !this.el.pictures.length) this.el.pictures.push({ src: 'https://maps.googleapis.com/maps/api/js/StaticMapService.GetMapImage?1m2', naturalWidth: 350 }); }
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

test('키가 없으면 구글에 아무것도 묻지 않고, 다음 표에서도 기다리지 않는다', async () => {
  const { scripts, maps, slot } = pretend(''), g = await fresh();
  assert.equal(g.shown(), undefined);
  await g.openGoogle('/map-key.json', slot(), spots);
  g.closeGoogle();
  assert.deepEqual([scripts, maps, g.shown()], [[], [], 'off']);
});
test('구글이 4초 안에 지도를 못 보여 주면 늦는다고 알리고, 늦게라도 오면 보여 준다', async () => {
  const { maps, slot } = pretend('열쇠'), g = await fresh();
  await g.openGoogle('/map-key.json', slot(), spots);
  pass(3);
  assert.equal(g.shown(), undefined);
  pass(1);
  assert.equal(g.shown(), 'late');
  maps[0].emit('draw');
  assert.equal(g.shown(), 'late');
  maps[0].tile();
  pass(1);
  assert.ok((g.shown() as any).put);
});
test('숙소 자리가 오기 전에도 구글 지도를 미리 받아 두고, 자리를 기다리는 동안은 구글이 늦는다고 하지 않는다', async () => {
  const { scripts, maps, slot } = pretend('열쇠'), g = await fresh(), box = slot();
  await g.openGoogle('/map-key.json', box, []);
  assert.deepEqual([scripts.length, maps.length], [1, 0]);
  pass(30);
  assert.equal(g.shown(), undefined);
  await g.openGoogle('/map-key.json', box, spots);
  maps[0].emit('draw'); maps[0].load();
  assert.ok((g.shown() as any).put);
});
test('구글에 닿지 않는 곳에서는 숙소 자리가 오기 전에도 늦는다고 알리고, 다음 표부터 기다리지 않다가, 오면 보여 준다', async () => {
  const { scripts, maps, slot } = pretend('열쇠', { hang: true }), g = await fresh(), first = slot(), turn = () => new Promise(setImmediate);
  g.openGoogle('/map-key.json', first, []);
  await turn();
  pass(3);
  assert.equal(g.shown(), undefined);
  pass(1);
  assert.equal(g.shown(), 'late');
  first.top = false;
  g.closeGoogle();
  assert.equal(g.shown(), 'late');
  g.openGoogle('/map-key.json', slot(), spots);
  await turn();
  (globalThis as any).onGoogleMaps();
  await turn();
  maps[0].emit('draw'); maps[0].load();
  assert.ok((g.shown() as any).put);
  assert.deepEqual([scripts.length, maps.length], [1, 1]);
});
test('구글 지도 프로그램은 왔는데 그림이 늦었던 지도는, 다음 표에서 처음부터 다시 기다린다', async () => {
  const { maps, slot } = pretend('열쇠'), g = await fresh(), first = slot();
  await g.openGoogle('/map-key.json', first, spots);
  pass(4);
  assert.equal(g.shown(), 'late');
  first.top = false;
  g.closeGoogle();
  assert.equal(g.shown(), undefined);
  await g.openGoogle('/map-key.json', slot(), spots);
  pass(3);
  assert.equal(g.shown(), undefined);
  maps.at(-1)!.emit('draw'); maps.at(-1)!.load();
  assert.ok((g.shown() as any).put);
});
test('구글 지도 프로그램을 받지 못하면 바로 알리고, 다음 표에서 다시 받는다', async () => {
  const net = { blocked: true }, { scripts, maps, slot } = pretend('열쇠', net), g = await fresh(), first = slot();
  await g.openGoogle('/map-key.json', first, spots);
  assert.equal(g.shown(), 'late');
  first.top = false;
  g.closeGoogle();
  net.blocked = false;
  await g.openGoogle('/map-key.json', slot(), spots);
  maps[0].emit('draw'); maps[0].load();
  assert.ok((g.shown() as any).put);
  assert.equal(scripts.length, 2);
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
  pass(4);
  assert.equal(g.shown(), 'late');
});
test('화면을 떠난 뒤에는 기다린 시간을 따지지 않는다', async () => {
  const { slot } = pretend('열쇠'), g = await fresh(), box = slot();
  await g.openGoogle('/map-key.json', box, spots);
  box.top = false;
  g.closeGoogle();
  pass(20);
  assert.equal(g.shown(), undefined);
});
test('그림 조각이 하나라도 오면 구글 지도를 보여 주고, 숙소와 공항, 명소를 모두 담는다', async () => {
  const { scripts, fits, maps, slot } = pretend('열쇠'), g = await fresh(), told: unknown[] = [];
  g.watch(() => told.push(g.shown()));
  await g.openGoogle('/map-key.json', slot(), spots);
  const url = new URL(scripts[0]);
  assert.equal(url.origin + url.pathname, 'https://maps.googleapis.com/maps/api/js');
  assert.deepEqual(['key', 'loading', 'language'].map((k) => url.searchParams.get(k)), ['열쇠', 'async', 'ko']);
  assert.deepEqual(fits, [frame(spots, 350, 300)]);
  assert.equal(g.shown(), undefined);
  maps[0].emit('draw');
  maps[0].tile(0);
  pass(1);
  assert.equal(g.shown(), undefined);
  maps[0].tile();
  test.mock.timers.tick(250);
  const view = g.shown() as Extract<ReturnType<typeof g.shown>, object>;
  assert.deepEqual(view.put([1, 2]), [20, -10]);
  // 지도를 옮기면 핀을 둘 자리의 좌표와 화면의 좌표가 어긋나서, 지금 보이는 곳도 함께 알려 줘요.
  assert.deepEqual(view.screen, [905, -310, 1255, -10]);
  // 확대하면 자리가 바뀌니 다시 그리게 알려요.
  maps[0].emit('draw');
  assert.notEqual(g.shown(), view);
  assert.equal(told.length, 2);
});
test('그림 조각이 2초 동안 하나도 안 오면 구글이 먼저 깔아 주는 그림을 움직이지 않는 지도로 보여 주고, 조각이 오면 다시 움직이게 한다', async () => {
  const { maps, slot } = pretend('열쇠'), g = await fresh(), look = () => { const v = g.shown() as any; return [v?.still, maps[0].gesture, maps[0].buttons, maps[0].hides.at(-1)]; };
  await g.openGoogle('/map-key.json', slot(), spots);
  maps[0].emit('draw'); maps[0].lay();
  pass(1);
  assert.deepEqual(look(), [undefined, 'cooperative', true, 'poi labels,transit labels']);
  pass(1); maps[0].lay(); pass(1);
  assert.deepEqual(look(), [true, 'none', false, '']);
  maps[0].tile(); pass(1);
  assert.deepEqual(look(), [false, 'cooperative', true, 'poi labels,transit labels']);
});
test('움직이지 않는 지도를 보여 주는 동안 화면을 다시 그리지 않는다', async () => {
  const { maps, slot } = pretend('열쇠'), g = await fresh();
  await g.openGoogle('/map-key.json', slot(), spots);
  maps[0].emit('draw'); pass(2); maps[0].lay(); pass(1);
  let told = 0;
  g.watch(() => told++);
  pass(30);
  assert.deepEqual([(g.shown() as any).still, told], [true, 0]);
});
test('그림 조각이 하나라도 왔으면 나머지가 늦어도 움직이는 지도다', async () => {
  const { maps, slot } = pretend('열쇠'), g = await fresh();
  await g.openGoogle('/map-key.json', slot(), spots);
  maps[0].emit('draw');
  maps[0].tile(0); maps[0].tile();
  pass(20);
  assert.deepEqual([(g.shown() as any).still, maps[0].gesture, maps[0].hides], [false, 'cooperative', ['poi labels,transit labels']]);
});
test('그림 조각이 안 오는 브라우저에서는 다음 표부터 기다리지 않고, 새 자리의 그림을 받은 지도를 보여 준다', async () => {
  const { scripts, maps, slot } = pretend('열쇠'), g = await fresh(), first = slot(), second = slot();
  await g.openGoogle('/map-key.json', first, spots);
  maps[0].emit('draw'); pass(2); maps[0].lay(); pass(1);
  first.top = false;
  g.closeGoogle();
  await g.openGoogle('/map-key.json', second, [spots[0], spots[1]]);
  assert.deepEqual([scripts.length, maps.length, second.kids.length, maps[1].gesture, maps[1].hides], [1, 2, 1, 'none', ['']]);
  maps[1].emit('draw');
  assert.equal(g.shown(), undefined);
  maps[1].lay(); test.mock.timers.tick(250);
  assert.equal((g.shown() as any).still, true);
  // 숙소 자리가 뒤늦게 더 와도 옛 자리의 그림 위에 핀을 놓지 않아요.
  await g.openGoogle('/map-key.json', second, spots);
  maps[2].emit('draw');
  assert.deepEqual([g.shown(), second.kids.length], [undefined, 1]);
  maps[2].lay(); test.mock.timers.tick(250);
  assert.equal((g.shown() as any).still, true);
});
test('그림 조각이 모두 막혀도 구글은 다 왔다고 알려서, 온 그림이 없으면 지도를 보여 주지 않는다', async () => {
  const { maps, slot } = pretend('열쇠'), g = await fresh();
  await g.openGoogle('/map-key.json', slot(), spots);
  maps[0].emit('draw'); maps[0].emit('tilesloaded');
  pass(3);
  assert.equal(g.shown(), undefined);
  pass(1);
  assert.equal(g.shown(), 'late');
});
test('구글이 먼저 깔아 준 그림을 걷어 갔는데 온 조각이 없으면, 빈 지도를 두지 않고 늦는다고 알린다', async () => {
  const { maps, slot } = pretend('열쇠'), g = await fresh();
  await g.openGoogle('/map-key.json', slot(), spots);
  maps[0].zoom = 15; maps[0].emit('zoom_changed'); maps[0].lay(); maps[0].emit('draw');
  assert.ok((g.shown() as any).put);
  maps[0].el.pictures = []; maps[0].tile(0); maps[0].emit('tilesloaded');
  assert.equal(g.shown(), 'late');
  maps[0].tile();
  pass(1);
  assert.ok((g.shown() as any).put);
});
test('핀 자리를 알려 주는 구글 프로그램만 막히면, 지도를 멈춰 두고 우리가 셈한 자리에 핀을 놓는다', async () => {
  // 지도를 그리는 프로그램이 막히면 깔아 주는 그림만, 핀 자리를 알려 주는 프로그램이 막히면 조각은 다 와요.
  for (const come of ['lay', 'load'] as const) {
    const { maps, slot } = pretend('열쇠'), g = await fresh(), box = slot(), near = (spot: Spot, x: number, y: number) => { const [a, b] = (g.shown() as any).put(spot); assert.ok(Math.hypot(a - x, b - y) < .01, `${a} ${b}`); };
    await g.openGoogle('/map-key.json', box, spots);
    pass(1);
    if (come === 'load') maps[0].load();
    assert.equal(g.shown(), undefined);
    pass(1); maps[0][come](); pass(1);
    const { still, screen, pane } = g.shown() as any, { center: { lat, lng }, zoom } = frame(spots, 350, 300);
    assert.deepEqual([still, screen, pane.parentNode, maps[0].gesture], [true, [0, 0, 350, 300], maps[0].el, 'none']);
    near([lat, lng], 175, 150);
    near([lat, lng + 360 / 256 / 2 ** zoom * 10], 185, 150);
    // 숙소 자리가 더 오면 새로 맞춘 자리로 다시 셈해요.
    await g.openGoogle('/map-key.json', box, [spots[0]]);
    maps.at(-1)![come](); pass(1);
    near(spots[0], 146, 161.5);
    // 프로그램이 늦게라도 오면 구글이 알려 주는 자리에 놓고 다시 움직이게 해요.
    maps.at(-1)!.emit('draw'); maps.at(-1)!.load(); pass(1);
    assert.deepEqual([(g.shown() as any).still, (g.shown() as any).put([1, 2]), maps.at(-1)!.gesture], [false, [20, -10], 'cooperative']);
  }
});
test('구글이 그림 조각 대신 캔버스에 그리는 지도도 움직이는 지도다', async () => {
  const { maps, slot } = pretend('열쇠'), g = await fresh();
  await g.openGoogle('/map-key.json', slot(), spots);
  maps[0].el.pictures.push({ src: 'canvas', naturalWidth: 0 });
  maps[0].emit('draw'); maps[0].emit('tilesloaded');
  pass(20);
  assert.equal((g.shown() as any).still, false);
});
test('다른 표로 옮겨 가도 지도를 새로 만들지 않는다', async () => {
  const { scripts, fits, maps, slot } = pretend('열쇠'), g = await fresh(), first = slot(), second = slot();
  await g.openGoogle('/map-key.json', first, spots);
  maps[0].emit('draw'); maps[0].load();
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
  maps[0].load();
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
  assert.deepEqual([g.shown(), n], ['off', 1]);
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
    maps[0].emit('draw'); maps[0].load();
    console.error('다른 오류');
    assert.ok(g.shown());
    stop();
    assert.deepEqual([g.shown(), box.kids.length], ['off', 0]);
    maps[0].emit('draw');
    g.closeGoogle();
    await g.openGoogle('/map-key.json', slot(), spots);
    assert.deepEqual([g.shown(), maps.length], ['off', 1]);
    // 남의 오류를 숨기지 않아요.
    assert.deepEqual(logs[0], ['다른 오류']);
  }
});
