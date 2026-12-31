import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nightsOf, pickStays, roomsFor, stayLink, type StayCity } from '../shared/stays.ts';
import type { Deal, Hit } from '../shared/types.ts';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'stays-'));
const { collectStays, loadStays, parseStays, saveStays, toAsk } = await import('../server/stays.ts');

const listed = JSON.parse(readFileSync(new URL('fixtures/stays.json', import.meta.url), 'utf8'));
const hit = (o: Partial<Hit> = {}): Hit => ({
  id: 'a', source: 'hanatour', airline: '이스타항공', from: 'ICN', to: 'DAD', departFrom: '2027-01-05', departTo: '2027-01-05', depart: '2027-01-05', last: '2027-01-05', ret: '2027-01-09',
  trip: 'round', stayDays: 5, price: 299000, url: 'https://example.com', collectedAt: '2027-01-01T00:00:00Z', ...o,
});
const nights = (o: Partial<Hit>) => nightsOf(hit(o)).map((n) => [n.kind, n.in.slice(5), n.out.slice(5), n.nights]);

test('새벽에 도착하고 새벽에 떠나는 표는 방을 잡을 밤이 세 가지다', () => {
  // 1월 5일 20:55 인천 출발, 6일 00:20 도착, 9일 01:20 출발
  const out = { dep: '20:55', arr: '00:20', arrDayOffset: 1 }, back = { dep: '01:20', arr: '08:05' };
  assert.deepEqual(nights({ out, back }), [['save', '01-06', '01-08', 2], ['rest', '01-05', '01-08', 3], ['last', '01-05', '01-09', 4]]);
  assert.deepEqual(nights({ out, back: { dep: '14:00', arr: '20:00' } }), [['save', '01-06', '01-09', 3], ['rest', '01-05', '01-09', 4]]);
  assert.deepEqual(nights({ out: { dep: '10:00', arr: '13:20' }, back }), [['early', '01-05', '01-08', 3], ['last', '01-05', '01-09', 4]]);
});
test('낮에 오가는 표는 도착한 날부터 돌아오는 날까지고, 비행 시각을 모르면 모른다고 알려 준다', () => {
  assert.deepEqual(nights({ out: { dep: '10:00', arr: '13:20' }, back: { dep: '14:20', arr: '20:25' } }), [['plain', '01-05', '01-09', 4]]);
  assert.deepEqual(nights({}), [['unknown', '01-05', '01-09', 4]]);
  // 밤 비행기로 다음 날 낮에 도착하면 도착한 날부터 세요.
  assert.deepEqual(nights({ out: { dep: '23:00', arr: '09:10', arrDayOffset: 1 }, back: { dep: '14:20' } }), [['plain', '01-06', '01-09', 3]]);
  assert.deepEqual([nights({ ret: undefined, stayDays: undefined }), nights({ trip: 'oneway', ret: undefined }), nights({ ret: '2027-01-05', stayDays: 1 })], [[], [], []]);
});
test('방은 두 명에 하나씩 세고, 유아는 세지 않는다', () => {
  assert.deepEqual([[1, 0], [2, 0], [2, 1], [4, 0], [5, 0]].map(([adult, child]) => roomsFor({ adult, child })), [1, 1, 2, 2, 3]);
});
test('숙소 목록은 그 도시의 평점 4.3, 후기 30개 이상인 방만 세금 포함 합계로 담는다', () => {
  const { hotels, offers } = parseStays(listed, 3, '다낭');
  // 센터 호텔(4.1점), 솔 라이트(후기 없음), 호이안의 숙소, 값이 없는 곳, 가장 싼 곳의 2.2배가 넘는 곳은 빠져요.
  assert.deepEqual(offers.map(([gid, total, free]) => [hotels[gid].name, total, free]), [['플로렌스 호텔', 113241, 1], ['아보라 부티크 호텔', 154725, 1], ['골든 로터스 호텔', 180624, 0], ['반다 호텔', 237459, 0]]);
  assert.deepEqual(hotels[offers[0][0]], { name: '플로렌스 호텔', grade: '3.5성급', area: '다낭 시티 센터', rating: 4.5, reviews: 176 });
  assert.deepEqual(parseStays([], 3, '다낭'), { hotels: {}, offers: [] });
});
test('숙소는 싼 곳, 공항에서 가까운 곳, 평이 좋은 곳을 하나씩 겹치지 않게 고른다', () => {
  const h = (name: string, rating: number, km?: number) => ({ name, grade: '', area: '', rating, reviews: 100, km });
  const city: StayCity = { hotels: { 1: h('싼 곳', 4.4, 2), 2: h('가까운 곳', 4.5, 3), 3: h('평 좋은 곳', 4.9, 9), 4: h('보통', 4.6, 8) }, dates: { '2027-01-05~2027-01-08': { at: 'now', offers: [[1, 90000, 1], [2, 100000, 0], [3, 150000, 1], [4, 160000, 1]] } } };
  const names = (free = false) => pickStays(city, '2027-01-05', '2027-01-08', free)?.picks.map((p) => [p.why, p.hotel.name]);
  assert.deepEqual(names(), [['low', '싼 곳'], ['near', '가까운 곳'], ['best', '평 좋은 곳']]);
  // 출발이 정해지지 않은 표에는 무료취소 되는 방만 보여 줘요.
  assert.deepEqual(names(true), [['low', '싼 곳'], ['near', '보통'], ['best', '평 좋은 곳']]);
  assert.equal(pickStays(city, '2027-01-05', '2027-01-09'), undefined);
  assert.equal(pickStays(undefined, '2027-01-05', '2027-01-08'), undefined);
});
test('숙소 링크에는 날짜와 인원이 들어간다', () => {
  assert.equal(stayLink(3665737, '2027-01-05', '2027-01-08', { adult: 2, child: 0 }), 'https://accommodation.myrealtrip.com/union/products/3665737?checkIn=2027-01-05&checkOut=2027-01-08&adultCount=2&childCount=0');
});
test('숙소 가격은 아직 모르는 날짜, 오래된 날짜 순서로 묻고, 하루의 절반이 안 지난 값은 다시 묻지 않는다', () => {
  const now = Date.parse('2027-01-01T00:00:00Z'), hour = 3600_000;
  const deal = (day: string, o: Partial<Deal> = {}): Deal => ({ ...hit(), departFrom: day, departTo: day, stayDays: 4, ...o });
  const deals = [deal('2027-01-20'), deal('2027-01-10'), deal('2027-01-10', { id: 'b' }), deal('2027-01-12'), deal('2027-01-13'), deal('2027-01-14', { source: 'kiwi' }), deal('2027-01-15', { to: 'KIX' }), deal('2027-03-20')];
  const at = (h: number) => ({ at: new Date(now - h * hour).toISOString(), offers: [] });
  const stays = { 다낭: { hotels: {}, dates: { '2027-01-12~2027-01-15': at(30), '2027-01-13~2027-01-16': at(3) } } };
  assert.deepEqual(toAsk(deals, stays, now).map((a) => [a.city, a.in, a.out]), [['다낭', '2027-01-10', '2027-01-13'], ['다낭', '2027-01-20', '2027-01-23'], ['다낭', '2027-01-12', '2027-01-15']]);
});
test('숙소 모으기는 목록을 묻고 위치는 숙소마다 한 번만 물으며, 지난 날짜와 안 쓰는 숙소를 지운다', async () => {
  const real = globalThis.fetch, asked: string[] = [];
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith('/robots.txt')) return new Response('', { status: 404 });
    const { params } = JSON.parse(init!.body as string);
    asked.push(`${params.name} ${params.arguments.gid ?? params.arguments.checkIn}`);
    // 상세는 글자로만 답해요.
    const detail = { location: { latitude: 16.03514, longitude: 108.230485, address: 'Nai Nam 8, Hai Chau District, 8, Da Nang, VNM, 베트남, 550000' }, rooms: [{ ratePlan: { checkInTime: '14:00:00' } }] };
    const result = params.name === 'searchStays' ? { structuredContent: { stays: listed } } : { content: [{ type: 'text', text: JSON.stringify(detail) }] };
    return new Response(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: 1, result })}\n\n`);
  };
  try {
    const now = Date.parse('2027-01-01T00:00:00Z'), deals: Deal[] = [{ ...hit(), departFrom: '2027-01-05', departTo: '2027-01-05', stayDays: 4 }];
    assert.deepEqual(await collectStays(deals, 3, now, 0), { asked: 1, failed: 0, spots: 2 });
    const { 다낭: city } = await loadStays();
    assert.deepEqual(Object.keys(city.dates), ['2027-01-05~2027-01-08']);
    // 지도에 찍을 위치와, 구글 지도에서 찾을 주소도 남겨요. 주소에 섞인 번호와 나라 이름은 틀린 것이 많아서 빼요.
    assert.deepEqual(Object.values(city.hotels).filter((h) => h.at).map((h) => [h.at, h.address, h.km, h.checkIn]), Array(2).fill([[16.03514, 108.230485], 'Nai Nam 8, Hai Chau District, Da Nang', 3.8, '14:00']));
    // 공항 위치를 고치면, 이미 위치를 아는 숙소의 거리도 다음번에 다시 재요.
    for (const h of Object.values(city.hotels)) if (h.at) h.km = 99;
    await saveStays({ 다낭: city });
    // 물을 날짜가 남아 있어도 절반까지는 위치부터 물어요. 위치를 알아야 지도와 '공항에서 가까운 곳'이 나와요.
    const more = [...deals, { ...deals[0], id: 'b', departFrom: '2027-01-06', departTo: '2027-01-06' }];
    assert.deepEqual(await collectStays(more, 2, now + 60_000, 0), { asked: 1, failed: 0, spots: 1 });
    assert.deepEqual(asked.slice(3).map((a) => a.split(' ')[0]), ['getStayDetail', 'searchStays']);
    // 값이 새것이면 날짜는 안 묻고, 남은 숙소의 위치만 이어서 물어요. 떠난 뒤에는 모두 지워요.
    await collectStays(more, 9, now + 60_000, 0);
    assert.deepEqual(asked.filter((a) => a.startsWith('searchStays')), ['searchStays 2027-01-05', 'searchStays 2027-01-06']);
    assert.equal(new Set(asked).size, asked.length);
    assert.deepEqual([...new Set(Object.values((await loadStays()).다낭.hotels).map((h) => h.km))], [3.8]);
    await collectStays([], 9, Date.parse('2027-01-07T00:00:00Z'), 0);
    assert.deepEqual(await loadStays(), { 다낭: { hotels: {}, dates: {} } });
  } finally { globalThis.fetch = real; }
});
test('숙소 위치를 하나도 못 받아도 모은 가격은 남는다', async () => {
  const real = globalThis.fetch, many = Array.from({ length: 24 }, (_, i) => ({ ...listed.find((s: { gid: number }) => s.gid === 3665737), gid: i + 1 }));
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith('/robots.txt')) return new Response('', { status: 404 });
    const result = JSON.parse(init!.body as string).params.name === 'searchStays' ? { structuredContent: { stays: many } } : { isError: true, content: [{ type: 'text', text: '잠시 뒤에 다시' }] };
    return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result }));
  };
  try {
    const deals: Deal[] = [{ ...hit(), departFrom: '2027-01-05', departTo: '2027-01-05', stayDays: 4 }];
    assert.deepEqual(await collectStays(deals, 40, Date.parse('2027-01-01T00:00:00Z'), 0), { asked: 1, failed: 0, spots: 0 });
    assert.equal((await loadStays()).다낭.dates['2027-01-05~2027-01-08'].offers.length, 24);
  } finally { globalThis.fetch = real; }
});
