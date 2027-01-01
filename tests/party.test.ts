import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import relay from '../relay/worker.ts';
import { parseKiwi } from '../server/collectors/kiwi.ts';
import { parseMyrealtrip } from '../server/collectors/myrealtrip.ts';
import { addDays, todayKST } from '../shared/dates.ts';
import { matchParty, partyPath, type PartyFares } from '../shared/party.ts';
import type { Deal, Hit } from '../shared/types.ts';

const read = (n: string) => JSON.parse(readFileSync(new URL(`fixtures/${n}.json`, import.meta.url), 'utf8'));
const asHit = (d: Deal, o: Partial<Hit> = {}): Hit => ({ ...d, depart: d.departFrom, last: d.departTo, ret: addDays(d.departFrom, d.stayDays! - 1), ...o });
const two = { adult: 2, child: 0, infant: 0 };
const [mrt] = parseMyrealtrip(read('myrealtrip'), 'now').map((d) => asHit(d)), [kiwi] = parseKiwi(read('kiwi'), 'now').map((d) => asHit(d));

/** 검색 도구를 흉내 내고, 물은 것을 남겨요. */
async function pretend(answer: object, run: (ask: (path: string) => Promise<Response>, asked: { url: string; name: string; args: Record<string, unknown> }[]) => Promise<void>) {
  const real = globalThis.fetch, asked: { url: string; name: string; args: Record<string, unknown> }[] = [];
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith('/robots.txt')) return new Response('', { status: 404 });
    const { params } = JSON.parse(init!.body as string);
    asked.push({ url: String(url), name: params.name, args: params.arguments });
    return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: { structuredContent: answer } }));
  };
  try { await run((path) => relay.fetch(new Request(`https://stays.example${path}`), {}, { waitUntil: () => {} }), asked); } finally { globalThis.fetch = real; }
}
const out = addDays(todayKST(), 6), home = addDays(out, 3);

test('지금 인원으로 다시 물을 수 있는 표는 편명과 날짜를 아는 마이리얼트립과 Kiwi.com의 왕복 표다', () => {
  assert.deepEqual([partyPath(mrt, two), partyPath(kiwi, { adult: 2, child: 1, infant: 1 }), partyPath(mrt, { adult: 1, child: 0, infant: 1 })],
    ['/fly/myrealtrip/ICN/KIX/2027-01-01/2027-01-06/2', '/fly/kiwi/ICN/KIX/2027-01-01/2027-01-06/2-1-1', '/fly/myrealtrip/ICN/KIX/2027-01-01/2027-01-06/1-0-1']);
  const no: Partial<Hit>[] = [{ source: 'hanatour' }, { trip: 'oneway' }, { ret: undefined }, { departTo: '2027-02-01' }, { out: { dep: '10:00' } }, { back: undefined }];
  for (const o of no) assert.equal(partyPath({ ...mrt, ...o }, two), undefined);
});
test('창구는 마이리얼트립에 어른, 아이, 유아 수를 그대로 물어서 모두의 합계와 남은 좌석, 그 인원의 링크를 준다', async () => {
  await pretend({ result: { items: read('myrealtrip') } }, async (ask, asked) => {
    const res = await ask(`/fly/myrealtrip/PUS/TPE/${out}/${home}/2-1-1`), { at, trips } = await res.json() as PartyFares;
    assert.deepEqual([res.status, res.headers.get('access-control-allow-origin'), res.headers.get('cache-control')], [200, '*', 'public, max-age=600']);
    assert.ok(Date.now() - Date.parse(at) < 60_000);
    assert.deepEqual([asked[0].name, asked[0].args.origin, asked[0].args.destination, asked[0].args.departDate, asked[0].args.returnDate, asked[0].args.passengers], ['searchInternationalFlights', 'PUS', 'TPE', out, home, { adults: 2, children: 1, infants: 1 }]);
    const [t] = trips, [item] = read('myrealtrip');
    assert.deepEqual([t.key, t.price, t.seats, t.url, t.airline, t.out.dep, t.bag], ['RS379/RS302', item.price.total, 7, item.searchUrl, '에어서울', mrt.out!.dep, undefined]);
  });
});
test('창구는 Kiwi.com에도 그 날짜와 인원으로 묻고, 먼 곳만 갈아타는 표까지 찾는다', async () => {
  await pretend({ itineraries: read('kiwi') }, async (ask, asked) => {
    const { trips } = await (await ask(`/fly/kiwi/ICN/KIX/${out}/${home}/2`)).json() as PartyFares;
    await ask(`/fly/kiwi/ICN/CDG/${out}/${home}/2`);
    const dmy = (iso: string) => iso.split('-').reverse().join('/'), [a, b] = asked.map((x) => x.args);
    assert.deepEqual([asked[0].url, a.flyFrom, a.flyTo, a.departureDate, a.returnDate, a.adults, a.children, a.infants, a.max_sector_stopovers, b.max_sector_stopovers], ['https://mcp.kiwi.com/', 'ICN', 'KIX', dmy(out), dmy(home), 2, 0, 0, 0, 1]);
    assert.equal(trips[0].price, Math.round(read('kiwi')[0].price));
    assert.equal(typeof trips[0].bag, 'boolean');
  });
});
test('창구는 이상한 공항, 날짜, 인원은 묻지 않고 거절하고, 판매처가 답을 못 주면 다음에 다시 묻게 한다', async () => {
  await pretend({}, async (ask, asked) => {
    const at = (path: string) => `/fly/${path}`, days = `${out}/${home}`;
    for (const path of [`hanatour/PUS/TPE/${days}/2`, `kiwi/PUS/PUS/${days}/2`, `kiwi/XXX/TPE/${days}/2`, `kiwi/PUS/TPE/${home}/${out}/2`, `kiwi/PUS/TPE/${addDays(out, -30)}/${home}/2`, `kiwi/PUS/TPE/${days}`, `kiwi/PUS/TPE/${days}/0`, `kiwi/PUS/TPE/${days}/2-0`, `kiwi/PUS/TPE/${days}/1-0-2`, `kiwi/PUS/TPE/${days}/8-2`]) assert.deepEqual([path, (await ask(at(path))).status], [path, 400]);
    assert.equal(asked.length, 0);
  });
  await pretend(null as unknown as object, async (ask) => {
    const res = await ask(`/fly/kiwi/PUS/TPE/${out}/${home}/2`);
    assert.deepEqual([res.status, res.headers.get('cache-control')], [503, 'no-store']);
  });
});
test('편명이 같은 일정만 같은 표로 보고, 없으면 그 날짜의 가장 싼 일정을 알려 준다', () => {
  const trip = (key: string, price: number) => ({ key, price, airline: '', out: {}, back: {}, direct: true, url: '' }), fares = { at: 'now', trips: [trip('LJ577/LJ578', 599200), trip('RS379/RS302', 615000)] };
  assert.deepEqual(matchParty(mrt, fares), { trip: fares.trips[1] });
  assert.deepEqual(matchParty({ ...mrt, out: { flight: '에어서울 RS381' } }, fares), { low: fares.trips[0] });
  assert.deepEqual(matchParty(mrt, { at: 'now', trips: [] }), { low: undefined });
});
