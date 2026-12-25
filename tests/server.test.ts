import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { gzipSync } from 'node:zlib';
import type { Deal } from '../shared/types.ts';

process.env.COLLECTOR_GAP_MS = '0';
const { parseHanatour, checkHanatour } = await import('../server/collectors/hanatour.ts');
const { parseOnlinetour, checkOnlinetour } = await import('../server/collectors/onlinetour.ts');
const { parseYbtour, parseYbtourDates, checkYbtour } = await import('../server/collectors/ybtour.ts');
const { collectTtang, checkTtang } = await import('../server/collectors/ttang.ts');
const { check } = await import('../server/check.ts');

const read = (n: string, ext = 'html') => readFileSync(new URL(`fixtures/${n}.${ext}`, import.meta.url), 'utf8');

/** 판매처 대신 정해 둔 답을 돌려줘요. asked에는 robots.txt를 뺀 요청 수가 쌓여요. */
async function answering<T>(body: string, run: () => Promise<T>, asked: string[] = []): Promise<T> {
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).endsWith('/robots.txt')) return new Response('', { status: 404 });
    asked.push(String(url));
    return new Response(body);
  };
  try { return await run(); } finally { globalThis.fetch = real; }
}

test('다시 확인하면 새 값을 주고, 목록에 없으면 마감, 빈 답이면 알 수 없다고 한다', async () => {
  const hana = read('hanatour', 'json'), online = read('onlinetour', 'json'), dates = read('ybtour-dates');
  const [h] = parseHanatour(JSON.parse(hana), 'JP', 'now');
  const [o] = parseOnlinetour(JSON.parse(online), 'AS', 'now');
  const [y] = parseYbtourDates(dates, parseYbtour(read('ybtour'), 'J1')[0], 'now').map((x) => x.deal);
  for (const [run, deal, body, empty] of [[checkHanatour, h, hana, '{"data":{"farLst":[]}}'], [checkOnlinetour, o, online, '{"data":{"list":[]}}'], [checkYbtour, y, dates, '<ul></ul>']] as const) {
    const old: Deal = { ...deal, price: 1, seats: 1, collectedAt: 'before' };
    const now = await answering(body, () => run(old));
    assert.deepEqual([now?.id, now?.price, now?.seats], [deal.id, deal.price, deal.seats]);
    assert.notEqual(now?.collectedAt, 'before');
    assert.equal(await answering(body, () => run({ ...old, id: `${deal.id}9` })), null);
    assert.equal(await answering(empty, () => run(old)), undefined);
  }
  // 켠 뒤 아직 한 바퀴를 안 돌았으면 땡처리닷컴은 물어볼 묶음을 몰라요.
  assert.equal(await checkTtang({ ...h, source: 'ttang', id: 'ttang-ICN-PQC-RT-1-5D-TW-2027-01-08' }), undefined);
});

test('땡처리닷컴은 모을 때 본 묶음의 날짜 화면만 다시 열어 확인한다', async () => {
  const list = read('ttang'), dates = read('ttang-dates'), asked: string[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).endsWith('/robots.txt')) return new Response('', { status: 404 });
    asked.push(String(url));
    return new Response(String(url).includes('fare_detail') ? dates : list);
  };
  try {
    const [first] = await collectTtang();
    const before = asked.length;
    assert.deepEqual([(await checkTtang({ ...first, price: 1 }))?.price, asked.length - before], [first.price, 1]);
    assert.equal(await checkTtang({ ...first, id: first.id.replace(/\d{4}-\d\d-\d\d$/, '2099-01-01') }), null);
  } finally { globalThis.fetch = real; }
});

test('같은 표는 5분 동안 한 번만 묻고, 일반 항공권은 묻지 않는다', async () => {
  const body = read('hanatour', 'json'), [h] = parseHanatour(JSON.parse(body), 'JP', 'now'), asked: string[] = [];
  await answering(body, () => Promise.all([check(h), check(h), check({ ...h, source: 'jejuair', id: 'jejuair-1' })]), asked);
  assert.equal(asked.length, 1);
});

test('검색 서버는 모르는 표와 이상한 주소를 거절하고, 허락한 사이트에만 답을 열어 준다', async (t) => {
  const dir = mkdtempSync(`${tmpdir()}/makpan-`), port = 8000 + Math.floor(Math.random() * 1000);
  const deal = { id: 'jejuair-1', source: 'jejuair', airline: '제주항공', from: 'ICN', to: 'KIX', departFrom: '2099-01-02', departTo: '2099-01-02', trip: 'oneway', price: 100000, url: 'https://example.com', collectedAt: new Date().toISOString() };
  writeFileSync(`${dir}/deals.json.gz`, gzipSync(JSON.stringify({ deals: [deal], sources: [] })));
  const server = spawn(process.execPath, ['server/index.ts'], { env: { ...process.env, DATA_DIR: dir, COLLECT: '0', HOST: '127.0.0.1', PORT: String(port), ALLOWED_ORIGINS: 'https://ours.example' } });
  t.after(() => server.kill());
  await new Promise((done) => server.stdout.once('data', done));
  const get = (path: string, origin = 'https://ours.example') => fetch(`http://127.0.0.1:${port}${path}`, { headers: { origin } });
  const health = await get('/api/health');
  assert.deepEqual([(await health.json()).total, health.headers.get('access-control-allow-origin')], [1, 'https://ours.example']);
  assert.equal((await get('/api/health', 'https://other.example')).headers.get('access-control-allow-origin'), null);
  assert.deepEqual(await (await get('/api/check?id=jejuair-1')).json(), { state: 'unknown' });
  assert.equal((await get('/api/check?id=nope')).status, 404);
  assert.equal((await get('//')).status, 400);
});
