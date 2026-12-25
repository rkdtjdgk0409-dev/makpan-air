import raw from '../data/observed.json' with { type: 'json' };
import type { RegularFare } from './types.ts';

type FareRow = [string, string, string, string, string, number];
const KEEP = 14 * 86400_000;

/** 대한항공 공개 페이지에서 직접 확인해 적어 둔 운임이에요. 실시간 값이 아니라서 2주가 지나면 숨겨요. */
export const observedRegular = (now = Date.now()): RegularFare[] =>
  now - Date.parse(raw.collectedAt) > KEEP ? [] : (raw.regular as FareRow[]).map(([seller, from, to, depart, ret, price]) => ({
    seller, from, to, depart, ret, price, collectedAt: raw.collectedAt,
  }));
