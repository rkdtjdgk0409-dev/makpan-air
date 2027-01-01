import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Hit, Overview, Query, RegularFare } from '../shared/types.ts';
import { todayKST } from '../shared/dates.ts';
import { cityOf, toLabel } from '../shared/places.ts';
import { toParams } from '../shared/query.ts';
import { byCity } from '../shared/search.ts';
import { useApi } from './api.ts';
import { firstBudget, priceRange } from './budget.ts';
import { MAX_COMPARE } from './compare.ts';
import { Compare, Tray } from './Compare.tsx';
import { NO_FILTER } from './filter.ts';
import { useStack } from './nav.ts';
import { Home, SearchForm, type Field } from './Home.tsx';
import { Results } from './Results.tsx';
import { Detail, type DetailView } from './Detail.tsx';
import { condOf, loadConds, saveMe, seeCond, toggleCond, togglePick, type Cond, type Me } from './kept.ts';
import { Picks, PicksLink, Shared } from './Picks.tsx';
import { Tools } from './Row.tsx';
import { Calendar, Filters, FilterSheet, OriginSheet, PassengerSheet, PlaceSheet, RegionSheet, Sheet } from './Sheets.tsx';
import { Icon } from './Sticker.tsx';
import { SendSheet, ShareApp } from './Share.tsx';
import { entering, onSend, track, type Message } from './toss.ts';
import { compareUrl, dealUrl, fromUrl, newResults, plainQuery, toUrl, type ResultsView, type Sort } from './view.ts';

type SheetView = { name: Field | 'edit' | 'filter' | 'share' | 'guests' } | { name: 'region'; region: string } | ({ name: 'send' } & Message);
type PageView = { name: 'home' } | ResultsView | DetailView | { name: 'shared'; id: string; list: ResultsView } | { name: 'picks' } | { name: 'compare'; ids: string[]; q: Query };
const TITLES = { from: '출발지', to: '도착지', region: '지역', dates: '여행 기간', people: '인원', guests: '인원', edit: '검색 조건', filter: '필터', share: '친구에게 공유하기', send: '공유' };
const isSheet = (v: PageView | SheetView): v is SheetView => v.name in TITLES;
/** 토스가 위쪽 막대를 그려 주지 않는 곳. 미리보기와 웹사이트에서는 직접 그려요. */
const OUTSIDE = import.meta.env.MODE === 'preview' || import.meta.env.MODE === 'web';
/** 첫 화면의 제목. 웹사이트는 검색에 나올 긴 제목이에요. */
const TITLE = document.title;
/** 주소에 담긴 화면. 표 비교, 표 하나, 검색 결과, 아니면 첫 화면이에요. */
function opened(): PageView {
  const today = todayKST(), p = new URLSearchParams(location.search), list = fromUrl(p, today), id = p.get('deal'), ids = p.getAll('compare').slice(0, MAX_COMPARE);
  entering(ids.length || id || list ? 'link' : 'home');
  if (ids.length) return { name: 'compare', ids, q: list?.q ?? plainQuery(today) };
  if (id) return { name: 'shared', id, list: list ?? newResults(plainQuery(today)) };
  return list ?? { name: 'home' };
}
const WIDE = '(min-width: 1024px)';
const useWide = () => useSyncExternalStore((say) => { const m = matchMedia(WIDE); m.addEventListener('change', say); return () => m.removeEventListener('change', say); }, () => matchMedia(WIDE).matches);

