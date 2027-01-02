import type { Hit, Leg, Query } from '../shared/types.ts';
import { addDays, diffDays, short } from '../shared/dates.ts';
import { leaveDays } from '../shared/leave.ts';
import { cityOf } from '../shared/places.ts';
import { homeward } from '../shared/search.ts';
import { SOURCES } from '../shared/sources.ts';
import { bagIn } from './filter.ts';
import { byLabel, cantSeat, checked, days, leaveLabel, man, pickDay, splitLabel, won } from './format.ts';
import type { Recheck } from './recheck.ts';
import type { Rooms } from './rooms.ts';

/** 한 칸에 두 줄이면 \n으로 나눠요. best는 그 줄에서 가장 나은 표예요. */
export interface CompareRow { name: string; cells: string[]; best?: boolean[] }
/** 표마다 따로 물어본 값. flight는 판매처에 이 인원으로 다시 확인한 항공 합계(fresh), bag은 그 답에 부치는 짐이 들어 있는지, missing은 다시 찾았더니 안 보이는지, stay는 묵는 동안 모두의 방값이에요. 묵을 날을 모르는 표는 비워요. */
export interface Cost { flight?: number; fresh?: boolean; bag?: boolean; missing?: boolean; stay?: number | 'asking' | 'failed' | 'none'; nights?: number; rooms?: string }

/** 표 하나의 다시 확인한 항공 값과 숙소 답으로 비교함에 적을 값을 만들어요. 숙소는 상세 화면과 같이 가장 싼 곳이에요. */
export function costOf({ hit, bag, state }: Recheck, { now, state: rooms, picks: [low] }: Rooms, people: number): Cost {
  const split = low?.split, one = split?.length === 1 && split[0][1] === 1;
  return {
    flight: hit && hit.price * people, fresh: state === 'found', bag, missing: state === 'missing' || state === 'expired' || state === 'failed',
    ...(now && { stay: rooms === 'ok' ? low.total : rooms, nights: now.nights, rooms: split && (one ? '객실 1개' : splitLabel(split)) }),
  };
}

const NEXT: Record<number, string> = { [-1]: '전날 도착', 1: '다음 날 도착', 2: '이틀 뒤 도착' };
const LOST = '가격 확인 필요', NO_STAY = { asking: '숙소 요금 확인 중', failed: '숙소 요금 조회 불가', none: '맞는 숙소가 없어요' };
const minutes = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3);

/** 현지에 내린 때부터 돌아오는 비행기가 뜰 때까지 */
function stayMinutes(h: Hit) {
  if (pickDay(h) || !h.ret || !h.out?.arr || !h.back?.dep) return;
  const n = diffDays(addDays(h.depart, h.out.arrDayOffset ?? 0), h.ret) * 1440 + minutes(h.back.dep) - minutes(h.out.arr);
  return n > 0 ? n : undefined;
}
export function stayTime(h: Hit) {
  const n = stayMinutes(h);
  return n ? `${Math.floor(n / 60)}시간${n % 60 ? ` ${n % 60}분` : ''}` : undefined;
}

/** 이 연차와 돌아올 시각으로는 못 가는 까닭. 갈 수 있으면 비어 있어요. */
export function fits(h: Hit, { leave, by }: Pick<Query, 'leave' | 'by'>) {
  const days = pickDay(h) ? undefined : leaveDays(h), arr = h.back?.arr, late = h.back?.arrDayOffset ?? 0;
  if ((leave !== undefined && days === undefined) || (by && !arr)) return '비행 시각을 몰라요';
  if (leave !== undefined && days! > leave) return `연차가 ${days}일 필요해요`;
  return by && h.ret && (late || arr! > by) ? `${short(addDays(h.ret, late))} ${arr}에 도착해요` : '';
}

/** 숙소를 잡을 때 챙길 것. 밤 10시 뒤에 내리면 늦은 입실을, 저녁 6시 뒤에 떠나면 마지막 날의 짐을 알려 줘요. */
export function stayTips(h: Hit) {
  if (pickDay(h) || !h.ret) return [];
  const arr = h.out?.arr, dep = h.back?.dep;
  return [arr && (arr >= '22:00' || arr < '06:00') && `${arr} 도착, 늦은 입실 확인`, dep && dep >= '18:00' && `${dep} 출발, 짐 맡길 곳 확인`].filter(Boolean);
}

/** 마감된 자리를 채울 표. 출발이 정해진 표를 도시마다 하나씩, 남은 표(have)와 사흘 안에 떠나는 것부터 싼 순서로 골라요. 한 도시만 찾았으면 떠나는 날마다 하나씩이에요. hits는 가격 낮은순이에요. */
export function similar(hits: Hit[], have: Hit[], n: number): Hit[] {
  const one = new Set(hits.map((h) => cityOf(h.to))).size === 1, key = (h: Hit) => (one ? h.depart : cityOf(h.to));
  const near = (h: Hit) => have.some((x) => Math.abs(diffDays(x.depart, h.depart)) <= 3), seen = new Set(have.map(key));
  const sure = hits.filter((h) => h.confirmed !== false && !pickDay(h));
  return [...sure.filter(near), ...sure.filter((h) => !near(h))].filter((h) => !seen.has(key(h)) && seen.add(key(h))).slice(0, n);
}

