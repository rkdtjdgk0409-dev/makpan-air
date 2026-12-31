import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { gunzipSync, gzipSync } from 'node:zlib';
import type { Deal } from '../shared/types.ts';
import { cityOf } from '../shared/places.ts';
import { SOURCES } from '../shared/sources.ts';
import { addDays, diffDays, todayKST } from '../shared/dates.ts';
import { distance, nightsOf, spanOf, STAY_CITIES, type Hotel, type Offer, type Stays } from '../shared/stays.ts';
import { askAll, callTool } from './mcp.ts';

const DIR = process.env.DATA_DIR ?? 'data', FILE = `${DIR}/stays.json.gz`;
/** 항공권 달력과 같은 검색 도구예요. 1분에 대여섯 번만 받아 줘서 10초에 한 번 묻고, 한 번 돌 때 이만큼만 물어요(약 7분). */
const MCP = 'https://mcp-servers.myrealtrip.com/mcp', GAP = 10_000, PER_RUN = 40;
/** 떠날 날이 이만큼 남은 표까지만, 반나절에 한 번 물어요. */
const DAYS = 45, KEEP = 12 * 3600_000;

interface Listed { gid: number; name: string; description: string; additionalPrice?: string; rating: number; reviewCount?: string; tags?: string[] }
const digits = (s = '') => Number(s.replace(/\D/g, ''));
const ROOMS = /^(호텔|리조트|아파트호텔|콘도|콘도 리조트)$/;

/** 많이 찾는 숙소 100곳 가운데 평점 4.3, 후기 30개가 넘는 방만 남겨요. 가장 싼 곳의 2.2배보다 비싼 방은 땡처리 손님에게 맞지 않고, 터무니없는 값도 섞여 있어서 빼요. */
export function parseStays(list: Listed[], nights: number, city: string) {
  const good = list.flatMap((s) => {
    // '3.5성급 · 호텔 · 다낭 시티 센터 · 다낭 · 베트남'. 성급과 동네는 없을 때도 있어요.
    const parts = s.description.split(' · ').map((t) => t.trim()), grade = parts[0].endsWith('성급') ? parts.shift()! : '';
    const [kind, ...where] = parts, night = digits(/세금포함 ([\d,]+)원/.exec(s.additionalPrice ?? '')?.[1]);
    if (!ROOMS.test(kind) || where.at(-2) !== city || !night || s.rating < 4.3 || digits(s.reviewCount) < 30) return [];
    const hotel: Hotel = { name: s.name.replace(/^\[.*?\]/, '').trim(), grade, area: where.length > 2 ? where[0] : '', rating: s.rating, reviews: digits(s.reviewCount) };
    return [{ gid: s.gid, hotel, total: night * nights, free: s.tags?.includes('무료취소') ? 1 : 0 as 0 | 1 }];
  }).sort((a, b) => a.total - b.total);
  const near = good.filter((g) => g.total <= good[0].total * 2.2);
  return { hotels: Object.fromEntries(near.map((g) => [g.gid, g.hotel])), offers: near.map((g): Offer => [g.gid, g.total, g.free as 0 | 1]) };
}

export interface Ask { city: string; in: string; out: string; nights: number }
/** 물어볼 도시와 날짜. 아직 모르는 날을 가까운 날부터, 그다음은 오래된 값부터예요. */
export function toAsk(deals: Deal[], stays: Stays, now: number): Ask[] {
  const today = todayKST(now), found = new Map<string, Ask>();
  for (const d of deals) {
    const city = cityOf(d.to), left = diffDays(today, d.departFrom);
    if (!STAY_CITIES[city] || !SOURCES[d.source].bulk || d.departFrom !== d.departTo || !d.stayDays || left < 1 || left > DAYS) continue;
    for (const n of nightsOf({ ...d, depart: d.departFrom, ret: addDays(d.departFrom, d.stayDays - 1) })) found.set(city + spanOf(n.in, n.out), { city, in: n.in, out: n.out, nights: n.nights });
  }
  const at = (a: Ask) => Date.parse(stays[a.city]?.dates[spanOf(a.in, a.out)]?.at ?? '') || 0;
  return [...found.values()].filter((a) => a.in >= today && now - at(a) >= KEEP).sort((a, b) => at(a) - at(b) || a.in.localeCompare(b.in) || a.out.localeCompare(b.out));
}

