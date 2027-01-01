import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { CITIES, cityOf } from '../shared/places.ts';
import { airportOf, distance, SIGHTS, type Place, type Spot } from '../shared/stays.ts';
import { arrange, cover, frame, inTown, layout, pixel, placeUrl, routeUrl, toChart, type Chart } from '../src/map.ts';

const chartOf = (city: string): Chart => JSON.parse(readFileSync(new URL(`../src/maps/${CITIES.find((c) => c.city === city)!.codes[0]}.json`, import.meta.url), 'utf8'));
const danang = chartOf('다낭'), airport = airportOf('DAD'), sights = SIGHTS.다낭;
/** 플로렌스, 반다, 만딜라 비치 */
const hotels: Spot[] = [[16.03514, 108.230485], [16.060662, 108.222519], [16.067727, 108.244933]];
/** 골든 로터스 세 곳. 200m 안에 모여 있어요. */
const near: Spot[] = [[16.049671, 108.245437], [16.051037, 108.247166], [16.052348, 108.246778]];
/** 한시장을 둘러싼 숙소들 */
const market: Spot[] = [[16.0666, 108.22482], [16.070752, 108.215335], [16.0654948, 108.2234941]];
const draw = (l = hotels, w = 350, h = 300) => layout(danang, w, h, l, airport, sights);
const apart = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
const crosses = (a: number[], b: number[]) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

