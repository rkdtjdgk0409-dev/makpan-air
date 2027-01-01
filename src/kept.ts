import type { Hit, Query } from '../shared/types.ts';
import { addDays, diffDays } from '../shared/dates.ts';
import { cityOf } from '../shared/places.ts';
import { weekendOf } from '../shared/leave.ts';
import { parseQuery, toParams } from '../shared/query.ts';
import { won } from './format.ts';
import { newOnes } from './shelves.ts';
import { read, write } from './toss.ts';
import { fromUrl, newResults, toUrl, type ResultsView } from './view.ts';

/** 이 기기에 남겨 두는 것: 저장한 표와 조건, 지난번에 고른 출발지와 인원과 예산, 다녀간 시각 */
const PICKS = 'picks', ME = 'me';
// shortcut: 표는 30개까지 저장돼요. 한 번에 물어보는 표가 50개를 넘게 되면 서버의 한도도 함께 늘려요.
const MAX = 30;

/** 저장한 표. price는 저장할 때의 값이고, lastPrice는 저장 화면에서 마지막으로 본 값이에요. */
export type Kept = Hit & { lastPrice?: number };
/** 떠나는 날이 지난 표도 두 주 동안은 남겨서, 같은 곳의 다음 주말 표로 이어 줘요. */
const LINGER = 14;
export async function loadPicks(today: string): Promise<Kept[]> {
  try { return (JSON.parse((await read(PICKS)) ?? '[]') as Kept[]).filter((h) => h.departTo >= addDays(today, -LINGER)); } catch { return []; }
}
export async function togglePick(hit: Hit, today: string) {
  const old = await loadPicks(today), rest = old.filter((h) => h.id !== hit.id);
  const next = rest.length < old.length ? rest : [hit, ...rest].slice(0, MAX);
  await write(PICKS, JSON.stringify(next));
  return next;
}
/** 저장 화면에서 지금 값을 봤으니, 다음에는 이 값과 견줘요. */
export async function seePicks(now: Hit[], today: string) {
  const price = new Map(now.map((h) => [h.id, h.price]));
  await write(PICKS, JSON.stringify((await loadPicks(today)).map((h) => (price.has(h.id) ? { ...h, lastPrice: price.get(h.id) } : h))));
}
/** 저장한 뒤로 가격이 어떻게 됐는지 */
export function change(was: number, now: number) {
  const n = now - was;
  return n ? `${won(Math.abs(n))} ${n < 0 ? '내렸어요' : '올랐어요'}` : '저장할 때와 같아요';
}

export interface Me { q: Pick<Query, 'from' | 'adult' | 'child' | 'infant'>; /** 1인 예산, 만원 */ budget?: number }
export async function loadMe(): Promise<Me | undefined> {
  const p = new URLSearchParams(await read(ME)), q = parseQuery(p), budget = Number(p.get('budget'));
  return q && { q: { from: q.from, adult: q.adult, child: q.child, infant: q.infant }, budget: budget > 0 && budget < 1e4 ? budget : undefined };
}
export const saveMe = (q: Query, budget?: number) => write(ME, `${toParams(q)}${budget ? `&budget=${budget}` : ''}`);

/** 마지막으로 본 표의 번호와 값, 떠날 수 있는 마지막 날. 값이 바뀌거나 사라진 표를 다음에 알려 줄 때 써요. */
export type Glance = [id: string, price: number, until: string][];
/** 도시마다 가장 싼 표를 먼저 담고, 남는 자리에 싼 표를 더해요. 그래야 어디든지로 찾은 조건이 제주 표만 지켜보지 않아요. hits는 가격 낮은순이에요. */
export function glance(hits: Hit[]): Glance {
  const seen = new Set<string>(), low = hits.filter((h) => !seen.has(cityOf(h.to)) && seen.add(cityOf(h.to)));
  return [...new Set([...low, ...hits])].slice(0, 40).map((h) => [h.id, h.price, h.departTo]);
}
/** 저장한 조건 하나. 주소로 남겨 두고, seen 뒤에 나온 표를 새 표로 세요. was는 그때 본 표예요. 정해 둔 날짜가 지났으면(past) view는 다음 주말이에요. */
export interface Cond { url: string; seen: string; was?: Glance; view: ResultsView; past?: true }
type Stored = Pick<Cond, 'url' | 'seen' | 'was'>;

/** 지난번에 본 뒤로 달라진 것. was는 지난번 값이에요. */
export interface News { fresh: Hit[]; down: { h: Hit; was: number }[]; up: { h: Hit; was: number }[]; /** 마감됐거나 목록에서 내려간 표의 번호 */ gone: string[] }
/** hits는 예산만 빼고 조건에 맞는 지금 표예요. 예산(원)을 넘는 표는 새로 나왔거나 내렸다고 하지 않아요. */
export function newsOf(hits: Hit[], { seen, was = [] }: Pick<Cond, 'seen' | 'was'>, cap: number, today: string): News {
  const now = new Map(hits.map((h) => [h.id, h])), ok = (h: Hit) => !cap || h.price <= cap, old = was.filter(([, , until]) => until >= today);
  const moved = old.flatMap(([id, price]) => { const h = now.get(id); return h && h.price !== price ? [{ h, was: price }] : []; });
  return {
    fresh: newOnes(hits.filter(ok), seen), down: moved.filter((m) => m.h.price < m.was && ok(m.h)), up: moved.filter((m) => m.h.price > m.was),
    gone: old.flatMap(([id]) => (now.has(id) ? [] : id)),
  };
}
/** 저장한 표에서 달라진 것. now는 저장한 표 가운데 지금도 파는 표예요. */
export const pickNews = (picks: Kept[], now: Hit[], today: string) =>
  newsOf(now, { seen: '9', was: picks.map((p) => [p.id, p.lastPrice ?? p.price, p.departTo]) }, 0, today);