/** 고를 수 있는 모두의 총예산(원). 링크에 담겨 온 금액이 목록에 없으면 끼워 넣어요. */
export const caps = (people: number, cap?: number) => [...new Set([...[20, 30, 40, 50, 70, 100, 150].map((n) => n * 10000 * people), ...(cap ? [cap] : [])])].sort((a, b) => a - b);

/** 동행에게 골라 달라고 보내는 글. 숙소 값을 아는 표는 숙소까지 더해요. */
export const askText = (hits: Hit[], costs: Cost[], people: number, bag = false) => ['어느 일정이 좋으세요?', ...hits.map((h, i) => {
  const { flight = h.price * people, stay, missing } = costs[i] ?? {}, both = typeof stay === 'number' && !missing;
  const issue = cantSeat(h, people) || (missing && LOST);
  if (issue) return `${cityOf(h.to)} ${days(h)}, ${issue}`;
  const extra = bag && !(costs[i]?.bag ?? bagIn(h)) ? ' (수하물 별도 확인)' : '';
  return `${cityOf(h.to)} ${days(h)}, 항공${both ? '과 숙소' : ''} ${people > 1 ? `${people}명 ` : ''}${won(flight + (both ? stay : 0))}${extra}`;
})].join('\n');
/** 고른 표로 답장하는 글. 내가 쓸 수 있는 연차와 돌아올 시각을 골랐으면 함께 적어요. */
export const replyText = (h: Hit, { leave, by }: Pick<Query, 'leave' | 'by'>) =>
  [`${cityOf(h.to)} ${days(h)} 일정이 좋아요`, ...(leave !== undefined || by ? [`제 조건: ${[leave !== undefined && leaveLabel(leave), by && byLabel(by)].filter(Boolean).join(', ')}`] : [])].join('\n');

