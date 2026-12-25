import type { Deal, SourceId } from '../shared/types.ts';
import { checkHanatour } from './collectors/hanatour.ts';
import { checkOnlinetour } from './collectors/onlinetour.ts';
import { checkTtang } from './collectors/ttang.ts';
import { checkYbtour } from './collectors/ybtour.ts';

/** 새 값의 표, 마감이면 null, 알 수 없으면 undefined */
export type Checked = Deal | null | undefined;
const CHECKERS: Partial<Record<SourceId, (d: Deal) => Promise<Checked>>> = { hanatour: checkHanatour, onlinetour: checkOnlinetour, ttang: checkTtang, ybtour: checkYbtour };
/** 같은 표는 5분 동안 다시 묻지 않고, 판매처마다 한꺼번에 세 개까지만 물어요. 누가 주소를 마구 불러도 판매처에 요청이 몰리지 않게요. */
const KEEP = 5 * 60_000, BUSY = 3;
const kept = new Map<string, { at: number; got: Promise<Checked> }>();
const running = new Map<SourceId, number>();

/** 손님이 표를 열면 그 표를 파는 곳에 지금 값을 다시 물어요. apply는 정말로 새로 물어서 답을 알게 됐을 때만 불러요. */
export function check(deal: Deal, apply?: (now: Deal | null) => void): Promise<Checked> {
  const old = kept.get(deal.id);
  if (old && Date.now() - old.at < KEEP) return old.got;
  const ask = CHECKERS[deal.source], busy = running.get(deal.source) ?? 0;
  if (!ask || busy >= BUSY) return Promise.resolve(undefined);
  running.set(deal.source, busy + 1);
  const got = ask(deal).then((now) => { if (now !== undefined) apply?.(now); return now; }).catch(() => undefined)
    .finally(() => running.set(deal.source, running.get(deal.source)! - 1));
  // shortcut: 5천 개가 쌓이면 통째로 비워요. 손님이 그만큼 많아지면 오래된 것부터 지워요.
  if (kept.size >= 5000) kept.clear();
  kept.set(deal.id, { at: Date.now(), got });
  return got;
}