interface Detail { location?: { latitude: number; longitude: number; address?: string }; rooms?: { ratePlan?: { checkInTime?: string } }[] }

export async function loadStays(): Promise<Stays> {
  try { return JSON.parse(gunzipSync(await readFile(FILE)).toString()); } catch { return {}; }
}
export async function saveStays(stays: Stays) {
  await mkdir(DIR, { recursive: true });
  await writeFile(FILE + '.tmp', gzipSync(JSON.stringify(stays)));
  await rename(FILE + '.tmp', FILE);
}

/** 표에 맞는 날짜의 숙소 가격을 모아 stays.json.gz에 더해요. 위치와 입실 시각은 숙소마다 한 번만 물어요. */
export async function collectStays(deals: Deal[], limit = PER_RUN, now = Date.now(), gap = GAP) {
  const stays = await loadStays(), today = todayKST(now);
  /** 위치를 모르는 숙소를 몇 곳까지 물어요. 못 받아도 가격은 그대로 써서 멈추지 않아요. */
  const locate = async (most: number) => {
    const unknown = Object.entries(stays).flatMap(([city, s]) => Object.keys(s.hotels).filter((gid) => !s.hotels[gid].at).map((gid) => ({ city, gid })));
    const { found } = await askAll(unknown.slice(0, most), async ({ city, gid }) => {
      const d = await callTool<Detail>(MCP, 'getStayDetail', { gid: +gid, checkIn: addDays(today, 30), checkOut: addDays(today, 31), adultCount: 2 }, gap), hotel = stays[city].hotels[gid];
      if (d.location) {
        hotel.at = [d.location.latitude, d.location.longitude];
        hotel.address = d.location.address?.split(', ').filter((part) => !/^(VNM|베트남|\d+)$/.test(part)).join(', ');
      }
      hotel.checkIn = d.rooms?.[0]?.ratePlan?.checkInTime?.slice(0, 5);
    }).catch(() => ({ found: [] }));
    return found.length;
  };
  // 위치를 알아야 지도와 '공항에서 가까운 곳'이 나와서, 절반까지는 위치부터 물어요.
  const first = await locate(Math.floor(limit / 2)), jobs = toAsk(deals, stays, now).slice(0, limit - first);
  const days = await askAll(jobs, async (a) => {
    // 한 명과 두 명의 값이 거의 같아서 두 명이 쓰는 방 하나로 물어요.
    const { stays: list } = await callTool<{ stays?: Listed[] }>(MCP, 'searchStays', { keyword: a.city, checkIn: a.in, checkOut: a.out, adultCount: 2, isDomestic: false, size: 100 }, gap);
    const { hotels, offers } = parseStays(list ?? [], a.nights, a.city), city = (stays[a.city] ??= { hotels: {}, dates: {} });
    for (const [gid, h] of Object.entries(hotels)) city.hotels[gid] = { ...city.hotels[gid], ...h };
    city.dates[spanOf(a.in, a.out)] = { at: new Date().toISOString(), offers };
  });
  const spots = first + await locate(limit - first - jobs.length);
  // 지난 날짜와, 이제 어느 날에도 안 나오는 숙소는 지우고, 남은 숙소가 공항에서 얼마나 먼지 재요.
  for (const [city, s] of Object.entries(stays)) {
    s.dates = Object.fromEntries(Object.entries(s.dates).filter(([k]) => k.slice(0, 10) >= today));
    const used = new Set(Object.values(s.dates).flatMap((d) => d.offers.map(([gid]) => String(gid))));
    s.hotels = Object.fromEntries(Object.entries(s.hotels).filter(([gid]) => used.has(gid)));
    for (const h of Object.values(s.hotels)) if (h.at) h.km = distance(h.at, STAY_CITIES[city].airport.at);
  }
  await saveStays(stays);
  return { asked: jobs.length, failed: days.failed.length, spots };
}
