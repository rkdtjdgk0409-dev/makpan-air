import type { Hit, Query } from '../shared/types.ts';
import { diffDays } from '../shared/dates.ts';
import { parseQuery, toParams } from '../shared/query.ts';
import { won } from './format.ts';
import { read, write } from './toss.ts';
import { fromUrl, newResults, toUrl, type ResultsView } from './view.ts';

/** 이 기기에 남겨 두는 것: 저장한 표와 조건, 지난번에 고른 출발지와 인원과 예산, 다녀간 시각 */
const PICKS = 'picks', ME = 'me';
// shortcut: 표는 30개까지 저장돼요. 한 번에 물어보는 표가 50개를 넘게 되면 서버의 한도도 함께 늘려요.
const MAX = 30;

/** 저장할 때의 표를 그대로 두어서 나중에 가격을 견줘요. 날짜가 지난 표는 버려요. */
export async function loadPicks(today: string): Promise<Hit[]> {
  try { return (JSON.parse((await read(PICKS)) ?? '[]') as Hit[]).filter((h) => h.departTo >= today); } catch { return []; }
}
export async function togglePick(hit: Hit, today: string) {
  const old = await loadPicks(today), rest = old.filter((h) => h.id !== hit.id);
  const next = rest.length < old.length ? rest : [hit, ...rest].slice(0, MAX);
  await write(PICKS, JSON.stringify(next));
  return next;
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

/** 저장한 조건 하나. 주소로 남겨 두고, seen 뒤에 나온 표를 새 표로 세요. */
export interface Cond { url: string; seen: string; view: ResultsView }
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
async function readConds(): Promise<Omit<Cond, 'view'>[]> {
  try { return JSON.parse((await read(CONDS)) ?? '[]'); } catch { return []; }
}
const opened = (l: Omit<Cond, 'view'>[], today: string): Cond[] => l.flatMap((c) => {
  const view = fromUrl(new URLSearchParams(c.url), today);
  // 정해 둔 날짜가 지난 조건은 버려요.
  return view && !view.moved ? [{ ...c, view }] : [];
});
export const loadConds = async (today: string) => opened(await readConds(), today);
export const condOf = (l: Cond[], v: ResultsView, today: string) => l.find((c) => c.url === condUrl(v, today));
/** 이미 저장한 조건이면 지우고, 아니면 맨 앞에 더해요. */
export async function toggleCond(v: ResultsView, today: string, now = new Date().toISOString()) {
  const url = condUrl(v, today), old = await loadConds(today), rest = old.filter((c) => c.url !== url);
  const next = (rest.length < old.length ? rest : [{ url, seen: now }, ...rest].slice(0, MAX_CONDS)).map(({ url, seen }) => ({ url, seen }));
  await write(CONDS, JSON.stringify(next));
  return opened(next, today);
}
/** 저장한 조건의 목록을 봤으니, 다음부터는 지금 뒤에 나온 표만 새 표로 세요. */
export async function seeCond({ url }: Cond, now = new Date().toISOString()) {
  await write(CONDS, JSON.stringify((await readConds()).map((c) => (c.url === url ? { ...c, seen: now } : c))));
}

/** 지난번에 다녀간 시각. 30분 안에 다시 열면 같은 방문으로 보고, 처음 온 사람은 없어요. */
export async function lastVisit(now = new Date().toISOString()): Promise<string | undefined> {
  const [last, at] = ((await read('visit')) ?? '').split(',');
  const before = at && Date.parse(now) - Date.parse(at) > 30 * 60_000 ? at : last;
  await write('visit', `${before ?? ''},${now}`);
  return before || undefined;
}
