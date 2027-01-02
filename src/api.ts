import { quotes } from './quotes.ts';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Deal, Hit, Overview, Query, SearchResponse } from '../shared/types.ts';
import { toParams } from '../shared/query.ts';

interface Api { search: SearchResponse; overview: Overview; deals: Hit[] }
/** deals는 표 번호로, 나머지는 검색 조건으로 물어봐요. */
type Ask<K> = K extends 'deals' ? string[] : Query;
const params = (ask: Query | string[]) => (Array.isArray(ask) ? new URLSearchParams(ask.map((id) => ['id', id])) : toParams(ask));
const BASE = import.meta.env.VITE_API_BASE ?? '';
const KEEP = 5 * 60_000;
const cache = new Map<string, { at: number; data: unknown }>();
/** 기억해 둘 답의 수. 답 하나에 표가 몇천 개씩 들어서, 오래 쓰면 휴대폰의 메모리가 모자라요. */
const ANSWERS = 16;
/** 꺼내 본 것을 맨 뒤로 옮겨서, 오래 안 본 것부터 지워요. */
function recall(key: string) {
  const kept = cache.get(key);
  if (kept) { cache.delete(key); cache.set(key, kept); }
  return kept;
}
function remember(key: string, data: unknown) {
  cache.set(key, { at: Date.now(), data });
  for (const old of cache.keys()) { if (cache.size <= ANSWERS) return; cache.delete(old); }
}

