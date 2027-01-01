// 미리보기(npm run build:preview)에 담을 숙소를 모으고, 그때 추천된 숙소의 자리를 relay/spots.json에 더해요: node scripts/sample-stays.ts [도시마다 일정 몇 개] [어른 몇 명]
// 도시마다 처음에 보이는 싼 땡처리 표부터 물어요. 이미 받은 것은 다시 묻지 않아서, 멈췄다 다시 불러도 이어져요.
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import type { Query } from '../shared/types.ts';
import { addDays, todayKST } from '../shared/dates.ts';
import { CITIES } from '../shared/places.ts';
import { isBulk, search } from '../shared/search.ts';
import { askSizes, nightsOf, pickStays, plansFor, stayPath, type Found, type Where } from '../shared/stays.ts';
import { load } from '../server/store.ts';
import { findStays, placed, whereIs } from '../server/stays.ts';

const SAMPLE = 'data/stays.json.gz', SPOTS = 'relay/spots.json', today = todayKST(), each = Number(process.argv[2]) || 5, party = { adult: Number(process.argv[3]) || 1, child: 0 };
const read = <T>(file: string, f: (b: Buffer) => string): Record<string, T> => { try { return JSON.parse(f(readFileSync(file))); } catch { return {}; } };
const sample = Object.fromEntries(Object.entries(read<Found>(SAMPLE, (b) => gunzipSync(b).toString())).filter(([k, v]) => v.rooms && k.slice(5, 15) >= today && /\/\d$/.test(k))), spots = read<Where>(SPOTS, String);
const save = () => {
  for (const f of Object.values(sample)) f.rooms = placed(f.rooms, spots);
  writeFileSync(SAMPLE, gzipSync(JSON.stringify(sample)));
  writeFileSync(SPOTS, `{\n${Object.keys(spots).map((gid) => `${JSON.stringify(gid)}: ${JSON.stringify(spots[gid])}`).join(',\n')}\n}\n`);
};
/** 1분에 다섯 번까지라고 알려 주는 도구라서 천천히 물어요. 한 번 못 받은 것은 건너뛰고, 다음에 부를 때 다시 물어요. */
const ask = async (name: string, f: () => Promise<void>) => {
  try { await f(); save(); console.log(name); } catch (e) { console.log(name, String(e)); }
  await new Promise((r) => setTimeout(r, 5000));
};

const { deals } = await load(), q: Query = { trip: 'round', from: 'SEL', to: '', start: today, end: addDays(today, 30), dateMode: 'within', ...party, infant: 0, directOnly: false, sureOnly: false, bulkOnly: false, cheaperOnly: false };
const lists = CITIES.map((c) => {
  const hits = search(deals, { ...q, to: `city:${c.city}` }, today).sort((a, b) => +isBulk(b) - +isBulk(a) || a.price - b.price);
  return { bulk: hits.filter(isBulk).length, trips: [...new Map(hits.flatMap((h) => { const n = nightsOf(h); return n && n.in >= today ? [[stayPath(h.to, n.in, n.out, ''), h] as const] : []; })).keys()].slice(0, each) };
}).sort((a, b) => b.bulk - a.bulk);
// 표가 많은 도시부터, 도시마다 하나씩 돌아가며 물어요.
const sizes = askSizes(party), trips = Array.from({ length: each }, (_, i) => lists.flatMap((l) => l.trips[i] ?? [])).flat();
for (const trip of trips) for (const { size, guests } of sizes) if (!sample[trip + guests]) await ask(trip + guests, async () => { const [, code, from, to] = trip.split('/'); sample[trip + guests] = await findStays(code, from, to, size); });
const wanted = new Map<number, number>();
for (const trip of trips) {
  const found = sizes.flatMap(({ size, guests }) => (sample[trip + guests] ? [{ size, rooms: sample[trip + guests].rooms }] : []));
  for (const p of [false, true].flatMap((free) => pickStays(plansFor(found, party, free)))) if (!spots[p.gid]) wanted.set(p.gid, (wanted.get(p.gid) ?? 0) + 1);
}
console.log(`일정 ${trips.length}개, 자리를 물을 숙소 ${wanted.size}곳`);
for (const [gid] of [...wanted].sort((a, b) => b[1] - a[1])) await ask(`${gid}`, async () => { spots[gid] = await whereIs(gid); });