test('그려 둔 지도 안에 공항과 명소가 있다', () => {
  for (const code of readdirSync(new URL('../src/maps/', import.meta.url)).map((f) => f.slice(0, 3))) {
    const city = cityOf(code), chart = chartOf(city);
    for (const p of [airportOf(code), ...SIGHTS[city]]) {
      const [x, y] = toChart(chart, p.at);
      assert.ok(x > 0 && y > 0 && x < chart.size[0] && y < chart.size[1], `${city} ${p.name}`);
    }
  }
});
test('지도에서 잰 거리는 실제 거리와 같다', () => {
  // 그림의 1은 5m예요.
  const [a, b] = [toChart(danang, airport.at), toChart(danang, hotels[2])], km = Math.hypot(a[0] - b[0], a[1] - b[1]) * 5 / 1000;
  assert.ok(Math.abs(km - distance(airport.at, hotels[2])) < 0.06, `${km}`);
});
test('좁은 휴대폰부터 넓은 화면까지 숙소와 공항, 시내 명소가 모두 들어가고, 먼 명소는 가장자리에서 방향을 알려 준다', () => {
  for (const [w, h] of [[280, 280], [350, 300], [620, 340]]) {
    const { view, pins, marks } = draw(hotels, w, h);
    for (const [x, y] of [...pins.map((p) => p.spot), ...[...pins, ...marks].map((p) => [p.x, p.y])]) assert.ok(x >= 10 && y >= 10 && x <= w - 10 && y <= h - 10, `${w} ${x} ${y}`);
    // 그림 밖은 바다처럼 보여서, 보여 주는 곳이 그림을 벗어나면 안 돼요.
    assert.ok(view[0] >= 0 && view[1] >= 0 && view[0] + view[2] <= danang.size[0] && view[1] + view[3] <= danang.size[1], `${w} ${view}`);
    assert.ok(Math.abs(view[2] / view[3] - w / h) < 1e-6);
    // 플로렌스는 만딜라보다 남쪽, 만딜라는 반다보다 동쪽, 공항은 모든 숙소보다 서쪽이에요.
    assert.ok(pins[0].y > pins[2].y && pins[2].x > pins[1].x && pins.every((p) => p.x > marks[0].x));
  }
  const { marks } = draw();
  assert.deepEqual(marks.map((m) => [m.place.name, m.turn !== undefined]), [['다낭공항', false], ['한시장', false], ['용다리', false], ['미케 비치', false], ['오행산', true], ['린응사', true]]);
  // 오행산은 오른쪽 아래, 린응사는 오른쪽 위예요.
  const [mountain, pagoda] = marks.slice(4).map((m) => m.turn!);
  assert.ok(mountain > 0 && mountain < 90 && pagoda < 0 && pagoda > -90, `${mountain} ${pagoda}`);
});
test('숙소가 서로 붙어 있어도 핀은 겹치지 않고, 실제 자리는 따로 남긴다', () => {
  const same: Spot[] = [near[0], near[0], near[0]];
  for (const l of [near, same, hotels]) for (const [i, a] of draw(l).pins.entries()) for (const b of draw(l).pins.slice(i + 1)) assert.ok(apart(a, b) >= 29, `${apart(a, b)}`);
  const [a, b] = draw(same).pins;
  assert.deepEqual(a.spot, b.spot);
  // 떨어져 있는 숙소의 핀은 제자리 바로 위에 꽂혀요.
  for (const p of draw().pins) assert.ok(p.x === p.spot[0] && p.y < p.spot[1]);
});
test('핀은 명소의 점을, 명소 이름은 핀과 다른 이름을 가리지 않는다', () => {
  for (const l of [hotels, near, market]) for (const [w, h] of [[280, 280], [350, 300], [620, 340]]) {
    const { pins, marks } = draw(l, w, h), boxes = marks.map((m) => m.box);
    for (const m of marks) for (const p of pins) assert.ok(apart(m, p) >= 17, `${w} ${m.place.name} ${apart(m, p)}`);
    for (const [i, a] of boxes.entries()) {
      const name = `${w} ${marks[i].place.name}`;
      assert.ok(a[0] >= 0 && a[1] >= 0 && a[2] <= w && a[3] <= h, `${name} ${a}`);
      for (const p of pins) assert.ok(!crosses(a, [p.x - 14, p.y - 14, p.x + 14, p.y + 14]), name);
      for (const [j, b] of boxes.entries()) assert.ok(i === j || !crosses(a, b), `${name} ${marks[j].place.name}`);
    }
  }
});
/** 구글 지도처럼 놓아 봐요. move는 지도를 옮긴 거리예요. */
function google(l: Spot[], w: number, h: number, zoom?: number, move = 0, port: Place = airport, seen = sights) {
  const world = ([lat, lng]: Spot) => [256 * (.5 + lng / 360), 128 * (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI)];
  const first = frame(inTown(l, port, seen), w, h), z = zoom ?? first.zoom, [x, y] = world([first.center.lat, first.center.lng]);
  const put = (at: Spot): [number, number] => { const p = world(at); return [(p[0] - x) * 2 ** z + w / 2 + move, (p[1] - y) * 2 ** z + h / 2]; };
  return { z, put, ...arrange(put, l, port, seen, [0, 0, w, h]) };
}
test('구글 지도 위에서는 먼 명소도 제자리에 두고, 지도를 옮겨도 이름이 핀과 다른 이름을 가리지 않는다', () => {
  for (const [zoom, move] of [[13, 0], [14, 0], [16, 0], [13, -700]]) for (const l of [hotels, near, market]) {
    const { put, pins, marks } = google(l, 350, 300, zoom, move), boxes = marks.map((m) => m.box);
    for (const [i, p] of [airport, ...sights].entries()) assert.deepEqual([marks[i].place, marks[i].x, marks[i].y, marks[i].turn], [p, ...put(p.at), undefined]);
    for (const [i, a] of boxes.entries()) {
      for (const p of pins) assert.ok(!crosses(a, [p.x - 14, p.y - 14, p.x + 14, p.y + 14]), `${zoom} ${marks[i].place.name}`);
      for (const [j, b] of boxes.entries()) assert.ok(i === j || !crosses(a, b), `${zoom} ${marks[i].place.name} ${marks[j].place.name}`);
    }
  }
});
test('구글 지도의 첫 화면에는 시내 명소의 이름까지 잘리지 않고 나온다', () => {
  for (const [w, h] of [[280, 300], [320, 300], [335, 300], [350, 301], [440, 360]]) for (const l of [hotels, near, market]) {
    const { z, pins, marks } = google(l, w, h);
    // 360px 휴대폰부터는 한 단계 더 가까이 보여요.
    if (w >= 320) assert.equal(z, 13, `${w}`);
    for (const { place, box: [left, top, right, bottom] } of marks.filter((m) => !m.place.far)) assert.ok(left >= 0 && top >= 0 && right <= w && bottom <= h, `${w} ${place.name}`);
    for (const p of pins) assert.ok(p.x >= 14 && p.y >= 14 && p.x <= w - 14 && p.y <= h - 14, `${w} ${p.x} ${p.y}`);
  }
});
test('공개 지도의 조각이 화면을 빈틈없이 덮고, 핀과 같은 자리에 놓인다', () => {
  // 조각의 번호는 OpenStreetMap 위키의 식으로 따로 셈했어요. 이곳은 15단계에서 가로 28717.4656번째, 세로 13014.9772번째예요.
  const osaka = { center: { lat: 34.6786, lng: 135.4995 }, zoom: 15 };
  for (const [w, h] of [[280, 300], [350, 301], [440, 360]]) {
    const l = cover(osaka, w, h), here = l.find((t) => t.src === 'https://tile.openstreetmap.org/15/28717/13014.png')!, [x, y] = pixel(osaka, w, h)([34.6786, 135.4995]);
    assert.ok(Math.hypot(here.x + .4656 * 256 - x, here.y + .9772 * 256 - y) < 1, `${w} ${here.x} ${here.y}`);
    for (const [n, size] of [['x', w], ['y', h]] as const) {
      const at = [...new Set(l.map((t) => t[n]))].sort((a, b) => a - b);
      assert.ok(at[0] <= 0 && at[0] > -256 && at.at(-1)! < size && at.at(-1)! + 256 >= size && at.every((v, i) => !i || v - at[i - 1] === 256), `${w} ${n} ${at}`);
    }
    assert.equal(new Set(l.map((t) => t.src)).size, l.length);
  }
});
const far = (code: string): Place => ({ ...airportOf(code), far: true }), osaka: Spot[] = [[34.67464, 135.50507], [34.675696, 135.497262], [34.68226, 135.49465]];
test('자리를 아는 숙소가 한 곳뿐이면 동네가 보일 만큼만 다가가고, 그 숙소가 화면 안에 있다', () => {
  // 숙소의 자리는 하나씩 도착해요. 구글 지도는 끝까지 다가가면 건물 하나도 안 보이는 빈 바탕이에요.
  const { z, pins: [pin] } = google([osaka[0]], 350, 301, undefined, 0, far('KIX'), []);
  assert.equal(z, 15);
  assert.ok(pin.x > 100 && pin.x < 250 && pin.y > 100 && pin.spot[1] < 200, `${pin.x} ${pin.y}`);
});
test('구글 지도의 첫 화면에서는 핀과 점, 이름이 확대 단추에 가리지 않고, 핀이 화면 끝에서 잘리지 않는다', () => {
  const cases: [name: string, l: Spot[], port: Place, seen: Place[]][] = [
    ['오사카', osaka, far('KIX'), []],
    ['방콕', [[13.7613, 100.4966], [13.721308, 100.733233], [13.7214, 100.7397]], airportOf('BKK'), []],
    ['괌', [[13.507316, 144.803935], [13.5154797, 144.8078054], [13.4897, 144.7665]], airportOf('GUM'), []],
    ...[hotels, near, market].map((l, i): typeof cases[0] => [`다낭 ${i}`, l, airport, sights]),
    // 구석에 두 곳이 붙어 있을 때
    ...[.002, .005, .01, .014, .02, .03, .045].flatMap((x) => [.002, .006, .012, .02, .04].flatMap((y): typeof cases => [
      [`오른쪽 아래 ${x} ${y}`, [[34.7, 135.5], [34.7 - y, 135.5 + x], [34.7001 - y, 135.5 + x]], far('KIX'), []],
      [`왼쪽 아래 ${x} ${y}`, [[34.7 - y, 135.5], [34.7 - y, 135.5003], [34.7, 135.5 + x]], far('KIX'), []],
    ])),
  ];
  for (const w of [280, 320, 335, 350, 360, 440]) for (const [name, l, port, seen] of cases) {
    // 구글이 확대 단추를 놓는 자리. 실제 지도에서 잰 값이에요.
    const h = Math.round(Math.min(Math.max(w * .86, 300), 360)), [left, top, right, bottom] = [w - 50, h - 105, w - 10, h - 24], { pins, marks } = google(l, w, h, undefined, 0, port, seen);
    const clear = (x: number, y: number, r: number) => Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - bottom)) >= r;
    for (const [i, p] of pins.entries()) assert.ok(clear(p.x, p.y, 14) && clear(...p.spot, 3) && p.x >= 14 && p.y >= 14 && p.x <= w - 14 && p.y <= h - 14, `${name} ${w} ${i + 1}번 ${p.x} ${p.y} ${p.spot}`);
    for (const [i, a] of pins.entries()) for (const b of pins.slice(i + 1)) assert.ok(apart(a, b) >= 29, `${name} ${w} ${apart(a, b)}`);
    for (const { place, x, y, r, box } of marks.filter((m) => !m.place.far)) assert.ok(clear(x, y, r) && !crosses(box, [left, top, right, bottom]), `${name} ${w} ${place.name} ${x} ${y} ${box}`);
  }
});
test('자리가 남으면 멀어지지 않고 옆으로만 옮겨서 확대 단추를 비킨다', () => {
  assert.equal(google(osaka, 350, 301, undefined, 0, far('KIX'), []).z, 15);
});
test('구글 지도 주소는 키 없이 여는 공식 형식이다', () => {
  assert.equal(placeUrl('Chợ Hàn, Đà Nẵng'), 'https://www.google.com/maps/search/?api=1&query=Ch%E1%BB%A3+H%C3%A0n%2C+%C4%90%C3%A0+N%E1%BA%B5ng');
  assert.equal(routeUrl(airport.query, hotels[0]), 'https://www.google.com/maps/dir/?api=1&origin=%EB%8B%A4%EB%82%AD%EA%B5%AD%EC%A0%9C%EA%B3%B5%ED%95%AD+DAD&destination=16.03514%2C108.230485');
});
