import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { addDays, todayKST } from '../shared/dates.ts';
import { CITIES, DESTINATIONS } from '../shared/places.ts';
import { AIRPORT_AT } from '../shared/airports.ts';
import { airportOf, askSizes, distance, doorsOf, nightsOf, pickStays, plansFor, stayLink, stayPath, type Plan, type Room } from '../shared/stays.ts';
import type { Hit } from '../shared/types.ts';
import { findStays, parseStays } from '../server/stays.ts';
import relay from '../relay/worker.ts';

const listed = JSON.parse(readFileSync(new URL('fixtures/stays.json', import.meta.url), 'utf8'));
const hit = (o: Partial<Hit> = {}): Hit => ({
  id: 'a', source: 'hanatour', airline: '이스타항공', from: 'ICN', to: 'DAD', departFrom: '2027-01-05', departTo: '2027-01-05', depart: '2027-01-05', last: '2027-01-05', ret: '2027-01-09',
  trip: 'round', stayDays: 5, price: 299000, url: 'https://example.com', collectedAt: '2027-01-01T00:00:00Z', ...o,
});
const nights = (o: Partial<Hit>) => { const n = nightsOf(hit(o)); return n && [n.in.slice(5), n.out.slice(5), n.nights, n.early && '새벽 도착', n.leave && '새벽 출발', n.unsure && '시각 모름'].filter(Boolean); };

