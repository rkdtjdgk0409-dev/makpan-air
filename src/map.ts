import type { Place, Spot } from '../shared/stays.ts';

/** scripts/map.py가 그려 둔 도시 하나. 글자는 SVG 길이고, 그림의 1은 5m예요. */
export interface Chart { origin: Spot; scale: [y: number, x: number]; size: [w: number, h: number]; land: string; green: string; sand: string; water: string; airport: string; runway: string; main: string; road: string }
export const toChart = ({ origin, scale }: Chart, [lat, lng]: Spot): XY => [(lng - origin[1]) * scale[1], (origin[0] - lat) * scale[0]];

export type XY = [x: number, y: number];
export type Box = [left: number, top: number, right: number, bottom: number];
/** 숙소. x, y는 번호를 적는 머리고, spot이 꽂힌 자리예요. */
export interface Pin { x: number; y: number; spot: XY }
/** 공항과 명소. box는 이름을 적을 자리고, turn은 화면 밖에 있는 곳의 방향이에요(오른쪽이 0도, 아래가 90도). */
export interface Mark { place: Place; x: number; y: number; r: number; box: Box; turn?: number }

/** 핀 머리의 반지름, 머리끼리 벌릴 거리, 꽂힌 자리에서 머리까지의 높이, 이름 한 줄의 높이 */
const HEAD = 14, APART = 30, STEM = 23, LINE = 18;
/** 화면 가장자리에 비워 두는 자리. 위에는 핀이 솟고, 옆에는 이름이 붙어요. */
const PAD = { left: 24, right: 66, top: HEAD + STEM + 8, bottom: 22 }, EDGE = 14;

/** 처음에 모두 보여 줄 곳. 멀리 있는 명소까지 담으면 시내가 너무 작아져요. */
export const inTown = (hotels: Spot[], airport: Place, sights: Place[]): Spot[] => [...hotels, ...[airport, ...sights].filter((p) => !p.far).map((p) => p.at)];

/** 구글 지도가 쓰는 평면. 확대 단계 0에서는 지구가 한 변 256인 정사각형이고, 한 단계마다 두 배가 돼요. */
const flat = ([lat, lng]: Spot): XY => [256 * (.5 + lng / 360), 128 * (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI)];
/** 구글 지도의 확대 단추가 놓이는 오른쪽 아래 자리. 2px씩 넉넉하게 잡아요. */
const buttons = ([, , right, bottom]: Box): Box => [right - 52, bottom - 107, right - 8, bottom - 22];
/** 구글 지도의 옆에 적어도 비울 자리. 확대 단계가 정수라서 조금만 모자라도 두 배로 멀어지니, 핀이 잘리지 않을 만큼만 비워요. ROOM은 자리가 남을 때 확대 단추 쪽에 비울 너비예요. */
const LEFT = 22, RIGHT = 30, ROOM = 80;
/** 구글 지도가 처음 보여 줄 자리. 모두 보이는 가장 가까운 단계를 골라요. 확대 단추에 가리는 곳이 있으면 위로 올려 보고, 그래도 가리면 한 단계 멀리서 봐요. 한 곳뿐이면 끝없이 다가가게 돼서, 동네가 보이는 데서 멈춰요. */
export function frame(spots: Spot[], w: number, h: number) {
  const all = spots.map(flat), [[x, wide], [y, tall]] = [0, 1].map((n) => { const l = all.map((p) => p[n]), low = Math.min(...l); return [low, Math.max(...l) - low]; });
  for (let zoom = Math.min(15, Math.floor(Math.log2(Math.min((w - LEFT - RIGHT) / wide, (h - PAD.top - PAD.bottom) / tall)))); ; zoom--) {
    const k = 2 ** zoom, left = LEFT + Math.max(0, w - wide * k - LEFT - ROOM) / 2;
    for (const top of [(h - tall * k + PAD.top - PAD.bottom) / 2, PAD.top]) {
      if (all.some((p) => covered(around([(p[0] - x) * k + left, (p[1] - y) * k + top], 12), buttons([0, 0, w, h])))) continue;
      return { center: { lat: Math.atan(Math.sinh(Math.PI * (1 - (y + (h / 2 - top) / k) / 128))) * 180 / Math.PI, lng: ((x + (w / 2 - left) / k) / 256 - .5) * 360 }, zoom };
    }
  }
}
/** frame에 맞춘 w×h 지도에서 그곳이 놓이는 자리 */
export function pixel({ center, zoom }: ReturnType<typeof frame>, w: number, h: number) {
  const [x, y] = flat([center.lat, center.lng]), k = 2 ** zoom;
  return (at: Spot): XY => { const p = flat(at); return [(p[0] - x) * k + w / 2, (p[1] - y) * k + h / 2]; };
}