interface More { costs?: Cost[]; /** 항공과 숙소를 합친 총예산(원) */ cap?: number; /** 부치는 짐이 꼭 필요하면 true. 값에 짐이 들어 있는 표끼리만 가장 싼 값을 견줘요. */ bag?: boolean; /** 판매처가 안 알려 준 칸에 적을 말 */ ask?: (h: Hit) => string }
/** 견줄 항목. 표마다 같은 순서로 놓고, 판매처가 안 알려 준 것은 지어내지 않고 어디서 확인할지 적어요. */
export function compareRows(hits: Hit[], q: Pick<Query, 'adult' | 'child'>, today: string, { costs = [], cap, bag, ask = (h) => `${SOURCES[h.source].name}에서 확인` }: More = {}): CompareRow[] {
  const people = q.adult + q.child;
  const blocked = hits.map((h) => cantSeat(h, people) ? (h.seats !== undefined && h.seats < people ? '좌석 부족' : '최소 인원 미달') : '');
  const row = (name: string, cell: (h: Hit, i: number) => string | undefined): CompareRow => ({ name, cells: hits.map((h, i) => cell(h, i) || ask(h)) });
  /** 가장 작은 값에만 표시해요. 모두 같거나, 견줄 다른 표의 값을 모르면 표시하지 않아요. */
  const least = (r: CompareRow, value: (h: Hit, i: number) => number | undefined): CompareRow => {
    const all = hits.map((h, i) => blocked[i] || costs[i]?.missing ? undefined : value(h, i)), known = all.filter((n) => n !== undefined), min = Math.min(...known), differ = known.some((n) => n !== min);
    return { ...r, best: all.map((n) => n === min && differ) };
  };
  const leg = (h: Hit, day: string | undefined, l: Leg | undefined, go: string, plain: string) => {
    if (pickDay(h)) return `${short(h.depart < today ? today : h.depart)} ~ ${short(h.departTo)}\n가운데 골라요`;
    if (!day) return;
    return l?.dep ? [short(day), l.arr ? `${l.dep} → ${l.arr}` : `${l.dep} ${go}`, l.arr && NEXT[l.arrDayOffset ?? 0]].filter(Boolean).join('\n') : `${short(day)} ${plain}\n시각은 ${ask(h)}`;
  };
  const flight = (h: Hit, i: number) => costs[i]?.flight ?? h.price * people, stay = (i: number) => costs[i]?.stay, bagged = (h: Hit, i: number) => costs[i]?.bag ?? bagIn(h);
  const baggage = (h: Hit, i: number) => bag && !bagged(h, i) ? (bagged(h, i) === false ? '짐값 제외' : '짐값 미확인') : '';
  /** 안 보이는 표와, 짐이 꼭 필요할 때 짐 값을 더 내야 하거나 모르는 표는 가장 싼 값을 가릴 때 빼요. */
  const fair = (value: (h: Hit, i: number) => number | undefined) => (h: Hit, i: number) => (costs[i]?.missing || (bag && !bagged(h, i)) ? undefined : value(h, i));
  const tips = hits.map(stayTips);
  const both = (h: Hit, i: number) => { const s = stay(i); return typeof s === 'number' && !blocked[i] && !costs[i].missing ? flight(h, i) + s : undefined; };
  /** 숙소 값을 모르는 까닭 */
  const unknown = (h: Hit, i: number) => { const s = stay(i); return blocked[i] || (costs[i]?.missing ? LOST : typeof s === 'string' ? NO_STAY[s] : pickDay(h) ? '떠날 날을 골라야 나와요' : h.trip === 'oneway' ? '편도예요' : '묵을 날을 몰라요'); };
  const from = (h: Hit) => (h.priceIsFrom ? '~' : ''), stays = costs.some((c) => c.stay !== undefined);
  return [
    ...(stays ? [least(row(`항공·숙소 ${people}명 합계`, (h, i) => { const n = both(h, i); return n === undefined ? unknown(h, i) : [won(n) + from(h), baggage(h, i)].filter(Boolean).join('\n'); }), fair(both))] : []),
    ...(stays && cap ? [row(`총예산 ${man(cap)}까지`, (h, i) => { const n = both(h, i); return n === undefined ? '아직 몰라요' : baggage(h, i) ? '예산 충족 미정' : n > cap ? `${won(n - cap)} 넘어요` : `${won(cap - n)} 남아요`; })] : []),
    least(row(`항공 ${people}명`, (h, i) => blocked[i] || `${won(flight(h, i))}${from(h)}\n${costs[i]?.missing ? LOST : costs[i]?.fresh ? '인원 확인가' : '예약 전 확인'}`), fair(flight)),
    ...(stays ? [row('숙소', (h, i) => { const s = stay(i); return typeof s === 'number' ? `${won(s)}\n${costs[i].rooms}, ${costs[i].nights}박` : unknown(h, i); })] : []),
    least(row('쓰는 연차', (h) => { const n = pickDay(h) ? undefined : leaveDays(h); return n === undefined ? pickDay(h) ? '떠날 날에 따라 달라요' : '비행 시각을 몰라요' : `${n}일`; }), (h) => (pickDay(h) ? undefined : leaveDays(h))),
    row('가는 편', (h) => leg(h, h.depart, h.out, '출발', '출발')),
    row('오는 편', (h) => (h.trip === 'oneway' ? '편도예요' : leg(h, h.ret, h.back, '현지 출발', homeward(h.to)))),
    row('현지 체류', stayTime),
    ...(tips.some((t) => t.length) ? [row('숙소 잡을 때', (_, i) => tips[i].join('\n') || '따로 챙길 것이 없어요')] : []),
    row('출발 확정', (h) => (h.confirmed === undefined ? undefined : h.confirmed ? '확정' : '인원이 모여야 확정')),
    row('남은 좌석', (h, i) => (costs[i]?.missing ? '다시 확인 필요' : h.seats === undefined ? undefined : `${h.seats}석`)),
    row('부치는 짐', (h, i) => { const b = bagged(h, i); return b === undefined ? undefined : b ? '값에 들어 있어요' : '값에 없어요'; }),
    row('환불과 변경', (h) => SOURCES[h.source].refund),
    row('가격 확인', (h) => checked(h.collectedAt)),
  ];
}

/** 같은 출발편의 두 일정 중 하루 더 묵을 때의 비용. 숙박 일수와 실제 체류 시간을 구분해요. */
export function extraNight(hits: Hit[], costs: Cost[], people: number, bag = false) {
  const options = hits.flatMap((h, i) => {
    const c = costs[i], mins = stayMinutes(h);
    if (!c || typeof c.stay !== 'number' || !c.nights || !mins || c.missing || h.priceIsFrom ||
        cantSeat(h, people) || h.confirmed === false || !h.out?.flight || (bag && !(c.bag ?? bagIn(h)))) return [];
    return [{ h, nights: c.nights, mins, sum: (c.flight ?? h.price * people) + c.stay }];
  }).sort((a, b) => a.nights - b.nights);
  for (const a of options) {
    const b = options.find((x) => x.nights === a.nights + 1 && x.mins > a.mins &&
      a.h.from === x.h.from && a.h.to === x.h.to && a.h.depart === x.h.depart && a.h.out!.flight === x.h.out!.flight);
    if (!b) continue;
    const delta = Math.round(b.sum - a.sum), time = b.mins - a.mins;
    const duration = [time >= 60 && Math.floor(time / 60) + '시간', time % 60 && time % 60 + '분'].filter(Boolean).join(' ');
    return [cityOf(a.h.to) + ' ' + a.nights + '박 → ' + b.nights + '박', duration + ' 더 체류',
      people + '명 항공·숙소 ' + (!delta ? '같은 값' : won(Math.abs(delta)) + (delta > 0 ? ' 추가' : ' 절약'))].join(' · ');
  }
}