test('새벽에 도착하면 전날 밤부터, 새벽에 떠나면 전날까지 방을 잡는다', () => {
  // 1월 5일 20:55 인천 출발, 6일 00:20 도착, 9일 01:20 출발
  const out = { dep: '20:55', arr: '00:20', arrDayOffset: 1 }, back = { dep: '01:20', arr: '08:05' };
  assert.deepEqual(nights({ out, back }), ['01-05', '01-08', 3, '새벽 도착', '새벽 출발']);
  assert.deepEqual(nights({ out, back: { dep: '14:00', arr: '20:00' } }), ['01-05', '01-09', 4, '새벽 도착']);
  assert.deepEqual(nights({ out: { dep: '10:00', arr: '13:20' }, back }), ['01-05', '01-08', 3, '새벽 출발']);
});
test('해가 뜰 무렵에 내리면 그날부터, 첫차보다 일찍 나서면 되는 비행기면 떠나는 날 새벽까지 방을 잡는다', () => {
  // 마닐라 05:40 도착, 괌 05:40 출발
  assert.deepEqual(nights({ out: { dep: '02:40', arr: '05:40' }, back: { dep: '05:40' } }), ['01-05', '01-09', 4]);
  assert.deepEqual(nights({ out: { dep: '01:00', arr: '04:30' }, back: { dep: '03:30' } }), ['01-04', '01-08', 4, '새벽 도착', '새벽 출발']);
});
test('낮에 오가는 표는 도착한 날부터 돌아오는 날까지고, 비행 시각을 모르면 모른다고 알려 준다', () => {
  assert.deepEqual(nights({ out: { dep: '10:00', arr: '13:20' }, back: { dep: '14:20', arr: '20:25' } }), ['01-05', '01-09', 4]);
  assert.deepEqual(nights({}), ['01-05', '01-09', 4, '시각 모름']);
  // 밤 비행기로 다음 날 낮에 도착하면 도착한 날부터 세요.
  assert.deepEqual(nights({ out: { dep: '23:00', arr: '09:10', arrDayOffset: 1 }, back: { dep: '14:20' } }), ['01-06', '01-09', 3]);
});
test('묵을 밤이 없거나, 편도이거나, 떠날 날을 고르는 표에는 숙소를 찾지 않는다', () => {
  for (const o of [{ ret: undefined, stayDays: undefined }, { trip: 'oneway' as const, ret: undefined }, { ret: '2027-01-05', stayDays: 1 }, { departTo: '2027-01-20' }, { ret: '2027-01-06', out: { arr: '11:00' }, back: { dep: '01:00' } }]) assert.equal(nights(o), undefined);
});
const party = (adult: number, child = 0) => ({ adult, child });
test('검색한 인원이 한 객실에 묵는 값을 먼저 묻고, 셋부터는 나눠 묵을 2인실, 다섯부터는 3인실도 묻는다', () => {
  const asked = (adult: number, child = 0) => askSizes(party(adult, child)).map((a) => [a.size, a.guests]);
  assert.deepEqual([asked(1), asked(2), asked(3), asked(4), asked(5)], [[[1, '1']], [[2, '2']], [[3, '3'], [2, '2']], [[4, '4'], [2, '2']], [[5, '5'], [3, '3'], [2, '2']]]);
  // 아이는 아이로 물어야, 어른 둘과 한 침대를 쓰는 방이 빠지지 않아요.
  assert.deepEqual(asked(2, 1), [[3, '2-1'], [2, '2']]);
  // 주소를 고쳐 아홉 명이 넘으면 나눠 묵는 방만 물어요.
  assert.deepEqual(asked(9, 8), [[3, '3'], [2, '2']]);
});
const bed = (gid: number, total: number, o: Partial<Room> = {}): Room => ({ gid, name: `숙소${gid}`, grade: '', area: '', rating: 4.5, reviews: 100, total, free: true, ...o });
const plans = (lists: Record<number, Room[]>, who = party(5), free = false) => plansFor(Object.entries(lists).map(([size, rooms]) => ({ size: +size, rooms })), who, free).sort((a, b) => a.gid - b.gid).map((p) => [p.gid, p.total, p.split, p.free]);
test('숙소마다 한 객실에 모두 묵을 때와 방을 나눌 때를 견줘 싼 쪽으로 잡는다', () => {
  const lists = { 5: [bed(1, 155), bed(2, 105), bed(5, 150)], 3: [bed(1, 95), bed(3, 90), bed(5, 100)], 2: [bed(1, 52), bed(2, 70), bed(3, 30), bed(4, 70), bed(5, 50)] };
  assert.deepEqual(plans(lists), [
    [1, 147, [[3, 1], [2, 1]], true], [2, 105, [[5, 1]], true], [3, 90, [[2, 3]], true], [4, 210, [[2, 3]], true],
    // 값이 같으면 방이 적은 쪽이에요.
    [5, 150, [[5, 1]], true],
  ]);
  assert.deepEqual(plans({ 2: [bed(1, 50)] }, party(2)), [[1, 50, [[2, 1]], true]]);
  assert.deepEqual(plans({ 1: [bed(1, 50)] }, party(1)), [[1, 50, [[1, 1]], true]]);
  assert.deepEqual(plans({ 4: [], 2: [bed(1, 50)] }, party(4)), [[1, 100, [[2, 2]], true]]);
  assert.deepEqual(plans({ 7: [], 3: [bed(1, 70)], 2: [bed(1, 50)] }, party(7)), [[1, 170, [[3, 1], [2, 2]], true]]);
  // 3인실만 답이 왔으면 3인실로만 나눠요.
  assert.deepEqual(plans({ 5: [], 3: [bed(1, 70)] }), [[1, 140, [[3, 2]], true]]);
});
test('아이끼리만 자는 방이 생기게 나누지 않는다', () => {
  assert.deepEqual(plans({ 3: [bed(1, 500)], 2: [bed(1, 50), bed(2, 50)] }, party(1, 2)), [[1, 500, [[3, 1]], true]]);
  assert.deepEqual(plans({ 3: [bed(1, 500)], 2: [bed(1, 50)] }, party(2, 1)), [[1, 100, [[2, 2]], true]]);
});
test('출발이 정해지지 않은 표에는 나눈 방이 모두 무료로 취소되는 곳만 남긴다', () => {
  const lists = { 5: [bed(1, 300)], 3: [bed(1, 90, { free: false }), bed(2, 90, { free: false })], 2: [bed(1, 50), bed(2, 50)] };
  assert.deepEqual(plans(lists), [[1, 140, [[3, 1], [2, 1]], false], [2, 140, [[3, 1], [2, 1]], false]]);
  assert.deepEqual(plans(lists, party(5), true), [[1, 150, [[2, 3]], true], [2, 150, [[2, 3]], true]]);
});
test('숙소 목록은 그 도시의 평점 4, 후기 10개 이상인 방만 세금 포함 합계로 담는다', () => {
  // 후기 없는 솔 라이트, 호이안과 디엔반의 숙소, 값이 없는 노보텔은 빠져요.
  assert.deepEqual(parseStays(listed, 3, '다낭').map((r) => [r.name, r.total, r.free]), [
    ['퓨전 리조트 다낭', 749967, false], ['센터 호텔', 62667, true], ['아보라 부티크 호텔', 154725, true], ['플로렌스 호텔', 113241, true], ['반다 호텔', 237459, false], ['골든 로터스 호텔', 180624, false], ['코지 다낭 부티크 호텔', 259728, true],
  ]);
  assert.deepEqual(parseStays(listed, 3, '다낭')[3], { gid: 3665737, name: '플로렌스 호텔', grade: '3.5성급', area: '다낭 시티 센터', rating: 4.5, reviews: 176, total: 113241, free: true });
  assert.deepEqual(parseStays([], 3, '다낭'), []);
});
test('마이리얼트립이 다르게 적는 도시와, 나라 이름이 없는 국내 숙소도 알아본다', () => {
  const found = (city: string, ...where: string[]) => parseStays(where.map((w, i) => ({ ...listed[4], gid: i, description: `3성급 · 호텔 · ${w}` })), 1, city).map((r) => r.area);
  assert.deepEqual(found('제주', '안덕 · 서귀포', '제주 시내 · 제주시', '부산진구 · 부산'), ['안덕', '제주 시내']);
  assert.deepEqual(found('호찌민', '1군 · 호치민 · 베트남', '호치민 · 베트남'), ['1군', '']);
  assert.deepEqual(found('싱가포르', '오차드 · 싱가포르', '싱가포르'), ['오차드', '']);
  // 롬복 옆의 길리 트라왕안은 발리 공항에서 배로 가야 해서 빼요.
  assert.deepEqual(found('발리', '사누르 · 인도네시아', '꾸따 우타라 · 스미냑 · 인도네시아', '길리 트라왕안 · 인도네시아'), ['사누르', '꾸따 우타라']);
  assert.deepEqual(found('괌', '투몬 · 타무닝 · 괌', '데데도 · 괌'), ['투몬', '데데도']);
  // 섬이 많은 오키나와에서 미야코지마의 숙소는 비행기를 또 타야 해요.
  assert.deepEqual(found('오키나와', '나하 시티 센터 · 나하 · 일본', '온나 · 일본', '미야코지마 · 일본'), ['나하 시티 센터', '온나']);
  // 도시 이름이 같아도 공항에서 50km가 넘는 동네는 빼요. 깟바섬은 하이퐁, 백두산 아래는 옌지로 적혀 있어요.
  assert.deepEqual(found('하이퐁', '응오 꾸얜 · 하이퐁 · 베트남', '깟 하이 · 하이퐁 · 베트남'), ['응오 꾸얜']);
  assert.deepEqual(found('구이린', '시우펑 · 구이린 · 중국', '양숴 · 구이린 · 중국', '룽성 각족 자치현 · 구이린 · 중국'), ['시우펑']);
  assert.deepEqual(found('옌지', '옌볜 조선족 자치주 · 중국', '안투 현 · 옌볜 조선족 자치주 · 중국'), ['']);
});

