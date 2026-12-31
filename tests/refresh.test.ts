import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { gzipSync } from 'node:zlib';
import type { Deal, SourceId, SourceStatus } from '../shared/types.ts';

process.env.COLLECTOR_GAP_MS = '0';
const DIR = process.env.DATA_DIR = mkdtempSync(`${tmpdir()}/refresh-`);
const { collectOne, collectDue, due, IDS, markNew, shrunk } = await import('../server/store.ts');
const { default: timer } = await import('../cron/worker.ts');

const fixture = readFileSync(new URL('fixtures/onlinetour.json', import.meta.url), 'utf8');
/** 온라인투어 대신 답해요. asked에는 robots.txt를 뺀 요청이 쌓여요. */
async function answering<T>(run: () => Promise<T>, asked: string[] = []): Promise<T> {
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.endsWith('/robots.txt')) return new Response('', { status: 404 });
    asked.push(u);
    return new Response(u.includes('api.onlinetour') ? fixture : "goSelectedCity('CEB','1','ICN')");
  };
  try { return await run(); } finally { globalThis.fetch = real; }
}

const old = (n: number, hoursAgo: number): Deal[] => Array.from({ length: n }, (_, i) => ({
  id: `onlinetour-old-${i}`, source: 'onlinetour', airline: '제주항공', from: 'ICN', to: 'CEB', departFrom: '2099-01-02', departTo: '2099-01-02', trip: 'oneway', price: 1000, url: 'https://example.com', collectedAt: new Date(Date.now() - hoursAgo * 3600_000).toISOString(),
}) as Deal);
const last = (deals: Deal[]) => ({ deals, status: { id: 'onlinetour' as SourceId, ok: true, count: deals.length, collectedAt: deals[0]?.collectedAt } });

test('새 목록이 갑자기 확 줄면 지난 표를 두고, 지난 표가 하루를 넘겼으면 새 목록을 받는다', async () => {
  const kept = await answering(() => collectOne('onlinetour', [], last(old(200, 1))));
  assert.deepEqual([kept.status.ok, kept.deals.length, kept.deals[0].id], [false, 200, 'onlinetour-old-0']);
  assert.match(kept.status.message!, /지난 목록/);
  const taken = await answering(() => collectOne('onlinetour', [], last(old(200, 25))));
  assert.equal(taken.status.ok, true);
  assert.ok(taken.deals.length > 0 && taken.deals.length < 60);
});

test('처음 본 땡처리 표에만 본 시각을 적고, 번호가 바뀌어도 일정과 항공사, 가격이 같으면 같은 표로 본다', () => {
  const l = old(20, 1).map((d, i) => ({ ...d, price: 1000 + i }));
  const marked = markNew([{ ...l[0], since: undefined }, { ...l[1], id: '새 번호' }, { ...l[2], id: '새 표', price: 5 }, ...l.slice(3)], [{ ...l[0], since: '어제' }, ...l.slice(1)], '지금');
  assert.deepEqual(marked.slice(0, 4).map((d) => d.since), ['어제', undefined, '지금', undefined]);
  assert.equal(markNew([l[0]], [], '지금')[0].since, undefined); // 견줄 지난 목록이 없으면 모두 새 표로 보이지 않게 비워요
});

test('한꺼번에 많이 나온 표는 덜 읽혔다가 돌아온 것이라 새 표로 세지 않는다', () => {
  const l = old(300, 1).map((d, i) => ({ ...d, price: 1000 + i })), count = (missing: number) => markNew(l, l.slice(missing), '지금').filter((d) => d.since).length;
  assert.deepEqual([count(30), count(31), count(200)], [30, 0, 0]);
});

