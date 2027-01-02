import type { Hit } from '../shared/types.ts';
import { cityIn, cityOf } from '../shared/places.ts';
import { grouped, isBulk } from '../shared/search.ts';
import { applyFilter, sorted } from './filter.ts';
import { PAGE, type ResultsView } from './view.ts';

type Kind = 'all' | 'bulk' | 'normal';

/** 화면 상태와 찾은 표로 목록을 만들어요. 목록과 옆에 펼친 표가 같은 셈을 쓰기 때문에, 목록에 없는 표가 옆에 남지 않아요. 아직 받지 못했으면 hits가 없어요. */
export function listOf(v: ResultsView, hits: Hit[] = []) {
  const { filter, sort, tab, over, peek, shown } = v, cap = filter.maxPrice || Infinity;
  // 예산을 넘는 표는 숨기지 않고 아래에 접어 둬요. 그래서 예산만 빼고 걸러요.
  const all = sorted(applyFilter(hits, { ...filter, maxPrice: 0 }), sort), near = all.filter((h) => h.price <= cap);
  const groups = v.grouped && !cityIn(v.q.to), of = (l: Hit[], kind: Kind) => kind === 'all' ? l : l.filter((h) => isBulk(h) === (kind === 'bulk'));
  const tally = (l: Hit[], kind: Kind) => (groups ? new Set(of(l, kind).map((h) => cityOf(h.to))).size : of(l, kind).length);
  const count = { bulk: tally(near, 'bulk'), normal: tally(near, 'normal') };
  // 두 종류가 있으면 한 목록에서 비교해요. 한 종류만 있으면 그 탭을 열어요.
  const has = near.length ? near : all, bulk = has.some(isBulk), normal = has.some((h) => !isBulk(h));
  const kind: Kind = bulk && normal ? tab ?? 'all' : normal ? 'normal' : 'bulk';
  const rows = of(near, kind), beyond = of(all, kind).filter((h) => h.price > cap);
  const cities = groups ? grouped(rows) : undefined, inside = new Set(cities?.map((c) => c.city));
  const visible = [...rows.slice(0, shown), ...(over ? beyond.slice(0, PAGE) : [])];
  return {
    /** 예산만 빼고 고른 조건에 맞는 표 */
    all, near, count, kind,
    /** 지금 종류의 예산 안, 예산 밖 표 */
    rows, beyond,
    /** 도시별로 볼 때만. far는 예산 안의 표가 없는 도시예요. */
    cities, far: groups ? grouped(beyond).filter((c) => !inside.has(c.city)) : [],
    /** 옆에 펼칠 표. 고른 표가 지금 보이는 목록에 없으면 첫 표예요. */
    lead: groups ? undefined : visible.find((h) => h.id === peek) ?? visible[0],
  };
}