const room = (name: string, total: number, rating: number, reviews: number, split: Plan['split'] = [[2, 1]]): Plan => ({ gid: total, name, grade: '', area: '', rating, reviews, total, free: true, split });
const names = (l: Plan[]) => pickStays(l).map((p) => [p.why, p.name]);
test('숙소는 싼 곳, 후기가 많은 곳, 평이 좋은 곳을 하나씩 겹치지 않게 고른다', () => {
  const l = [room('보통', 160, 4.6, 200), room('싼 곳', 90, 4.4, 900), room('많이 간 곳', 100, 4.5, 800), room('평 좋은 곳', 150, 4.9, 90), room('덜 좋은 곳', 20, 4.2, 5000)];
  assert.deepEqual(names(l), [['low', '싼 곳'], ['most', '많이 간 곳'], ['best', '평 좋은 곳']]);
  assert.deepEqual(names([]), []);
});
test('평이 좋은 곳이 세 곳도 안 되는 작은 도시에서는 기준을 조금 낮추고, 땡처리 손님에게 비싼 방은 싼 열 곳 밖이라 빠진다', () => {
  assert.deepEqual(names([room('가', 80, 4.4, 40), room('나', 60, 4, 12), room('다', 90, 4.1, 300)]), [['low', '나'], ['most', '다'], ['best', '가']]);
  const many = [room('궁전', 9000, 5, 9999), ...Array.from({ length: 10 }, (_, i) => room(`방${i}`, 100 + i, 4.5, 100 + i))];
  assert.deepEqual(names(many), [['low', '방0'], ['most', '방9'], ['best', '방8']]);
});
test('가장 싼 곳이 방을 나누는 곳이면, 한 객실에 다 같이 묵는 가장 싼 곳도 함께 보여 준다', () => {
  const two: Plan['split'] = [[3, 1], [2, 1]], one: Plan['split'] = [[5, 1]];
  const many = Array.from({ length: 12 }, (_, i) => room(`방${i}`, 100 + i, 4.5, 100 + i, two));
  // 싼 열 곳 밖에 있어도 보여 주지만, 두 배가 넘게 비싸면 견줄 것이 못 돼요.
  assert.deepEqual(names([...many, room('큰 방', 150, 4.4, 50, one), room('더 비싼 큰 방', 160, 4.9, 900, one)]), [['low', '방0'], ['one', '큰 방'], ['most', '방9'], ['best', '방8']]);
  assert.deepEqual(names([...many, room('궁전', 201, 4.4, 50, one)]).map(([why]) => why), ['low', 'most', 'best']);
  // 가장 싼 곳이 이미 한 객실이면 따로 고르지 않아요.
  assert.deepEqual(names([...many, room('큰 방', 90, 4.4, 50, one)]), [['low', '큰 방'], ['most', '방8'], ['best', '방7']]);
});
test('숙소 링크에는 날짜와 인원이 들어가고, 방을 나누는 곳은 방 크기마다 연다', () => {
  assert.equal(stayLink(3665737, '2027-01-05', '2027-01-08', { adult: 2, child: 0 }), 'https://accommodation.myrealtrip.com/union/products/3665737?checkIn=2027-01-05&checkOut=2027-01-08&adultCount=2&childCount=0');
  // 2인실만 있는 곳을 다섯 명으로 열면 방이 없다고 나와요.
  assert.deepEqual(doorsOf([[2, 3]], party(5)), [{ adult: 2, child: 0 }]);
  assert.deepEqual(doorsOf([[3, 1], [2, 1]], party(5)), [{ adult: 3, child: 0 }, { adult: 2, child: 0 }]);
  assert.deepEqual(doorsOf([[3, 1]], party(2, 1)), [{ adult: 2, child: 1 }]);
});
test('도착하는 공항마다 자리와 이름이 있다', () => {
  assert.deepEqual(DESTINATIONS.filter((d) => !AIRPORT_AT[d.code]).map((d) => d.code), []);
  assert.deepEqual(airportOf('KIX'), { name: '간사이공항', at: AIRPORT_AT.KIX, query: '간사이국제공항 KIX' });
  // 난바에서 간사이공항까지 35km쯤, 서울역에서 김포공항까지 16km쯤이에요.
  assert.ok(Math.abs(distance(AIRPORT_AT.KIX, [34.6661, 135.496]) - 35) < 3);
  assert.ok(Math.abs(distance(AIRPORT_AT.GMP, [37.5547, 126.9707]) - 16) < 2);
});

