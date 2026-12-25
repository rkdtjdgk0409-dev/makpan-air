import type { Hit, Query } from '../shared/types.ts';
import { parseQuery, toParams } from '../shared/query.ts';
import { won } from './format.ts';
import { read, write } from './toss.ts';

/** 이 기기에 남겨 두는 것: 저장한 표, 지난번에 고른 출발지와 인원 */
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

export type Me = Pick<Query, 'from' | 'adult' | 'child' | 'infant'>;
export async function loadMe(): Promise<Me | undefined> {
  const q = parseQuery(new URLSearchParams(await read(ME)));
  return q && { from: q.from, adult: q.adult, child: q.child, infant: q.infant };
}
export const saveMe = (q: Query) => write(ME, String(toParams(q)));