/** 압축한 파일을 풀어요. 서버가 압축을 풀라고 알려 주면 브라우저가 이미 풀어 놔요. */
async function inflate(bytes: Uint8Array<ArrayBuffer>) {
  if (bytes[0] !== 0x1f) return JSON.parse(new TextDecoder().decode(bytes));
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
}
async function download(url: string) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} failed: ${res.status}`);
  return inflate(new Uint8Array(await res.arrayBuffer()));
}
/** 미리보기는 파일을 HTML 안에 글자로 담아요. 글자마다 함수를 부르는 Uint8Array.from은 느린 휴대폰에서 0.5초 넘게 걸려요. */
function embedded(data: string) {
  const raw = atob(data.split(',')[1]), bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return inflate(bytes);
}

/** 서버 주소 없이 만들면 압축한 표 파일에서 찾아요. 웹사이트는 함께 올린 파일을, 토스 앱은 웹사이트의 최신 파일을 받고, 미리보기만 파일에 담아요. 표가 만 개가 넘어서 압축해 넣고 처음 한 번만 풀어요. */
let snapshot: Promise<Deal[]> | undefined;
// 가격이 바뀌면 도시별 최저가와 주말 건수까지 원래 검색 조건으로 다시 세요.
const reprice = new WeakMap<Overview, () => Overview>();
async function unpack(): Promise<Deal[]> {
  if (import.meta.env.MODE === 'preview') return (await embedded((await import('../data/deals.json.gz?url&inline')).default)).deals;
  // 웹사이트는 압축 파일을 그대로 받아요. 구글은 파일마다 앞의 2MB만 읽는데, 글자로 바꿔 넣으면 그보다 커져요.
  return (await download(import.meta.env.MODE === 'web' ? (await import('../data/deals.json.gz?url')).default : `${__SITE__}deals.json.gz`)).deals;
}

/** 숙소 창구(relay/). 미리보기는 인터넷을 못 써서, 파일에 담아 둔 답(scripts/sample-stays.ts)에 있는 것만 보여 줘요. */
const RELAY = import.meta.env.VITE_STAYS_BASE ?? 'https://makpan-stays.makpanhub.workers.dev';
export const PREVIEW = import.meta.env.MODE === 'preview';
const answers = new Map<string, { until: number; request: Promise<unknown> }>();
let samples: Promise<Record<string, unknown>> | undefined;
export async function askRelay(path: string) {
  if (PREVIEW) {
    const [file] = Object.values(import.meta.glob<string>('../data/stays.json.gz', { query: '?url&inline', import: 'default' })), found = file && (await (samples ??= file().then(embedded)))[path];
    if (!found) throw new Error(`${path} 답을 담아 두지 않았어요`);
    return found;
  }
  const res = await fetch(RELAY + path, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`${path} failed: ${res.status}`);
  return res.json();
}
/** 여러 가지를 함께 물어서 온 것부터 돌려줘요. 기다리는 답은 undefined, 못 받은 답은 null이에요. 손님이 눌러서 묻는 것은 wait가 0이에요. */
export function useRelay<T>(paths: string[], wait = 1000) {
  const [got, set] = useState<Record<string, T | null>>({}), [turn, again] = useState(0), asked = useRef(false);
  useEffect(() => {
    let on = true;
    const ask = () => {
      asked.current = paths.length > 0;
      for (const p of paths) {
        if ((answers.get(p)?.until ?? 0) <= Date.now()) {
          const request = askRelay(p).catch(() => { answers.delete(p); return null; });
          answers.set(p, { until: Date.now()+1800000, request });
          if (answers.size > 120) answers.delete(answers.keys().next().value!);
        }
        answers.get(p)!.request.then((d) => { if (on) set((g) => ({ ...g, [p]: d as T | null })); });
      }
    };
    // 물을 수 있는 횟수가 적어서, 1초쯤 머문 표만 물어요. 목록에서 빠르게 넘겨 본 표까지 묻지 않아요. 보던 표에서 인원을 바꾸면 바로 물어요.
    const soon = setTimeout(ask, asked.current || paths.every((p) => answers.has(p)) ? 0 : wait);
    const refresh = () => { if (on && !document.hidden && paths.some(p => (answers.get(p)?.until ?? 0) <= Date.now())) ask(); };
    const timer = setInterval(refresh, 1800000);
    document.addEventListener('visibilitychange', refresh);
    return () => { on = false; clearTimeout(soon); clearInterval(timer); document.removeEventListener('visibilitychange',refresh); };
  }, [String(paths), turn]);
  return { got, retry: () => { set({}); again((n) => n + 1); } };
}

export type Check = { state: 'ok'; price: number; seats?: number; collectedAt: string } | { state: 'gone' | 'unknown' };

/** 검색 서버가 있으면 표를 열 때 파는 곳에 지금 값을 다시 물어요. 물어보는 동안은 'asking'이에요. */
export function useCheck(id: string, on?: boolean) {
  const live = !(import.meta.env.PROD && !import.meta.env.VITE_API_BASE) && !!on;
  const [got, set] = useState<{ id: string; check: Check }>();
  useEffect(() => {
    if (!live) return;
    const c = new AbortController();
    fetch(`${BASE}/api/check?${params([id])}`, { signal: c.signal }).then((r) => (r.ok ? r.json() : { state: 'unknown' }))
      .then((check: Check) => set({ id, check }), () => { if (!c.signal.aborted) set({ id, check: { state: 'unknown' } }); });
    return () => c.abort();
  }, [id, live]);
  return !live ? undefined : got?.id === id ? got.check : 'asking';
}

async function load<K extends keyof Api>(path: K, ask: Ask<K>): Promise<Api[K]> {
  if (import.meta.env.PROD && !import.meta.env.VITE_API_BASE) {
    const [{ byId, searchAll, overview }, { observedRegular }, { todayKST }, deals] = await Promise.all([
      import('../shared/search.ts'), import('../shared/observed.ts'), import('../shared/dates.ts'), snapshot ??= unpack().catch((e) => { snapshot = undefined; throw e; }),
    ]);
    const today = todayKST(), regular = observedRegular(), q = ask as Query;
    const all: Api = {
      get search() { return { ...searchAll(deals, q, today), regular, sources: [] }; },
      get overview() {
        const raw = overview(deals, q, today, regular);
        reprice.set(raw, () => overview(deals, q, today, regular, (hits) => quotes.project(hits, q)));
        return raw;
      },
      get deals() { return byId(deals, ask as string[], today); },
    };
    return all[path];
  }
  const res = await fetch(`${BASE}/api/${path}?${params(ask)}`);
  if (!res.ok) throw new Error(`${path} failed: ${res.status}`);
  return res.json();
}
/** 목록과 필터, 옆에 펼친 표가 같은 조건을 함께 물어도 한 번만 셈해요. */
const asking = new Map<string, Promise<void>>();
const fresh = (key: string) => { const kept = recall(key); return !!kept && Date.now() - kept.at <= KEEP; };
function askOnce<K extends keyof Api>(key: string, path: K, ask: Ask<K>) {
  if (!asking.has(key)) asking.set(key, load(path, ask).then((data) => remember(key, data)).finally(() => asking.delete(key)));
  return asking.get(key)!;
}

/** 한 번 받은 조건은 바로 보여 주고, 5분이 지났으면 뒤에서 새로 받아요. 그래서 뒤로 가면 보던 목록이 바로 떠요. */
export function useApi<K extends keyof Api>(path: K, ask: Ask<K>, enabled = true) {
  const key = `${path}?${params(ask)}`;
  const [, redraw] = useState(0);
  const [failed, setFailed] = useState('');
  const kept = cache.get(key), old = !fresh(key);
  useEffect(() => {
    if (!enabled || !old || failed === key) return;
    let on = true;
    askOnce(key, path, ask).then(() => { if (on) redraw((n) => n + 1); }, () => { if (on) setFailed(key); });
    return () => { on = false; };
  }, [key, failed, old, enabled]);
  const revision = useSyncExternalStore(quotes.subscribe, quotes.snapshot);
  const data = useMemo(() => {
    const raw = kept?.data as Api[K] | undefined;
    if (!raw || !revision) return raw;
    if (path === 'overview') return (reprice.get(raw as Overview)?.() ?? raw) as Api[K];
    if (path !== 'search') return raw;
    const list = raw as SearchResponse;
    return { ...list, hits: quotes.project(list.hits, ask as Query), untimed: quotes.project(list.untimed, ask as Query) } as Api[K];
  }, [kept, revision, key]);
  return { data, failed: !kept && failed === key, retry: () => setFailed('') };
}
/** 여러 조건을 한꺼번에 물어요. 아직 받지 못한 조건은 undefined예요. */
export function useMany<K extends 'search' | 'overview'>(path: K, list: Query[]) {
  const keys = list.map((q) => `${path}?${params(q)}`), [, redraw] = useState(0);
  useEffect(() => {
    let on = true;
    (async () => {
      for (const [i, q] of list.entries()) {
        if (fresh(keys[i])) continue;
        // 한꺼번에 셈하면 느린 휴대폰에서 화면이 멈춰서, 하나마다 쉬어 가요.
        await new Promise((next) => setTimeout(next));
        if (!on) return;
        await askOnce(keys[i], path, q as Ask<K>).catch(() => {});
        if (on) redraw((n) => n + 1);
      }
    })();
    return () => { on = false; };
  }, [String(keys)]);
  return keys.map((k) => recall(k)?.data as Api[K] | undefined);
}
/** 조건에 맞는 표를 한 번만 물어요. 조건을 저장할 때 그때의 값을 함께 남기려고 써요. */
export async function find(q: Query) {
  const key = `search?${params(q)}`;
  if (!fresh(key)) await askOnce(key, 'search', q);
  return (cache.get(key)!.data as SearchResponse).hits;
}
