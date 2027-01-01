import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { CITIES, cityOf } from '../shared/places.ts';
import { airportOf, distance, SIGHTS, type Spot } from '../shared/stays.ts';
import { arrange, GAP, inTown, layout, placeUrl, routeUrl, toChart, type Chart } from '../src/map.ts';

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
/** 구글 지도처럼 놓아 봐요. 확대 단계는 정수라서 시내가 다 들어가는 가장 가까운 단계를 골라요. move는 지도를 옮긴 거리예요. */
function google(l: Spot[], w: number, h: number, zoom?: number, move = 0) {
  const world = ([lat, lng]: Spot) => [256 * (.5 + lng / 360), 128 * (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI)], all = inTown(l, airport, sights).map(world);
  const [[x0, x1], [y0, y1]] = [0, 1].map((n) => [Math.min(...all.map((p) => p[n])), Math.max(...all.map((p) => p[n]))]);
  const z = zoom ?? Math.floor(Math.log2(Math.min((w - GAP.left - GAP.right) / (x1 - x0), (h - GAP.top - GAP.bottom) / (y1 - y0)))), k = 2 ** z;
  const put = (at: Spot): [number, number] => { const [x, y] = world(at); return [(x - (x0 + x1) / 2) * k + (w + GAP.left - GAP.right) / 2 + move, (y - (y0 + y1) / 2) * k + (h + GAP.top - GAP.bottom) / 2]; };
  return { z, put, ...arrange(put, l, airport, sights, [0, 0, w, h]) };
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
test('구글 지도 주소는 키 없이 여는 공식 형식이다', () => {
  assert.equal(placeUrl('Chợ Hàn, Đà Nẵng'), 'https://www.google.com/maps/search/?api=1&query=Ch%E1%BB%A3+H%C3%A0n%2C+%C4%90%C3%A0+N%E1%BA%B5ng');
  assert.equal(routeUrl(airport.query, hotels[0]), 'https://www.google.com/maps/dir/?api=1&origin=%EB%8B%A4%EB%82%AD%EA%B5%AD%EC%A0%9C%EA%B3%B5%ED%95%AD+DAD&destination=16.03514%2C108.230485');
});
