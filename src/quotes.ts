import { partyPath, type PartyFares } from '../shared/party.ts';
import type { Hit, Query } from '../shared/types.ts';
import { byLow } from '../shared/search.ts';
import { cantSeat } from './format.ts';
import { recheck, type Recheck } from './recheck.ts';

// 노선 전체의 답을 저장하고 편명은 그 안에서 매번 맞춰요. 검색용 원본은 절대 고치지 않아요.
type Entry = { pending?: boolean; data?: PartyFares; failed?: boolean; until: number };
const LIFE = 600_000;
const originals = new WeakMap<Hit, { hit: Hit; label: string }>();
export const original = (h: Hit) => originals.get(h)?.hit ?? h;
export const priceNote = (h: Hit) => originals.get(h)?.label;

export class Quotes {
  private entries = new Map<string, Entry>();
  private version = 0;
  private listeners = new Set<() => void>();
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  snapshot = () => this.version;
  private notify() { this.version++; this.listeners.forEach((fn) => fn()); }

  async ask(path: string, load: (path: string) => Promise<PartyFares>, now = Date.now) {
    const prev = this.entries.get(path);
    if (prev?.pending) return;
    const entry: Entry = { ...prev, pending: true, until: prev?.until ?? 0 };
    this.entries.set(path, entry);
    this.notify();
    try {
      const data = await load(path), at = Date.parse(data.at);
      if (!Number.isFinite(at) || !Array.isArray(data.trips) || (entry.data && at < Date.parse(entry.data.at))) throw Error('old fare');
      entry.data = data;
      entry.failed = false;
      entry.until = Math.min(at, now()) + LIFE;
    } catch {
      entry.failed = true;
    }
    entry.pending = false;
    this.notify();
    // 다른 화면으로 옮겨도 만료를 알리고, 재조회한 값은 이전 타이머가 건드리지 않아요.
    const remaining = entry.until - now();
    if (remaining > 0) {
      const t = setTimeout(() => { if (this.entries.get(path) === entry) this.notify(); }, remaining + 1);
      if (typeof t === 'object') t.unref?.();
    }
    while (this.entries.size > 64) this.entries.delete(this.entries.keys().next().value!);
  }

  get(h: Hit, q: Query, now = Date.now()): Recheck {
    const raw = original(h), path = partyPath(raw, q);
    if (!path) return { state: 'none' };
    const e = this.entries.get(path);
    if (!e) return { state: 'idle' };
    const freshEnough = e.data && Date.parse(e.data.at) >= Date.parse(raw.collectedAt);
    const result = freshEnough ? recheck(raw, q, e.data, true) : undefined;
    if (e.pending) return { state: 'asking', hit: result?.hit };
    if (e.failed) return { state: 'failed', hit: result?.hit };
    if (!result || e.until <= now) return { state: 'expired', hit: result?.hit };
    return result;
  }

  // 갱신된 가격으로 다시 정렬하고 예산과 좌석 수도 같은 값으로 판단해요.
  project(hits: Hit[], q: Query) {
    if (!this.entries.size) return hits;
    const list: Hit[] = [], now = Date.now();
    let changed = false;
    for (const h of hits) {
      const raw = original(h), { state, hit } = this.get(raw, q, now);
      if (state === 'idle' || state === 'none') { list.push(raw); continue; }
      if (hit && cantSeat(hit, q.adult + q.child)) continue;
      const row = hit ?? { ...raw };
      originals.set(row, { hit: raw, label: state === 'found' ? '인원 확인가' : state === 'asking' ? '가격 확인 중' : '가격 확인 필요' });
      if (row.price !== raw.price) changed = true;
      list.push(row);
    }
    return changed ? list.sort(byLow) : list;
  }
}
export const quotes = new Quotes();
