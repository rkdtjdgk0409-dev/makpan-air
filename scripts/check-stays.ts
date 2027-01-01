// 올린 창구가 정말 숙소와 항공권을 받아 오는지 봐요: node scripts/check-stays.ts 창구주소. 창구를 올린 바로 뒤에 돌아요(.github/workflows/stays.yml).
import { addDays, todayKST } from '../shared/dates.ts';
import type { PartyFares } from '../shared/party.ts';
import { askSizes, pickStays, plansFor, stayPath, type Found, type Where } from '../shared/stays.ts';
import { splitLabel } from '../src/format.ts';

const base = process.argv[2].replace(/\/$/, ''), from = addDays(todayKST(), 14), to = addDays(from, 2);
/** 새로 올린 주소는 열리기까지 시간이 걸리고, 마이리얼트립은 자주 물으면 쉬라고 해서 몇 번 기다려 봐요. */
async function ask<T>(path: string) {
  for (let turn = 1; ; turn++) {
    const t = Date.now(), res = await fetch(base + path).catch((e: Error) => e), text = res instanceof Error ? String(res) : await res.text();
    if (!(res instanceof Error) && res.ok) return { data: JSON.parse(text) as T, sec: (Date.now() - t) / 1000, cors: res.headers.get('access-control-allow-origin'), kept: res.headers.get('cf-cache-status') };
    console.log(`${path} ${res instanceof Error ? '' : res.status} ${text.slice(0, 200)}`);
    if (turn === 5) return;
    await new Promise((r) => setTimeout(r, 15000));
  }
}
let bad = 0;
// 여럿이 탈 때의 합계를 다시 묻는 길. 두 판매처가 Cloudflare에서 온 물음에도 답해야 해요.
for (const source of ['myrealtrip', 'kiwi']) {
  const path = `/fly/${source}/PUS/KIX/${from}/${to}/2`, fares = await ask<PartyFares>(path), low = fares?.data.trips[0];
  if (!low || fares.cors !== '*') bad++;
  console.log(`${path} 항공권 ${fares?.data.trips.length ?? 0}개, ${fares?.sec.toFixed(1)}초, 가장 싼 것은 둘에 ${low?.price}원(${low?.airline} ${low?.key})`);
}
for (const [code, adult] of [['KIX', 5], ['DAD', 2], ['BKK', 2], ['CJU', 4]] as const) {
  const party = { adult, child: 0 }, lists = [];
  for (const { size, guests } of askSizes(party)) {
    const path = stayPath(code, from, to, guests), first = await ask<Found>(path), again = first && await ask<Found>(path);
    if (first) lists.push({ size, rooms: first.data.rooms });
    if (first?.cors !== '*') bad++;
    console.log(`${path} 숙소 ${first?.data.rooms.length ?? 0}곳, ${first?.sec.toFixed(1)}초(${first?.kept}), 다시 물으면 ${again?.sec.toFixed(1)}초(${again?.kept}), 읽을 수 있는 곳 ${first?.cors}`);
  }
  const picks = pickStays(plansFor(lists, party));
  if (picks.length < 3) bad++;
  console.log(`  ${adult}명: ${picks.map((p) => `${p.name} ${splitLabel(p.split)} ${p.total}원`).join(', ')}`);
  if (code === 'KIX' && picks[0]) { const at = await ask<Where>(`/${picks[0].gid}`); if (!at) bad++; console.log(`  ${picks[0].name}의 자리 ${at?.data.at}, ${at?.data.address}`); }
}
if (bad) { console.error(`${bad}가지가 안 돼요`); process.exit(1); }