/** 검색 도구를 흉내 내고, 물은 것을 남겨요. */
async function pretend(answer: (name: string, args: Record<string, unknown>) => object, run: (ask: (path: string) => Promise<Response>, asked: Record<string, unknown>[]) => Promise<void>) {
  const real = globalThis.fetch, asked: Record<string, unknown>[] = [];
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith('/robots.txt')) return new Response('', { status: 404 });
    const { params } = JSON.parse(init!.body as string);
    asked.push(params.arguments);
    return new Response(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: 1, result: answer(params.name, params.arguments) })}\n\n`);
  };
  try { await run((path) => relay.fetch(new Request(`https://stays.example${path}`), {}, { waitUntil: (work) => { kept.push(work); } }), asked); } finally { globalThis.fetch = real; }
}
/** 물은 사람이 떠나도 끝까지 하겠다고 맡긴 일 */
const kept: Promise<unknown>[] = [];
const from = addDays(todayKST(), 5), to = addDays(from, 3), at = (code: string, guests = '2') => stayPath(code, from, to, guests);

test('숙소 창구는 도시와 날짜로 한 번 물어 답하고, 다른 주소의 앱도 읽을 수 있으며, 같은 것은 몇 시간 동안 다시 묻지 않게 한다', async () => {
  await pretend(() => ({ structuredContent: { stays: listed, pagination: { totalCount: 11 } } }), async (ask, asked) => {
    const res = await ask(at('DAD')), { at: seen, rooms } = await res.json() as { at: string; rooms: Room[] };
    assert.deepEqual([res.status, res.headers.get('access-control-allow-origin'), rooms.length], [200, '*', 7]);
    assert.ok(Date.now() - Date.parse(seen) < 60_000);
    // 자주 추천되는 숙소는 자리도 함께 알려 줘서, 따로 묻지 않아도 공항에서 얼마나 먼지 나와요.
    assert.deepEqual(rooms.filter((r) => r.where).map((r) => r.name).slice(0, 2), ['아보라 부티크 호텔', '플로렌스 호텔']);
    assert.ok(distance(rooms.find((r) => r.gid === 3665737)!.where!.at, AIRPORT_AT.DAD) < 5);
    assert.match(res.headers.get('cache-control')!, /^public, max-age=\d{4,}/);
    assert.deepEqual(asked.map(({ keyword, checkIn, checkOut, isDomestic }) => [keyword, checkIn, checkOut, isDomestic]), [['다낭', from, to, false]]);
  });
  // 공항이 둘인 도시는 한 주소로 모으고, 마이리얼트립이 못 알아듣는 이름은 바꿔서 물어요.
  assert.deepEqual([at('HND'), at('CJU', '2-1')], [`/NRT/${from}/${to}/2`, `/CJU/${from}/${to}/2-1`]);
  await pretend(() => ({ structuredContent: { stays: listed } }), async (ask, asked) => {
    for (const code of ['CRK', 'CJU', 'GMP']) await ask(at(code));
    assert.deepEqual(asked.map((a) => [a.keyword, a.isDomestic]), [['앙헬레스', false], ['제주', true], ['서울', true]]);
  });
});
test('숙소 창구는 어른과 아이 수를 그대로 전하고, 예전 앱이 인원 없이 물으면 두 명으로 본다', async () => {
  await pretend(() => ({ structuredContent: { stays: listed } }), async (ask, asked) => {
    for (const path of [at('DAD', '3'), at('DAD', '2-1'), `/DAD/${from}/${to}`]) assert.equal((await ask(path)).status, 200);
    assert.deepEqual(asked.map((a) => [a.adultCount, a.childCount]), [[3, 0], [2, 1], [2, 0]]);
  });
});
test('네 명부터는 한 객실에 다 같이 묵기 좋은 펜션, 아파트, 빌라도 함께 찾는다', async () => {
  const house = (gid: number, description: string) => ({ ...listed[4], gid, name: `집${gid}`, description }), houses = [house(1, '빌라 · 오행산 · 다낭 · 베트남'), house(2, '아파트 · 다낭 · 베트남'), house(3, '게스트하우스 · 다낭 · 베트남')];
  const answer = (_: string, a: Record<string, unknown>) => ({ structuredContent: { stays: (a.stayTypes as string[]).includes('HOTELS') ? listed : houses } });
  await pretend(answer, async (ask, asked) => {
    const { rooms } = await (await ask(at('DAD', '4'))).json() as { rooms: Room[] };
    assert.deepEqual(rooms.slice(7).map((r) => [r.name, r.kind, r.grade, r.area]), [['집1', '빌라', '', '오행산'], ['집2', '아파트', '', '']]);
    assert.deepEqual([rooms[0].kind, asked.length], [undefined, 2]);
    assert.ok(asked.every((a) => a.adultCount === 4));
    await ask(at('DAD', '3'));
    assert.equal(asked.length, 3);
  });
  // 집을 못 받아도 호텔은 보여 주되, 집이 빠진 답은 오래 기억하지 않아요.
  const keep = (res: Response) => Number(/max-age=(\d+)/.exec(res.headers.get('cache-control')!)![1]);
  await pretend((_, a) => ((a.stayTypes as string[]).includes('HOTELS') ? { structuredContent: { stays: listed } } : { isError: true, content: [{ type: 'text', text: '잠시 뒤에 다시' }] }), async (ask) => {
    const res = await ask(at('DAD', '2-2'));
    assert.equal(keep(res), 600);
    assert.equal((await res.json() as { rooms: Room[] }).rooms.length, 7);
  });
  await pretend(answer, async (ask) => { assert.ok(keep(await ask(at('DAD', '4'))) > 3600); });
  // 검색 도구가 쉬라고 하면 1분까지 기다려야 해서, 집이 많이 늦으면 호텔부터 보여 줘요.
  await pretend(answer, async () => {
    const real = globalThis.fetch;
    globalThis.fetch = async (url, init) => { if (String(init?.body).includes('PENSION')) await new Promise((r) => setTimeout(r, 300)); return real(url, init); };
    const { rooms, part } = await findStays('DAD', from, to, 4, 0, 20);
    assert.deepEqual([rooms.length, part], [7, true]);
  });
});
test('앱이 묻는 주소는 숙소 창구를 올리는 이름과 같고, 창구는 같은 물음의 답을 기억한다', () => {
  const made = JSON.parse(readFileSync('relay/wrangler.jsonc', 'utf8').replace(/^\/\/.*$/gm, ''));
  assert.ok(readFileSync('src/api.ts', 'utf8').includes(`https://${made.name}.makpanhub.workers.dev`));
  assert.deepEqual([made.cache, existsSync(`relay/${made.main}`)], [{ enabled: true }, true]);
  assert.ok(readFileSync('.github/workflows/stays.yml', 'utf8').includes('deploy --config relay/wrangler.jsonc'));
});
test('숙소 창구는 모르는 곳이나 이상한 날짜는 묻지 않고 거절한다', async () => {
  await pretend(() => ({}), async (ask, asked) => {
    const bad = ['/', '/favicon.ico', `/XXX/${from}/${to}`, `/DAD/${to}/${from}`, `/DAD/${from}/${from}`, `/DAD/${addDays(todayKST(), -2)}/${to}`, `/DAD/${from}/${addDays(from, 60)}`, `/DAD/${addDays(from, 700)}/${addDays(from, 703)}`, ...['0', '10', '2-0', '2-9', '둘', '2/1'].map((g) => at('DAD', g)), '/12345678901234567890'];
    for (const path of bad) assert.deepEqual([path, (await ask(path)).status], [path, 400]);
    assert.deepEqual(asked, []);
  });
});
test('숙소 창구는 물은 사람이 화면을 닫아도 끝까지 물어서, 다음 사람이 함께 멈추지 않게 한다', async () => {
  kept.length = 0;
  await pretend((_, a) => ({ structuredContent: { stays: a.keyword === '다낭' ? listed : [], pagination: { totalCount: 11 } } }), async (ask) => {
    assert.deepEqual([(await ask(at('DAD'))).status, (await ask(at('KIX'))).status, kept.length], [200, 503, 2]);
    // 실패한 일을 맡겨도 창구가 죽지 않아요.
    await Promise.all(kept);
  });
});
test('목록이 빈 채로 오면 수를 줄여 한 번 더 묻고, 그래도 비면 실패로 답해서 다음에 다시 묻게 한다', async () => {
  // 검색 도구는 안에서 시간이 넘으면, 숙소가 수천 곳이라면서 목록은 비워서 줘요. 같은 것을 또 물으면 빈 답을 기억했다가 그대로 줘요.
  await pretend((_, a) => ({ structuredContent: { stays: a.size === 100 ? [] : listed, pagination: { totalCount: 5854 } } }), async (ask, asked) => {
    assert.equal((await (await ask(at('DAD'))).json() as { rooms: Room[] }).rooms.length, 7);
    assert.equal(asked.length, 2);
  });
  await pretend(() => ({ structuredContent: { stays: [], pagination: { totalCount: 5854 } } }), async (ask) => {
    const res = await ask(at('DAD'));
    assert.deepEqual([res.status, res.headers.get('cache-control'), res.headers.get('access-control-allow-origin')], [503, 'no-store', '*']);
  });
  // 정말 한 곳도 없는 도시는 없다고 답해요.
  await pretend(() => ({ structuredContent: { stays: [], pagination: { totalCount: 0 } } }), async (ask, asked) => {
    const res = await ask(at('JMU'));
    assert.deepEqual([res.status, (await res.json() as { rooms: Room[] }).rooms, asked.length], [200, [], 1]);
  });
});
test('숙소 창구는 숙소 번호로 자리와 입실 시각을 알려 주고, 자리는 바뀌지 않아서 오래 기억하게 한다', async () => {
  const place = (address: string, rooms: object[] = [{ ratePlan: { checkInTime: '14:00:00' } }]) => ({ content: [{ type: 'text', text: JSON.stringify({ location: { latitude: 16.03514, longitude: 108.230485, address }, rooms }) }] });
  // 상세는 글자로만 답해요. 주소에 섞인 번호와 나라 이름은 틀린 것이 많아서 빼요.
  await pretend(() => place('Nai Nam 8, Hai Chau District, 8, Da Nang, VNM, 베트남, 550000'), async (ask, asked) => {
    const res = await ask('/3665737');
    assert.deepEqual(await res.json(), { at: [16.03514, 108.230485], address: 'Nai Nam 8, Hai Chau District, Da Nang', checkIn: '14:00' });
    assert.ok(Number(/max-age=(\d+)/.exec(res.headers.get('cache-control')!)![1]) > 7 * 86400);
    assert.equal(asked[0].gid, 3665737);
  });
  await pretend(() => place('1-2-13 Minatomachi, Naniwa-ku, Osaka, Osaka, 일본, 556-0017', []), async (ask) => {
    assert.deepEqual(await (await ask('/3578504')).json(), { at: [16.03514, 108.230485], address: '1-2-13 Minatomachi, Naniwa-ku, Osaka' });
  });
  await pretend(() => place('대한민국 제주특별자치도 서귀포시 안덕면 신화역사로304번길 38, 63522'), async (ask) => {
    assert.equal((await (await ask('/2680715')).json() as { address: string }).address, '대한민국 제주특별자치도 서귀포시 안덕면 신화역사로304번길 38');
  });
  await pretend(() => ({ isError: true, content: [{ type: 'text', text: '잠시 뒤에 다시' }] }), async (ask) => { assert.equal((await ask('/1')).status, 503); });
});
test('숙소 창구에 물을 수 있는 도시에는 모두 이름이 있다', () => {
  for (const c of CITIES) assert.match(at(c.codes.at(-1)!), new RegExp(`^/${c.codes[0]}/`));
});
