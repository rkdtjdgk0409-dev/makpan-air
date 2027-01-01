import type { Deal, Query, SourceId } from './types.ts';

export type Party = Pick<Query, 'adult' | 'child' | 'infant'>;
/** 주소에 인원을 실을 수 있는 곳. 2027-01-01에 그 인원으로 검색했을 때 나온 주소와 맞춰 봤어요. 0이면 비워 두는 칸은 undefined예요. */
const PEOPLE: Partial<Record<SourceId, (q: Party) => Record<string, number | undefined>>> = {
  myrealtrip: ({ adult, child, infant }) => ({ adult, child: child || undefined, infant: infant || undefined }),
  jejudotcom: ({ adult, child, infant }) => ({ boarding_adult: adult, boarding_junior: child, boarding_baby: infant }),
};

/** 모아 둔 주소는 어른 한 명으로 찾은 것이라, 지금 인원으로 바꿔서 열어요. again이면 판매처 화면에서 인원을 다시 골라야 해요. */
export function sellerLink({ source, url }: Pick<Deal, 'source' | 'url'>, q: Party): { url: string; again: boolean } {
  const people = PEOPLE[source]?.(q);
  if (!people) return { url, again: q.adult + q.child + q.infant > 1 };
  const u = new URL(url);
  for (const [k, n] of Object.entries(people)) if (n === undefined) u.searchParams.delete(k); else u.searchParams.set(k, String(n));
  return { url: u.href, again: false };
}
