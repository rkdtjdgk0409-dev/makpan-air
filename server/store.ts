import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { gunzipSync, gzipSync } from 'node:zlib';
import type { Deal, SourceId, SourceStatus } from '../shared/types.ts';
import { isKorea } from '../shared/places.ts';
import { SOURCES } from '../shared/sources.ts';
import { collectHanatour } from './collectors/hanatour.ts';
import { collectJeju } from './collectors/jejudotcom.ts';
import { collectJejuair } from './collectors/jejuair.ts';
import { collectKiwi } from './collectors/kiwi.ts';
import { collectMyrealtrip } from './collectors/myrealtrip.ts';
import { collectOnlinetour } from './collectors/onlinetour.ts';
import { collectTtang } from './collectors/ttang.ts';
import { collectYbtour } from './collectors/ybtour.ts';
import { loadFares, withUsual } from './fares.ts';

const DIR = process.env.DATA_DIR ?? 'data';
const FILE = `${DIR}/deals.json.gz`;
/** 수집에 실패해도 이 시간까지만 지난 가격을 보여 줘요. */
const MAX_AGE = 24 * 3600_000;

export interface Snapshot { deals: Deal[]; sources: SourceStatus[] }
/** 새 판매처는 여기에 한 줄을 더하면 돼요. known은 지난번까지 모은 표라서, 어느 노선을 물어볼지 정할 때 써요. */
const COLLECTORS: Partial<Record<SourceId, (known: Deal[]) => Promise<Deal[]>>> = {
  ttang: collectTtang, ybtour: collectYbtour, hanatour: collectHanatour, onlinetour: collectOnlinetour,
  jejudotcom: collectJeju, jejuair: collectJejuair, kiwi: collectKiwi, myrealtrip: collectMyrealtrip,
};

export async function load(): Promise<Snapshot> {
  try { return JSON.parse(gunzipSync(await readFile(FILE)).toString()); } catch { return { deals: [], sources: [] }; }
}

export const fresh = (deals: Deal[], now = Date.now()) => deals.filter((d) => now - Date.parse(d.collectedAt) < MAX_AGE);

/** 판매처나 번호가 달라도 같은 표인지 가려요. */
const sameTrip = (d: Deal) => [d.from, d.to, d.departFrom, d.stayDays, d.airline, d.price].join();
/** 땡처리닷컴은 하나투어 표도 그대로 팔아요. 일정과 항공사, 가격이 같으면 비행 시각과 출발 확정 여부까지 있는 하나투어 표만 남겨요. */
export function dropCopies(deals: Deal[]) {
  const hana = new Set(deals.filter((d) => d.source === 'hanatour').map(sameTrip));
  return deals.filter((d) => d.source !== 'ttang' || !hana.has(sameTrip(d)));
}

/** 목록에 처음 나온 시각을 이어 적어요. */
export function markNew(deals: Deal[], old: Deal[], now: string): Deal[] {
  // 견줄 지난 목록이 없으면 언제 나온 표인지 몰라요.
  if (!old.length) return deals;
  const ids = new Map(old.map((d) => [d.id, d])), same = new Map(old.map((d) => [sameTrip(d), d]));
  const was = deals.map((d) => ids.get(d.id) ?? same.get(sameTrip(d))), fresh = was.filter((w) => !w).length;
  // 한꺼번에 열에 하나 넘게 나오면 지난번에 덜 읽힌 표가 돌아온 것으로 보고 세지 않아요. 2026년 12월에는 엿새 동안 새로 나온 표를 모두 더해도 판매처마다 4~21%였어요.
  const back = fresh > Math.max(20, deals.length / 10);
  return deals.map((d, i) => ({ ...d, since: was[i] ? was[i].since : back ? undefined : now }));
}

export interface Part { deals: Deal[]; status?: SourceStatus }
export const IDS = Object.keys(COLLECTORS) as SourceId[];

/** 지난 결과에서 한 판매처 몫만 골라요. */
export const partOf = (old: Snapshot, id: SourceId): Part => ({ deals: old.deals.filter((d) => d.source === id), status: old.sources.find((s) => s.id === id) });

/** 일부만 읽히면 빈 답이 아니어도 표가 확 줄어요. 땡처리닷컴은 절반만 읽힌 적이 있어 더 엄하게 봐요(평소에는 10% 안팎으로만 달라져요). */
const KEEP: Partial<Record<SourceId, number>> = { ttang: 0.6 };
export const shrunk = (id: SourceId, before: number, now: number) => before > 100 && now < before * (KEEP[id] ?? 0.3);