test('다시 모을 때 처음 본 표를 가리고, 다른 판매처에서 이미 본 표는 새 표로 세지 않는다', async () => {
  const again = async (known: Deal[], before: Deal[]) => (await answering(() => collectOne('onlinetour', known, last(before)))).deals;
  const fresh = (l: Deal[]) => l.filter((d) => d.since).map((d) => d.id), [first] = await again([], []);
  assert.equal(first.since, undefined); // 처음 모을 때는 언제 나온 표인지 몰라요
  assert.deepEqual(fresh(await again([], old(3, 1))), [first.id]);
  assert.deepEqual(fresh(await again([{ ...first, id: '하나투어 표', source: 'hanatour' }], old(3, 1))), []);
});

test('때가 된 판매처만 다시 묻고, 실패가 이어지면 덜 묻는다', () => {
  const min = 60_000, now = 1000 * min, at = (ago: number, fails = 0) => ({ at: now - ago * min, fails });
  assert.equal(due(undefined, 120, now), true);
  assert.equal(due(at(100), 120, now), false);
  assert.equal(due(at(112), 120, now), true); // 타이머가 조금 일찍 불러도 이번에 해요
  assert.equal(due(at(112, 1), 120, now), false);
  assert.equal(due(at(235, 1), 120, now), true);
  assert.equal(due(at(475, 9), 120, now), true); // 네 배에서 멈춰요
});

test('모든 판매처를 한 번씩 묻기 전에는 올리지 않고, 때가 안 된 곳은 묻지 않는다', async () => {
  const asked: string[] = [], now = Date.now();
  assert.equal(await answering(() => collectDue(['onlinetour'], now), asked), false);
  const first = asked.length;
  assert.ok(first > 0);
  assert.equal(await answering(() => collectDue(['onlinetour'], now + 5 * 60_000), asked), false);
  assert.equal(asked.length, first);
  // 한 번도 못 모은 판매처가 있으면 올리지 않고, 모두 한 번은 모았으면 지금 실패한 곳이 있어도 올려요.
  const sources: Partial<SourceStatus>[] = IDS.map((id) => ({ id, ok: false, count: 0, collectedAt: new Date(now).toISOString() }));
  const seed = () => writeFileSync(`${DIR}/deals.json.gz`, gzipSync(JSON.stringify({ deals: [], sources })));
  delete sources.find((s) => s.id === 'ttang')!.collectedAt;
  seed();
  assert.equal(await answering(() => collectDue(['onlinetour'], now + 60 * 60_000), asked), false);
  sources.find((s) => s.id === 'ttang')!.collectedAt = new Date(now).toISOString();
  seed();
  assert.equal(await answering(() => collectDue(['onlinetour'], now + 120 * 60_000), asked), true);
});

test('타이머는 저장소의 작업을 부르고, 거절당하면 알린다', async () => {
  const real = globalThis.fetch, calls: [string, RequestInit][] = [];
  let status = 204;
  globalThis.fetch = async (url, init) => { calls.push([String(url), init!]); return new Response(null, { status }); };
  try {
    const env = { REPO: 'someone/somewhere', GH_TOKEN: 't' };
    await timer.scheduled(undefined, env);
    const [url, init] = calls[0];
    assert.equal(url, 'https://api.github.com/repos/someone/somewhere/actions/workflows/refresh.yml/dispatches');
    assert.deepEqual([init.method, (init.headers as Record<string, string>).authorization, JSON.parse(init.body as string)], ['POST', 'Bearer t', { ref: 'main', inputs: { from: 'timer' } }]);
    status = 401;
    await assert.rejects(timer.scheduled(undefined, env), /401/);
  } finally { globalThis.fetch = real; }
});

test('땡처리닷컴은 절반만 읽혀도 지난 목록을 두고, 다른 곳은 30% 아래일 때만 둔다', () => {
  assert.equal(shrunk('ttang', 15800, 7450), true);
  assert.equal(shrunk('ttang', 15800, 15400), false);
  assert.equal(shrunk('myrealtrip', 912, 484), false);
  assert.equal(shrunk('myrealtrip', 912, 200), true);
  assert.equal(shrunk('ttang', 80, 1), false);
});