type Counts = Record<keyof News, number>;
/** 여러 곳의 소식을 더해요. 조건 두 개에 함께 나온 표는 한 번만 세요. */
export function mergeNews(l: News[]): Counts {
  const count = (of: (n: News) => string[]) => new Set(l.flatMap(of)).size;
  return { fresh: count((n) => n.fresh.map((h) => h.id)), down: count((n) => n.down.map((x) => x.h.id)), up: count((n) => n.up.map((x) => x.h.id)), gone: count((n) => n.gone) };
}
/** 달라진 것을 좋은 소식부터 한 줄로. 없으면 비어 있어요. */
export const newsLine = (n: Counts) => tell([['새 표', n.fresh], ['내린 표', n.down], ['오른 표', n.up], ['사라진 표', n.gone]]);
const tell = (l: [name: string, n: number][]) => l.filter(([, n]) => n).map(([name, n]) => `${name} ${n.toLocaleString('ko-KR')}개`).join(' · ');
/** 첫 화면에서 저장한 것을 여는 단추의 두 줄. 아직 세고 있으면 n이 없어요. */
export function newsText(n: Counts | undefined, picks: number, conds: number): [string, string] {
  const good = n ? tell([['새 표', n.fresh], ['내린 표', n.down]]) : '', rest = n ? tell([['오른 표', n.up], ['사라진 표', n.gone]]) : '';
  if (good) return [`지난번 이후 ${good}`, rest];
  return [`저장한 ${[picks && `표 ${picks}개`, conds && `조건 ${conds}개`].filter(Boolean).join(', ')}`, rest ? `지난번 이후 ${rest}` : n ? '지난번과 같아요' : ''];
}

const CONDS = 'conds', MAX_CONDS = 5;
/** 정렬이나 펼친 상태는 빼고 조건만 담은 주소. 오늘부터 찾은 기간은 날수로 적어서 날마다 함께 밀려요. */
function condUrl({ q, filter }: ResultsView, today: string) {
  const p = new URLSearchParams(toUrl({ ...newResults(q), filter }));
  if (q.dateMode === 'within' && q.start === today) {
    p.delete('start');
    p.delete('end');
    p.set('when', String(diffDays(today, q.end)));
  }
  return String(p);
}
async function readConds(): Promise<Stored[]> {
  try { return JSON.parse((await read(CONDS)) ?? '[]'); } catch { return []; }
}
const opened = (l: Stored[], today: string): Cond[] => l.flatMap((c) => {
  const view = fromUrl(new URLSearchParams(c.url), today);
  if (!view?.moved) return view ? [{ ...c, view }] : [];
  const { start, end } = weekendOf(today);
  return [{ ...c, view: { ...view, q: { ...view.q, dateMode: 'within', start, end }, moved: undefined }, past: true }];
});
export const loadConds = async (today: string) => opened(await readConds(), today);
/** 저장한 조건 가운데 이 화면과 같은 것. 정한 기간의 앞부분이 지나 오늘부터로 줄었어도 같은 조건이에요. */
const same = (url: string, today: string) => (c: Cond) => c.url === url || (!c.past && condUrl(c.view, today) === url);
export const condOf = (l: Cond[], v: ResultsView, today: string) => l.find((c) => !c.past && same(condUrl(v, today), today)(c));
const store = (l: Cond[]) => write(CONDS, JSON.stringify(l.map(({ url, seen, was }) => ({ url, seen, was }))));
/** 이미 저장한 조건이면 지우고, 아니면 지금 표(was)와 함께 맨 앞에 더해요. 저장한 조건의 주소를 줘도 돼요. */
export async function toggleCond(v: ResultsView | string, today: string, was: Glance = [], now = new Date().toISOString()) {
  const url = typeof v === 'string' ? v : condUrl(v, today), old = await loadConds(today), rest = old.filter((c) => !same(url, today)(c));
  const next = rest.length < old.length ? rest : [...opened([{ url, seen: now, was }], today), ...rest].slice(0, MAX_CONDS);
  await store(next);
  return next;
}
/** 저장 화면에서 조건마다 지금 표를 봤으니, 다음부터는 이 값과 견줘요. 하나씩 쓰면 서로 덮어써서 한 번에 써요. */
export async function seeConds(list: [url: string, was: Glance][], now = new Date().toISOString()) {
  const seen = new Map(list);
  await write(CONDS, JSON.stringify((await readConds()).map((c) => (seen.has(c.url) ? { url: c.url, seen: now, was: seen.get(c.url) } : c))));
}

/** 지난번에 다녀간 시각. 30분 안에 다시 열면 같은 방문으로 보고, 처음 온 사람은 없어요. */
export async function lastVisit(now = new Date().toISOString()): Promise<string | undefined> {
  const [last, at] = ((await read('visit')) ?? '').split(',');
  const before = at && Date.parse(now) - Date.parse(at) > 30 * 60_000 ? at : last;
  await write('visit', `${before ?? ''},${now}`);
  return before || undefined;
}
/** 처음 온 날부터 며칠째인지. 날을 세기 전부터 온 사람은 처음 온 날을 몰라서 '이전'이에요. lastVisit보다 먼저 불러야 해요. */
export async function visitDay(today: string): Promise<number | string> {
  const first = (await read('first')) || ((await read('visit')) ? 'old' : today);
  await write('first', first);
  return first === 'old' ? '이전' : diffDays(first, today);
}