/** 한 판매처를 새로 모아요. 실패하면 지난 표 중 하루가 안 된 것을 남겨요. */
export async function collectOne(id: SourceId, known: Deal[], last: Part): Promise<Part & { status: SourceStatus }> {
  try {
    const deals = [...new Map((await COLLECTORS[id]!(known)).filter((d) => isKorea(d.from)).map((d) => [d.id, d])).values()];
    if (!deals.length) throw new Error('목록이 비어 있어요. 사이트 구조가 바뀌었는지 확인하세요.');
    // 확 줄었는데 지난 표가 아직 하루가 안 됐으면 그쪽을 믿어요.
    const before = last.status?.count ?? 0;
    if (shrunk(id, before, deals.length) && fresh(last.deals).length) throw new Error(`새 목록이 ${deals.length}개뿐이라 지난 목록(${before}개)을 그대로 둬요.`);
    const now = new Date().toISOString();
    // 지난번에 다른 판매처 것으로 남긴 표(dropCopies)도 이미 본 표라서, 모든 판매처의 지난 표와 견줘요.
    return { deals: SOURCES[id].bulk && last.deals.length ? markNew(deals, [...known, ...last.deals], now) : deals, status: { id, ok: true, count: deals.length, collectedAt: now } };
  } catch (e) {
    const deals = fresh(last.deals);
    return { deals, status: { id, ok: false, count: deals.length, collectedAt: last.status?.collectedAt, message: (e as Error).message } };
  }
}

/** 판매처별 결과를 합치고 일반 항공권과 견준 값을 붙여요. */
export async function combine(parts: Map<SourceId, Part>): Promise<Snapshot> {
  const fares = await loadFares(), all = [...parts.values()];
  return { deals: withUsual(dropCopies(all.flatMap((p) => p.deals)), fares), sources: all.flatMap((p) => p.status ?? []) };
}

export async function save(snap: Snapshot) {
  await mkdir(DIR, { recursive: true });
  await writeFile(FILE + '.tmp', gzipSync(JSON.stringify(snap)));
  await rename(FILE + '.tmp', FILE);
}

/** 한 번만 모아요(npm run collect). only를 주면 그 판매처만 새로 모으고 나머지는 지난 결과를 그대로 둬요. */
export async function collectAll(only: string[] = []): Promise<Snapshot> {
  const old = await load();
  const parts = await Promise.all(IDS.map(async (id) => {
    const last = partOf(old, id);
    return [id, only.length && !only.includes(id) ? last : await collectOne(id, old.deals, last)] as const;
  }));
  const snap = await combine(new Map(parts));
  await save(snap);
  return snap;
}

/** 판매처마다 적어도 이만큼(분) 지나야 다시 물어요. 타이머(cron/wrangler.jsonc)가 30분마다 불러서 그보다 잦아지지는 않아요. */
const EVERY: Partial<Record<SourceId, number>> = { hanatour: 20, onlinetour: 20, ttang: 120, ybtour: 120, myrealtrip: 360, jejudotcom: 360, jejuair: 360, kiwi: 360 };
type Tried = { at: number; fails: number };

/** 타이머가 몇 분 일찍 불러도 이번에 해요. 계속 실패하면 두 배, 네 배로 드물게 물어요. */
export const due = (last: Tried | undefined, every: number, now: number) => !last || now - last.at >= (every * 2 ** Math.min(last.fails, 2) - 10) * 60_000;

/** asked 가운데 때가 된 곳만 모아요. 사이트에 올릴 만한 결과가 나왔으면 true예요. */
export async function collectDue(asked: SourceId[], now = Date.now()) {
  const file = `${DIR}/refresh.json`;
  const tried: Partial<Record<SourceId, Tried>> = await readFile(file, 'utf8').then(JSON.parse, () => ({}));
  const ids = IDS.filter((id) => asked.includes(id) && due(tried[id], EVERY[id]!, now));
  if (!ids.length) return false;
  const { sources } = await collectAll(ids);
  const done = sources.filter((s) => ids.includes(s.id));
  for (const s of done) tried[s.id] = { at: now, fails: s.ok ? 0 : (tried[s.id]?.fails ?? 0) + 1 };
  await writeFile(file, JSON.stringify(tried));
  console.table(done);
  // ::warning::은 GitHub Actions 실행 화면에 눈에 띄게 남아요.
  for (const s of done) if (!s.ok) console.log(`::warning::${s.id}: ${s.message}`);
  // 판매처를 모두 한 번은 모은 뒤에야 올려요. 몇 곳이 빠진 사이트가 지금 사이트를 덮으면 안 돼요.
  return done.some((s) => s.ok) && sources.length === IDS.length && sources.every((s) => s.collectedAt);
}
