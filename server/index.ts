import { createServer } from 'node:http';
import { gzip } from 'node:zlib';
import type { Overview, SearchResponse, SourceId } from '../shared/types.ts';
import { byId, overview, searchAll } from '../shared/search.ts';
import { parseQuery } from '../shared/query.ts';
import { observedRegular } from '../shared/observed.ts';
import { todayKST } from '../shared/dates.ts';
import { check, type Checked } from './check.ts';
import { collectOne, combine, fresh, IDS, load, partOf, save } from './store.ts';

const PORT = Number(process.env.PORT ?? 8787);
const ORIGINS = (process.env.ALLOWED_ORIGINS ?? '').split(',').filter(Boolean);
/** 판매처마다 한 바퀴 돌고 이만큼(분) 쉰 뒤 다시 돌아요. 땡처리는 자주, 견주기에 쓰는 일반 항공권은 드물게 물어요. */
const REST: Partial<Record<SourceId, number>> = { hanatour: 20, onlinetour: 20, ttang: 60, ybtour: 60, myrealtrip: 60, jejudotcom: 180, jejuair: 180, kiwi: 180 };
/** 어느 판매처를 뺄 때는 COLLECT_SOURCES에 남길 곳만 적어요. 뺀 곳의 표는 바로 사라져요. */
const wanted = process.env.COLLECT_SOURCES?.split(',');
const ON = IDS.filter((id) => !wanted || wanted.includes(id));

const saved = await load();
const parts = new Map(ON.map((id) => [id, partOf(saved, id)]));
let snap = await combine(parts);
let writing = Promise.resolve();

async function loop(id: SourceId, fails = 0) {
  try {
    const part = await collectOne(id, snap.deals, parts.get(id)!);
    parts.set(id, part);
    snap = await combine(parts);
    console.log(new Date().toISOString(), JSON.stringify(part.status));
    writing = writing.then(() => save(snap)).catch((e) => console.error('save failed', e));
    fails = part.status.ok ? 0 : fails + 1;
  } catch (e) { console.error('collect failed', id, e); fails++; }
  // 계속 실패하면(차단 등) 두 배씩 늘려서 열여섯 배까지 드물게 물어요.
  setTimeout(loop, REST[id]! * 60_000 * 2 ** Math.min(fails, 4), id, fails);
}

/** 다시 확인한 값을 담아 둔 표에도 반영해요. 마감이면 목록에서 빼요. */
function keep(id: string, source: SourceId, now: Exclude<Checked, undefined>) {
  const part = parts.get(source);
  if (now === null) {
    if (part) part.deals = part.deals.filter((d) => d.id !== id);
    snap.deals = snap.deals.filter((d) => d.id !== id);
    return;
  }
  const { price, seats, collectedAt } = now;
  for (const d of [part?.deals.find((d) => d.id === id), snap.deals.find((d) => d.id === id)]) if (d) Object.assign(d, { price, seats, collectedAt });
}

createServer((req, res) => {
  const origin = req.headers.origin;
  if (origin && ORIGINS.includes(origin)) res.setHeader('access-control-allow-origin', origin);
  const send = (code: number, body: unknown) => {
    const json = JSON.stringify(body), head = { 'content-type': 'application/json; charset=utf-8', vary: 'origin, accept-encoding' };
    if (!/\bgzip\b/.test(String(req.headers['accept-encoding']))) return void res.writeHead(code, head).end(json);
    // shortcut: 조건에 맞는 표를 한 번에 다 보내요. 가장 넓은 검색은 8MB(압축하면 0.6MB)라서, 느려지면 쪽을 나눠요.
    gzip(json, (_, zipped) => res.writeHead(code, { ...head, 'content-encoding': 'gzip' }).end(zipped));
  };
  let url: URL;
  try { url = new URL(req.url ?? '/', 'http://local'); } catch { return send(400, { error: 'bad address' }); }
  if (url.pathname === '/api/health') return send(200, { total: snap.deals.length, sources: snap.sources });
  const today = todayKST();
  if (url.pathname === '/api/deals') return send(200, byId(fresh(snap.deals), url.searchParams.getAll('id').slice(0, 50), today));
  if (url.pathname === '/api/check') {
    const id = url.searchParams.get('id');
    const deal = fresh(snap.deals).find((d) => d.id === id);
    if (!deal) return send(404, { error: 'not found' });
    return void check(deal, (now) => keep(deal.id, deal.source, now)).then((now) => {
      if (now === undefined) return send(200, { state: 'unknown' });
      send(200, now === null ? { state: 'gone' } : { state: 'ok', price: now.price, seats: now.seats, collectedAt: now.collectedAt });
    });
  }
  if (url.pathname !== '/api/search' && url.pathname !== '/api/overview') return send(404, { error: 'not found' });
  const q = parseQuery(url.searchParams);
  if (!q) return send(400, { error: 'invalid query' });
  if (url.pathname === '/api/overview') return send(200, overview(fresh(snap.deals), q, today, observedRegular()) satisfies Overview);
  send(200, { ...searchAll(fresh(snap.deals), q, today), regular: observedRegular(), sources: snap.sources } satisfies SearchResponse);
}).listen(PORT, process.env.HOST, () => console.log(`http://localhost:${PORT} (${ON.join(', ')})`));

if (process.env.COLLECT !== '0') for (const id of ON) loop(id);