export function App({ me, picks: keptPicks, conds: keptConds, last }: { me?: Me; picks: Hit[]; conds: Cond[]; last?: string }) {
  const today = todayKST(), wide = useWide();
  const { page: top, sheets, depth, canPop, push, pop, patchPage, patchAll } = useStack<PageView | SheetView>(opened, isSheet);
  const page = top as PageView, list = page.name === 'results' ? page : page.name === 'shared' ? page.list : undefined;
  useEffect(() => onSend((m) => push({ name: 'send', ...m })), [push]);
  const [q, setQ] = useState<Query>(() => list?.q ?? (page.name === 'compare' ? page.q : { ...plainQuery(today), ...me?.q }));
  /** 손님이 고른 1인 예산(만원). 고르지 않았으면 여섯 곳 이상 갈 수 있는 금액에서 시작해요. */
  const [picked, setPicked] = useState(() => (list?.filter.maxPrice ? list.filter.maxPrice / 10000 : me?.budget));
  /** 첫 화면의 검색 칸에서 고른 도착지. 스티커를 눌러 본 도시가 검색 칸에 남지 않게 따로 기억해요. */
  const aim = useRef('');
  const patch = (p: Partial<Query>) => {
    setQ((o) => ({ ...o, ...p }));
    if (p.to !== undefined && page.name === 'home') aim.current = p.to;
    if ('from' in p || 'adult' in p) saveMe({ ...q, ...p }, picked);
  };
  /** 표 화면의 숙소 칸에서 바꾼 인원. 검색 칸과 달리 바로 쓰고, 뒤에 있는 목록도 함께 바꿔요. */
  const setPeople = (p: Partial<Query>) => {
    patch(p);
    patchAll((v) => ('q' in v ? { ...v, q: { ...v.q, ...p } } : v.name === 'shared' ? { ...v, list: { ...v.list, q: { ...v.list.q, ...p } } } : v));
  };
  const waiting = useRef<ReturnType<typeof setTimeout>>();
  const setBudget = (n: number) => {
    setPicked(n);
    // 막대를 끄는 동안 쉬지 않고 쓰지 않게, 멈춘 다음에 남겨요.
    clearTimeout(waiting.current);
    waiting.current = setTimeout(() => saveMe(q, n), 400);
  };

  const [shelf, setShelf] = useState<Sort>('save');
  const [picks, setPicks] = useState(keptPicks), [conds, setConds] = useState(keptConds), [chosen, setChosen] = useState<Hit[]>([]);
  const tools = useMemo(() => ({
    saved: picks, chosen,
    save: (h: Hit) => { track('save', { source: h.source }); togglePick(h, today).then(setPicks); },
    choose: (h: Hit) => setChosen((l) => (l.some((x) => x.id === h.id) ? l.filter((x) => x.id !== h.id) : [...l, h].slice(0, MAX_COMPARE))),
  }), [picks, chosen, today]);
  const saved = picks.length + conds.length;
  const kept = (v: ResultsView) => !!condOf(conds, v, today);
  const keep = (v: ResultsView) => { track('save_condition', { budget: v.filter.maxPrice, to: v.q.to }); toggleCond(v, today).then(setConds); };

  // 조건을 바꾸는 동안에는 앞에서 본 결과를 흐리게 남겨 두어서 화면이 깜빡이지 않아요.
  const overview = useApi('overview', { ...q, to: '' }), before = useRef<Overview>();
  if (overview.data) before.current = overview.data;
  const info = overview.failed ? undefined : overview.data ?? before.current;
  const cities = useMemo(() => byCity(info?.hits ?? []), [info]), range = priceRange(cities, picked);
  const budget = picked ?? firstBudget(cities), regular = info?.regular ?? [];

  // 결과 화면의 조건과 예산은 첫 화면으로 돌아가도 이어져요. 도착지만 검색 칸에서 고른 대로 둬요.
  const asked = page.name === 'results' ? String(toParams(page.q)) : '', cap = page.name === 'results' ? page.filter.maxPrice / 10000 : 0;
  useEffect(() => { if (page.name === 'results') setQ(page.q); else if (page.name === 'home') setQ((o) => ({ ...o, to: aim.current })); }, [asked, page.name]);
  useEffect(() => { if (cap && cap !== budget) setPicked(cap); }, [cap]);

  const locked = sheets.length > 0;
  useLayoutEffect(() => {
    // 컴퓨터에서는 스크롤 막대가 사라지는 만큼 비워 두어서 화면이 옆으로 밀리지 않아요.
    const root = document.documentElement;
    root.style.setProperty('--gap', locked ? `${innerWidth - root.clientWidth}px` : '0px');
    root.classList.toggle('lock', locked);
  }, [locked]);
  useEffect(() => {
    const about = page.name === 'results' ? `${toLabel(page.q.to)} 항공권` : page.name === 'detail' ? `${cityOf(page.hit.to)} 항공권` : { home: '', picks: '저장', shared: '항공권', compare: '표 비교' }[page.name];
    document.title = about ? `${about} | 막판항공권` : TITLE;
    // 공유받은 표는 받은 주소를 그대로 둬요. 주소를 바꿀 수 없는 곳에서 열려도 화면은 그대로 움직여요.
    const url = page.name === 'results' ? toUrl(page) : page.name === 'detail' ? dealUrl(page.hit, page.q, page.cap) : page.name === 'compare' ? compareUrl(page.ids, page.q) : page.name === 'shared' ? undefined : location.pathname;
    try { if (url) history.replaceState(history.state, '', url); } catch { /* 주소는 그대로 둬요 */ }
  }, [page, sheets.length]);
  // 화면이 바뀌면 화면 읽기 프로그램이 새 화면의 처음부터 읽어요.
  const seen = useRef(depth);
  useEffect(() => {
    if (seen.current !== depth) document.querySelector('main')?.focus({ preventScroll: true });
    seen.current = depth;
  }, [depth]);

  const go = (v: ResultsView, entry: string) => { entering(entry); push(v); };
  const show = (query: Query, max: number) => (hit: Hit, l: RegularFare[] = regular) => push({ name: 'detail', hit, q: query, cap: max, regular: l });
  const detail = (view: Omit<DetailView, 'name'>, beside?: boolean) => (
    <Detail key={view.hit.id} view={view} today={today} show={show(view.q, view.cap)} open={(v) => go(v, 'sold_out')} kept={kept} keep={keep} beside={beside} askPeople={() => push({ name: 'guests' })} />
  );
  const compare = (l: Hit[], query: Query) => { track('compare', { count: l.length }); push({ name: 'compare', ids: l.map((h) => h.id), q: query }); };
  const form = { q, patch, open: (name: Field) => push({ name }) };

  return (
    <Tools.Provider value={tools}>
      {OUTSIDE && (
        <header className="appbar">
          <div>
            {canPop && <button onClick={() => pop()} aria-label="뒤로"><Icon name="back" size={24} /></button>}
            <b>막판항공권</b>
            {page.name !== 'picks' && page.name !== 'home' && saved > 0 && <PicksLink picks={picks} saved={saved} open={() => push({ name: 'picks' })} />}
          </div>
        </header>
      )}
      {page.name === 'home' && (
        <Home {...form} info={info} busy={!overview.data} failed={overview.failed} retry={overview.retry} cities={cities} budget={budget} range={range} setBudget={setBudget}
          shelf={shelf} setShelf={setShelf} last={last} run={(p, sort, view) => go({ ...newResults({ ...q, ...p }, budget * 10000, sort), ...view }, 'home')}
          // 예산을 직접 고른 손님이 찾을 때만 예산을 걸어요. 처음에 놓인 예산은 손님이 정한 값이 아니에요.
          search={() => go(newResults(q, picked ? picked * 10000 : 0), 'search_form')} show={show(q, budget * 10000)} today={today}
          picks={picks} conds={conds.length} openPicks={() => push({ name: 'picks' })} openShare={() => push({ name: 'share' })} />
      )}
      {page.name === 'results' && (
        <div className={wide ? 'panes' : undefined}>
          {wide && (
            <aside className="pane" aria-label="검색 조건">
              <SearchForm {...form} place="pane" run={() => patchPage({ ...newResults(q, page.filter.maxPrice), tab: undefined, over: undefined, moved: undefined }, true)} action="이 조건으로 찾기" />
              <PaneFilters view={page} change={patchPage} />
            </aside>
          )}
          <Results view={page} today={today} wide={wide} change={patchPage} edit={() => push({ name: 'edit' })} openFilter={() => push({ name: 'filter' })}
            show={(hit, l) => (wide ? patchPage({ peek: hit }) : show(page.q, page.filter.maxPrice)(hit, l))} compare={(l) => compare(l, page.q)}
            drill={(city) => push({ ...page, q: { ...page.q, to: `city:${city}` }, shown: newResults(page.q).shown, tab: undefined, over: undefined, moved: undefined, peek: undefined })}
            kept={kept(page)} keep={() => keep(page)} />
          {wide && (
            <aside className="pane" aria-label="고른 표">
              {page.peek ? detail({ hit: page.peek, q: page.q, cap: page.filter.maxPrice, regular }, true) : <p className="hint">도시를 고르면 가장 먼저 볼 표가 여기에 펼쳐져요</p>}
            </aside>
          )}
        </div>
      )}
      {page.name === 'detail' && detail(page)}
      {page.name === 'shared' && <Shared id={page.id} list={page.list} view={(hit) => detail({ hit, q: page.list.q, cap: page.list.filter.maxPrice, regular })} show={(h) => show(page.list.q, page.list.filter.maxPrice)(h)} open={(v) => go(v, 'sold_out')} home={() => push({ name: 'home' })} />}
      {page.name === 'compare' && <Compare ids={page.ids} q={page.q} given={chosen} today={today} show={(h) => show(page.q, 0)(h)} home={() => go(newResults(page.q), 'sold_out')} />}
      {page.name === 'picks' && (
        <Picks picks={picks} conds={conds} show={(h) => show(q, 0)(h)} drop={tools.save} more={(h) => go(newResults({ ...q, from: q.from || h.from, to: `city:${cityOf(h.to)}` }), 'saved')}
          openCond={(c) => { go({ ...c.view, sort: 'new', grouped: false }, 'saved'); seeCond(c).then(() => loadConds(today)).then(setConds); }} dropCond={(c) => keep(c.view)} />
      )}
      {!locked && (page.name === 'home' || page.name === 'results' || page.name === 'picks') && <Tray open={() => compare(chosen, page.name === 'results' ? page.q : q)} />}

      {sheets.map((v) => isSheet(v) && (
        <Sheet key={v.name} title={v.name === 'region' ? v.region : TITLES[v.name]} close={() => pop()} exit={v.name === 'region' ? () => pop(2) : undefined}>
          {v.name === 'share' && <ShareApp />}
          {v.name === 'send' && <SendSheet text={v.text} url={v.url} />}
          {v.name === 'edit' && page.name === 'results' && <SearchForm {...form} place="sheet" run={() => { patchPage({ ...newResults(q, page.filter.maxPrice), tab: undefined, over: undefined, moved: undefined }, true); pop(); }} />}
          {v.name === 'from' && <OriginSheet value={q.from} pick={(from) => { patch({ from }); pop(); }} />}
          {v.name === 'to' && <PlaceSheet from={q.from} value={q.to} cities={info?.cities} pick={(to) => { patch({ to }); pop(); }} more={(region) => push({ name: 'region', region })} />}
          {v.name === 'region' && <RegionSheet region={v.region} from={q.from} value={q.to} cities={info?.cities} pick={(to) => { patch({ to }); pop(2); }} />}
          {v.name === 'dates' && <Calendar q={q} today={today} done={(p) => { patch(p); pop(); }} />}
          {v.name === 'people' && <PassengerSheet q={q} done={(p) => { patch(p); pop(); }} />}
          {v.name === 'guests' && <PassengerSheet q={'q' in page ? page.q : page.name === 'shared' ? page.list.q : q} done={(p) => { setPeople(p); pop(); }} />}
          {v.name === 'filter' && page.name === 'results' && <FilterSheet q={page.q} value={page.filter} done={(filter, query) => { patchPage({ ...newResults(query), sort: page.sort, grouped: page.grouped, filter, tab: undefined, over: undefined, moved: undefined }, true); pop(); }} />}
        </Sheet>
      ))}
    </Tools.Provider>
  );
}

/** 넓은 화면의 왼쪽 필터. 누르는 대로 바로 목록이 바뀌어요. */
function PaneFilters({ view, change }: { view: ResultsView; change: (p: Partial<ResultsView>, toTop?: boolean) => void }) {
  const { data } = useApi('search', view.q), before = useRef<Hit[]>([]);
  if (data) before.current = data.hits;
  const shown = newResults(view.q).shown;
  return (
    <section className="filters" aria-label="필터">
      <h2>필터</h2>
      <Filters q={view.q} patch={(p) => change({ q: { ...view.q, ...p }, shown })} f={view.filter} set={(filter) => change({ filter, shown })} hits={before.current} />
      <button className="btn sub wide" onClick={() => change({ filter: NO_FILTER, shown })}>필터 지우기</button>
    </section>
  );
}