/** frame에 맞춘 w×h 화면을 덮는 공개 지도(OpenStreetMap)의 조각들. 평면과 확대 단계가 구글 지도와 같아서 핀은 pixel로 놓아요. 주소는 이용 규칙(operations.osmfoundation.org/policies/tiles)이 정한 그대로 써야 해요. */
export function cover({ center, zoom }: ReturnType<typeof frame>, w: number, h: number) {
  const [x, y] = flat([center.lat, center.lng]), k = 2 ** zoom, left = Math.round(x * k - w / 2), top = Math.round(y * k - h / 2), all: { src: string; x: number; y: number }[] = [];
  for (let n = Math.floor(top / 256); n * 256 < top + h; n++) for (let m = Math.floor(left / 256); m * 256 < left + w; m++) all.push({ src: `https://tile.openstreetmap.org/${zoom}/${m}/${n}.png`, x: m * 256 - left, y: n * 256 - top });
  return all;
}

/** 점에서 이름을 놓아 볼 방향. 오른쪽이 가장 읽기 쉬워요. */
const WAYS: XY[] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
/** 점에서 그 방향으로 gap만큼 떨어진 이름 자리. 12px 글자를 넉넉하게 세요. */
function boxAt({ name }: Place, x: number, y: number, [ux, uy]: XY, gap: number): Box {
  const w = [...name].reduce((sum, c) => sum + (c === ' ' ? 4 : 12), 0), left = ux ? x + ux * gap - (ux < 0 ? w : 0) : x - w / 2, top = uy ? y + uy * gap - (uy < 0 ? LINE : 0) : y - LINE / 2;
  return [left, top, left + w, top + LINE];
}
const around = ([x, y]: XY, r: number): Box => [x - r, y - r, x + r, y + r];
const covered = (a: Box, b: Box) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
const clamp = (n: number, low: number, high: number) => Math.min(Math.max(n, low), high);

type Dot = { x: number; y: number };
/** a를 b에서 gap만큼 떨어지게 옮겨요. 같은 자리면 밀 방향이 없어서 옆으로 옮겨요. share는 모자란 거리 가운데 a가 맡을 몫이에요. */
function push(a: Dot, b: Dot, gap: number, share = 1) {
  const [dx, dy] = [a.x - b.x, a.y - b.y], d = Math.hypot(dx, dy), by = (gap + .01 - d) * share;
  if (d >= gap) return;
  a.x += d < .1 ? -by : dx / d * by;
  a.y += d < .1 ? 0 : dy / d * by;
}
/** 자리마다 핀을 꽂아요. 겹치는 머리는 서로 반대쪽으로 비키고, 명소의 점을 가리거나 walls에 닿는 머리도 비켜요. 꽂힌 자리가 보이면 머리도 화면 안에 둬요. */
function plant(spots: XY[], dots: Mark[], walls: Box[], [l, t, r, b]: Box): Pin[] {
  const pins = spots.map((spot): Pin => ({ x: spot[0], y: spot[1] - STEM, spot }));
  for (let n = 0; n < 40; n++) for (const [i, a] of pins.entries()) {
    for (const b of pins.slice(i + 1)) { push(a, b, APART, .5); push(b, a, APART); }
    for (const dot of dots) push(a, dot, HEAD + dot.r + 1);
    for (const [left, top, right, bottom] of walls) push(a, { x: clamp(a.x, left, right), y: clamp(a.y, top, bottom) }, HEAD);
    const [x, y] = a.spot;
    if (x > l && x < r && y > t && y < b) { a.x = clamp(a.x, l + HEAD + 2, r - HEAD - 2); a.y = clamp(a.y, t + HEAD + 2, b - HEAD - 2); }
  }
  return pins;
}

/**
 * 숙소와 공항, 명소를 놓아요. put은 그곳이 놓일 자리를, screen은 지금 보이는 곳을 알려 줘요. 이름은 핀과 다른 이름을 가리지 않고 화면에서 잘리지 않는 쪽에 적어요.
 * aim이면 화면 밖에 있는 곳은 가장자리에서 방향만 알려 줘요. 움직일 수 있는 구글 지도에서는 모두 제자리에 두고, 핀과 이름이 확대 단추를 비켜요.
 */
