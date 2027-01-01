import type { Query } from './types.ts';
import { weekendOf } from './leave.ts';

export interface QuickAsk {
  name: string; q: Query;
  /** 1인 예산(원). 0이면 따지지 않아요. */
  max: number;
}

/** 첫 화면의 바로 가기. 출발지와 인원은 고른 대로 두고 한 가지만 바꿔요. */
export function quickAsks(q: Query, today: string): QuickAsk[] {
  const { start, end, name } = weekendOf(today), any = { ...q, to: '' };
  return [
    { name, q: { ...any, dateMode: 'within', start, end }, max: 0 },
    ...(q.trip === 'round' ? [{ name: '연차 0일', q: { ...any, leave: 0 }, max: 0 }] : []),
    { name: '20만원 이하', q: any, max: 200000 },
  ];
}
