import type { Place, Spot } from '../shared/stays.ts';

/** scripts/map.py가 그려 둔 도시 하나. 글자는 SVG 길이고, 그림의 1은 5m예요. */
export interface Chart { origin: Spot; scale: [y: number, x: number]; size: [w: number, h: number]; land: string; green: string; sand: string; water: string; airport: string; runway: string; main: string; road: string }
export const toChart = ({ origin, scale }: Chart, [lat, lng]: Spot): XY => [(lng - origin[1]) * scale[1], (origin[0] - lat) * scale[0]];

type XY = [x: number, y: number];
type Box = [left: number, top: number, right: number, bottom: number];
/** 숙소. x, y는 번호를 적는 머리고, spot이 꽂힌 자리예요. */
export interface Pin { x: number; y: number; spot: XY }
/** 공항과 명소. box는 이름을 적을 자리고, turn은 화면 밖에 있는 곳의 방향이에요(오른쪽이 0도, 아래가 90도). */
export interface Mark { place: Place; x: number; y: number; r: number; box: Box; turn?: number }

/** 핀 머리의 반지름, 머리끼리 벌릴 거리, 꽂힌 자리에서 머리까지의 높이, 이름 한 줄의 높이 */
const HEAD = 14, APART = 30, STEM = 23, LINE = 18;
/** 화면 가장자리에 비워 두는 자리. 위에는 핀이 솟고, 옆에는 이름이 붙어요. */
const PAD = { left: 24, right: 66, top: HEAD + STEM + 8, bottom: 22 }, EDGE = 14;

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
/** 자리마다 핀을 꽂아요. 겹치는 머리는 서로 반대쪽으로 비키고, 명소의 점을 가리는 머리도 비켜요. */
function plant(spots: XY[], dots: Mark[]): Pin[] {
  const pins = spots.map((spot): Pin => ({ x: spot[0], y: spot[1] - STEM, spot }));
  for (let n = 0; n < 40; n++) for (const [i, a] of pins.entries()) {
    for (const b of pins.slice(i + 1)) { push(a, b, APART, .5); push(b, a, APART); }
    for (const dot of dots) push(a, dot, HEAD + dot.r + 1);
  }
  return pins;
}

/** w×h 화면에 숙소와 공항, 시내 명소를 모두 담고, 이름이 핀과 다른 이름을 가리지 않게 놓아요. view는 그림에서 보여 줄 자리(viewBox)예요. */
export function layout(chart: Chart, w: number, h: number, hotels: Spot[], airport: Place, sights: Place[]) {
  const places = [airport, ...sights], all = [...hotels, ...places.filter((p) => !p.far).map((p) => p.at)].map((p) => toChart(chart, p));
  const [xs, ys] = [all.map((p) => p[0]), all.map((p) => p[1])], [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  // 그림 밖은 바다처럼 보여서, 그림보다 넓게 보여 주지 않아요.
  const zoom = Math.max(Math.min((w - PAD.left - PAD.right) / (x1 - x0), (h - PAD.top - PAD.bottom) / (y1 - y0)), w / chart.size[0], h / chart.size[1]);
  const left = clamp((x0 + x1) / 2 - (w + PAD.left - PAD.right) / 2 / zoom, 0, chart.size[0] - w / zoom), top = clamp((y0 + y1) / 2 - (h + PAD.top - PAD.bottom) / 2 / zoom, 0, chart.size[1] - h / zoom);
  const put = (at: Spot): XY => { const [x, y] = toChart(chart, at); return [(x - left) * zoom, (y - top) * zoom]; };
  const inside = ([x, y]: XY) => x > EDGE && y > EDGE && x < w - EDGE && y < h - EDGE;

  /** 이름을 놓을 수 있는 자리들. 화면 밖에 있는 곳은 그쪽 가장자리를 따라 옮겨 가며 찾아요. */
  const tries = (place: Place): Mark[] => {
    const at = put(place.at), r = place === airport ? 12 : 4;
    if (inside(at)) return [4, 14].flatMap((off) => WAYS.map((way) => ({ place, x: at[0], y: at[1], r, box: boxAt(place, ...at, way, way[0] && way[1] ? r * .7 + off / 2 : r + off) })));
    const [cx, cy] = [w / 2, h / 2], [dx, dy] = [at[0] - cx, at[1] - cy], k = Math.min((cx - EDGE) / Math.abs(dx), (cy - EDGE) / Math.abs(dy)), wall = (cx - EDGE) / Math.abs(dx) <= k;
    return [0, 1, -1, 2, -2, 3, -3, 4, -4].map((n) => {
      const x = clamp(cx + dx * k + (wall ? 0 : n * LINE), EDGE, w - EDGE), y = clamp(cy + dy * k + (wall ? n * LINE : 0), EDGE, h - EDGE);
      return { place, x, y, r: 8, box: boxAt(place, x, y, [x > cx ? -1 : 1, 0], 12), turn: Math.atan2(at[1] - y, at[0] - x) * 180 / Math.PI };
    });
  };
  const options = places.map(tries), dots = options.map(([m]) => m).filter((m) => m.turn === undefined), pins = plant(hotels.map(put), dots), marks: Mark[] = [];
  const taken: Box[] = [...pins.flatMap((p) => [around([p.x, p.y], HEAD), around(p.spot, 3)]), ...dots.map((m) => around([m.x, m.y], m.r))];
  // 옮길 수 있는 폭이 좁은 가장자리부터 놓아요.
  for (const l of [...options].sort((a, b) => Number(b[0].turn !== undefined) - Number(a[0].turn !== undefined))) {
    const cost = ({ box, x, y, r, turn }: Mark) => covered(box, box) - covered(box, [2, 2, w - 2, h - 2]) + taken.reduce((sum, t) => sum + covered(box, t) + (turn === undefined ? 0 : covered(around([x, y], r), t)), 0);
    const best = l.reduce((a, b) => (cost(b) < cost(a) ? b : a));
    marks[places.indexOf(best.place)] = best;
    taken.push(best.box, ...(best.turn === undefined ? [] : [around([best.x, best.y], best.r)]));
  }
  return { view: [left, top, w / zoom, h / zoom] as const, pins, marks };
}

const MAPS = 'https://www.google.com/maps/';
/** 구글 지도에서 이곳을 찾은 화면. 키 없이 열려요(developers.google.com/maps/documentation/urls/get-started). */
export const placeUrl = (query: string) => `${MAPS}search/?${new URLSearchParams({ api: '1', query })}`;
/** 구글 지도 길찾기. 이름이나 좌표를 받아요. */
export const routeUrl = (from: string | Spot, to: string | Spot) => `${MAPS}dir/?${new URLSearchParams({ api: '1', origin: String(from), destination: String(to) })}`;
