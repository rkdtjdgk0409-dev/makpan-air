import type { Hit, Query } from '../shared/types.ts';
import { addDays } from '../shared/dates.ts';
import { place } from '../shared/places.ts';
import { askSizes, nightsOf, pickStays, plansFor, stayPath, type Choice, type Found, type Nights, type Plan } from '../shared/stays.ts';

type Party = Pick<Query, 'adult' | 'child'>;
type Asked = { size: number; path: string }[];
/** 창구의 답. 기다리는 중이면 undefined, 받지 못했으면 null이에요. */
type Got = Record<string, Found | null | undefined>;
/** 표 하나의 숙소를 찾으려고 물을 것. 묵을 날을 모르거나 그 밤이 이미 지났으면 비어 있어요. */
export interface RoomAsk { now?: Nights; sizes: Asked }
export interface Rooms {
  now?: Nights; people: number; picks: Choice[]; state: 'asking' | 'failed' | 'none' | 'ok';
  /** 방 크기 가운데 일부를 아직 기다리거나(waiting) 받지 못했어요(missed) */
  part?: 'waiting' | 'missed';
  /** 값을 물어본 시각 */
  at?: string;
}

export function roomAsk(h: Hit, q: Party, today: string): RoomAsk {
  const trip = nightsOf(h), now = trip && trip.in >= today && place(h.to) ? trip : undefined;
  return { now, sizes: now ? askSizes(q).map(({ size, guests }) => ({ size, path: stayPath(h.to, now.in, now.out, guests) })) : [] };
}
const listsOf = (sizes: Asked, got: Got) => sizes.flatMap(({ size, path }) => { const found = got[path]; return found ? [{ size, ...found }] : []; });

/** 온 답으로 고른 숙소. 방 크기마다 따로 물어서, enough면 다 오지 않아도 온 것부터 보여 줘요. */
export function roomsOf(h: Hit, q: Party, { now, sizes }: RoomAsk, got: Got, enough = false): Rooms {
  const waiting = sizes.some((s) => got[s.path] === undefined), lists = listsOf(sizes, got), asking = waiting && !(enough && lists.length);
  const picks = asking ? [] : pickStays(plansFor(lists, q, h.confirmed === false));
  return {
    now, people: q.adult + q.child, picks, state: asking ? 'asking' : !lists.length ? 'failed' : picks.length ? 'ok' : 'none',
    part: asking || lists.length === sizes.length || !lists.length ? undefined : waiting ? 'waiting' : 'missed', at: lists.map((l) => l.at).sort()[0],
  };
}

/** 새벽에 떠나서 전날 나오는 일정을, 마지막 밤까지 묵는 것으로 다시 물을 것. 고른 숙소의 방 크기만 물어요. */
export function lastNight(h: Hit, q: Party, { now }: RoomAsk, picks: Pick<Plan, 'split'>[]) {
  if (!now?.leave || !picks.length) return;
  const out = addDays(now.out, 1), used = new Set(picks.flatMap((p) => p.split.map(([size]) => size)));
  return { nights: now.nights + 1, sizes: askSizes(q).filter((s) => used.has(s.size)).map(({ size, guests }) => ({ size, path: stayPath(h.to, now.in, out, guests) })) };
}
/** 마지막 밤까지 같은 숙소의 같은 방에 묵는 합계. 그 답에 없는 숙소는 비어 있어요. */
export function nightSum({ gid, split }: Pick<Plan, 'gid' | 'split'>, { sizes }: { sizes: Asked }, got: Got): number | 'asking' | undefined {
  const asked = sizes.filter((s) => split.some(([size]) => size === s.size));
  if (asked.some((s) => got[s.path] === undefined)) return 'asking';
  const lists = listsOf(asked, got), each = split.map(([size, count]) => (lists.find((l) => l.size === size)?.rooms.find((r) => r.gid === gid)?.total ?? NaN) * count), sum = each.reduce((a, b) => a + b, 0);
  return Number.isNaN(sum) ? undefined : sum;
}