export function arrange(put: (at: Spot) => XY, hotels: Spot[], airport: Place, sights: Place[], screen: Box, aim = false) {
  const places = [airport, ...sights];
  /** 이름을 놓을 수 있는 자리들. 화면 밖에 있는 곳은 그쪽 가장자리를 따라 옮겨 가며 찾아요. */
  const tries = (place: Place): Mark[] => {
    const at = put(place.at), r = place === airport ? 12 : 4;
    const [l, t, right, b] = screen, [cx, cy, w, h] = [(l + right) / 2, (t + b) / 2, (right - l) / 2 - EDGE, (b - t) / 2 - EDGE], [dx, dy] = [at[0] - cx, at[1] - cy];
    if (!aim || (Math.abs(dx) < w && Math.abs(dy) < h)) return [4, 14].flatMap((off) => WAYS.map((way) => ({ place, x: at[0], y: at[1], r, box: boxAt(place, ...at, way, way[0] && way[1] ? r * .7 + off / 2 : r + off) })));
    const k = Math.min(w / Math.abs(dx), h / Math.abs(dy)), wall = w / Math.abs(dx) <= k;
    return [0, 1, -1, 2, -2, 3, -3, 4, -4].map((n) => {
      const x = clamp(cx + dx * k + (wall ? 0 : n * LINE), cx - w, cx + w), y = clamp(cy + dy * k + (wall ? n * LINE : 0), cy - h, cy + h);
      return { place, x, y, r: 8, box: boxAt(place, x, y, [x > cx ? -1 : 1, 0], 12), turn: Math.atan2(at[1] - y, at[0] - x) * 180 / Math.PI };
    });
  };
  const options = places.map(tries), dots = options.map(([m]) => m).filter((m) => m.turn === undefined), walls = aim ? [] : [buttons(screen)], pins = plant(hotels.map(put), dots, walls, screen), marks: Mark[] = [];
  const taken: Box[] = [...walls, ...pins.flatMap((p) => [around([p.x, p.y], HEAD), around(p.spot, 3)]), ...dots.map((m) => around([m.x, m.y], m.r))];
  const inner: Box = [screen[0] + 2, screen[1] + 2, screen[2] - 2, screen[3] - 2];
  // 옮길 수 있는 폭이 좁은 가장자리부터 놓아요.
  for (const l of [...options].sort((a, b) => Number(b[0].turn !== undefined) - Number(a[0].turn !== undefined))) {
    const cost = ({ box, x, y, r, turn }: Mark) => covered(box, box) - covered(box, inner) + taken.reduce((sum, t) => sum + covered(box, t) + (turn === undefined ? 0 : covered(around([x, y], r), t)), 0);
    const best = l.reduce((a, b) => (cost(b) < cost(a) ? b : a));
    marks[places.indexOf(best.place)] = best;
    taken.push(best.box, ...(best.turn === undefined ? [] : [around([best.x, best.y], best.r)]));
  }
  return { pins, marks };
}

/** 그려 둔 지도에서 숙소와 공항, 시내 명소가 w×h 화면에 모두 들어오는 자리(view)를 골라요. view는 SVG의 viewBox예요. */
export function layout(chart: Chart, w: number, h: number, hotels: Spot[], airport: Place, sights: Place[]) {
  const all = inTown(hotels, airport, sights).map((p) => toChart(chart, p));
  const [xs, ys] = [all.map((p) => p[0]), all.map((p) => p[1])], [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  // 그림 밖은 바다처럼 보여서, 그림보다 넓게 보여 주지 않아요.
  const zoom = Math.max(Math.min((w - PAD.left - PAD.right) / (x1 - x0), (h - PAD.top - PAD.bottom) / (y1 - y0)), w / chart.size[0], h / chart.size[1]);
  const left = clamp((x0 + x1) / 2 - (w + PAD.left - PAD.right) / 2 / zoom, 0, chart.size[0] - w / zoom), top = clamp((y0 + y1) / 2 - (h + PAD.top - PAD.bottom) / 2 / zoom, 0, chart.size[1] - h / zoom);
  const put = (at: Spot): XY => { const [x, y] = toChart(chart, at); return [(x - left) * zoom, (y - top) * zoom]; };
  return { view: [left, top, w / zoom, h / zoom] as const, ...arrange(put, hotels, airport, sights, [0, 0, w, h], true) };
}

const MAPS = 'https://www.google.com/maps/';
/** 구글 지도에서 이곳을 찾은 화면. 키 없이 열려요(developers.google.com/maps/documentation/urls/get-started). */
export const placeUrl = (query: string) => `${MAPS}search/?${new URLSearchParams({ api: '1', query })}`;
/** 구글 지도 길찾기. 이름이나 좌표를 받아요. */
export const routeUrl = (from: string | Spot, to: string | Spot) => `${MAPS}dir/?${new URLSearchParams({ api: '1', origin: String(from), destination: String(to) })}`;
