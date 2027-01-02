import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { Hit, Overview, Query, RegularFare } from '../shared/types.ts';
import { todayKST } from '../shared/dates.ts';
import { weekendOf } from '../shared/leave.ts';
import { cityOf, toLabel } from '../shared/places.ts';
import { toParams } from '../shared/query.ts';
import type { QuickAsk } from '../shared/quick.ts';
import { find, useApi } from './api.ts';
import { pool, priceRange, startBudget } from './budget.ts';
import { Compare, Tray } from './Compare.tsx';
import { applyFilter, NO_FILTER } from './filter.ts';
import { original } from './quotes.ts';
import { listOf } from './list.ts';
import { useStack } from './nav.ts';
import { Home, SearchForm, type Field } from './Home.tsx';
import { Results } from './Results.tsx';
import { Detail, type DetailView } from './Detail.tsx';
import { condOf, glance, loadConds, loadPicks, saveMe, toggleCond, togglePick, type Cond, type Kept, type Me } from './kept.ts';
import { Picks, PicksLink, PicksPill, Shared, useNews } from './Picks.tsx';
import { Tools } from './Row.tsx';
import { Calendar, Filters, FilterSheet, OriginSheet, PassengerSheet, PlaceSheet, RegionSheet, Sheet } from './Sheets.tsx';
import { Icon } from './Sticker.tsx';
import { SendSheet, ShareApp } from './Share.tsx';
import { entering, onSend, track, type Message } from './toss.ts';
import { compareFrom, compareUrl, dealUrl, FIRST, fromUrl, MAX_COMPARE, newResults, openedAs, plainQuery, toUrl, type CompareView, type ResultsView, type Sort } from './view.ts';

import { SimContext, startSim, useSimIndex, type SimView } from './SimBridge.tsx';
const SimPage = lazy(() => import('./SimPage.tsx'));

type SheetView = { name: Field | 'edit' | 'filter' | 'share' | 'guests' } | { name: 'region'; region: string } | ({ name: 'send' } & Message);
type PageView = SimView | { name: 'home' } | ResultsView | DetailView | { name: 'shared'; id: string; list: ResultsView } | { name: 'picks' } | CompareView;
const TITLES = { from: '출발지', to: '도착지', region: '지역', dates: '여행 기간', people: '인원', guests: '인원', edit: '검색 조건', filter: '필터', share: '친구에게 공유하기', send: '공유' };
const isSheet = (v: PageView | SheetView): v is SheetView => v.name in TITLES;
/** 토스가 위쪽 막대를 그려 주지 않는 곳. 미리보기와 웹사이트에서는 직접 그려요. */
const OUTSIDE = import.meta.env.MODE === 'preview' || import.meta.env.MODE === 'web';
/** 첫 화면의 제목. 웹사이트는 검색에 나올 긴 제목이에요. */
const TITLE = document.title;
/** 주소에 담긴 화면. 표 비교, 표 하나, 검색 결과, 토스의 주요 기능, 아니면 첫 화면이에요. */
function opened(me?: Me): PageView {
  const today = todayKST(), p = new URLSearchParams(location.search), list = fromUrl(p, today), id = p.get('deal'), compare = compareFrom(p, today);
  const feature = openedAs(p.get('open'), { ...plainQuery(today), ...me?.q }, me?.budget);
  entering(compare?.ask ? 'ask' : compare?.pick ? 'reply' : compare || id || list ? 'link' : p.get('open') ? 'feature' : 'home');
  if (p.get('open') === 'esim') return {...startSim(),direct:true};
  if (compare) return compare;
  if (id) return { name: 'shared', id, list: list ?? newResults(plainQuery(today)) };
  return list ?? (feature === 'picks' ? { name: 'picks' } : feature) ?? { name: 'home' };
}
const WIDE = '(min-width: 1024px)';
const useWide = () => useSyncExternalStore((say) => { const m = matchMedia(WIDE); m.addEventListener('change', say); return () => m.removeEventListener('change', say); }, () => matchMedia(WIDE).matches);

export function App({ me, picks: keptPicks, conds: keptConds, last }: { me?: Me; picks: Kept[]; conds: Cond[]; last?: string }) {
  const today = todayKST(), wide = useWide();
  const { page: top, sheets, depth, canPop, push, pop, patchPage, patchAll } = useStack<PageView | SheetView>(() => opened(me), isSheet);
  // 유심·로밍으로 바로 들어오면 항공권 전체 파일은 항공권 화면을 열 때 받아요.
  const flights = top.name !== 'sim';
  const simIndex = useSimIndex(flights);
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
  const [picks, setPicks] = useState(keptPicks), [conds, setConds] = useState(keptConds), [chosen, setChosen] = useState<Hit[]>([]), [total, setTotal] = useState(true);
  const tools = useMemo(() => ({
    saved: picks, chosen, total, setTotal,
    save: (h: Hit) => { track('save', { source: h.source }); togglePick(original(h), today).then(setPicks); },
    choose: (h: Hit) => setChosen((l) => (l.some((x) => x.id === h.id) ? l.filter((x) => x.id !== h.id) : [...l, original(h)].slice(0, MAX_COMPARE))),
  }), [picks, chosen, total, today]);
  const saved = picks.length + conds.length;
  const kept = (v: ResultsView) => !!condOf(conds, v, today);
  const keep = async (v: ResultsView) => {
    if (kept(v)) return setConds(await toggleCond(v, today));
    track('save_condition', { budget: v.filter.maxPrice, from: v.q.from, to: v.q.to, people: v.q.adult + v.q.child, leave: v.q.leave });
    // 지금 보이는 표를 함께 남겨야, 다음에 왔을 때 무엇이 달라졌는지 알 수 있어요.
    const was = await find(v.q).then((hits) => glance(applyFilter(hits, { ...v.filter, maxPrice: 0 })), () => []);
    setConds(await toggleCond(v, today, was));
  };

  // 조건을 바꾸는 동안에는 앞에서 본 결과를 흐리게 남겨 두어서 화면이 깜빡이지 않아요.
  const overview = useApi('overview', { ...q, to: '' }, flights), before = useRef<Overview>();
  if (overview.data) before.current = overview.data;
  const info = overview.failed ? undefined : overview.data ?? before.current;
  const range = priceRange(info ? pool(info) : [], picked), budget = picked ?? (info ? startBudget(info) : 0), regular = info?.regular ?? [];
  const news = useNews(picks, conds, today, !!info, flights);

  // 결과 화면의 조건과 예산은 첫 화면으로 돌아가도 이어져요. 도착지만 검색 칸에서 고른 대로 둬요.
  const asked = page.name === 'results' ? String(toParams(page.q)) : '', cap = page.name === 'results' ? page.filter.maxPrice / 10000 : 0;
  /** 바로 가기를 누르기 전 첫 화면의 기간과 연차, 예산. '이번 주말'을 보고 돌아와도 첫 화면은 그대로예요. */
  const held = useRef<{ q: Pick<Query, 'dateMode' | 'start' | 'end' | 'leave'>; picked?: number }>(), told = useRef(false);
  useEffect(() => {
    if (page.name === 'results') setQ(page.q);
    if (page.name === 'picks') told.current = true;
    if (page.name !== 'home') return;
    const back = held.current;
    held.current = undefined;
    setQ((o) => ({ ...o, ...back?.q, to: aim.current }));
    if (back) setPicked(back.picked);
    // 저장 화면에서 달라진 것을 봤으면, 그때 본 값부터 다시 세요.
    if (told.current) Promise.all([loadPicks(today), loadConds(today)]).then(([p, c]) => { setPicks(p); setConds(c); });
    told.current = false;
  }, [asked, page.name]);
  useEffect(() => { if (cap && cap !== budget) setPicked(cap); }, [cap]);
  const quick = (a: QuickAsk) => {
    const { dateMode, start, end, leave } = q;
    held.current = { q: { dateMode, start, end, leave }, picked };
    track('quick', { name: a.name });
    go(newResults(a.q, a.max), 'quick');
  };

  const locked = sheets.length > 0;
  useLayoutEffect(() => {
    // 컴퓨터에서는 스크롤 막대가 사라지는 만큼 비워 두어서 화면이 옆으로 밀리지 않아요.
    const root = document.documentElement;
    root.style.setProperty('--gap', locked ? `${innerWidth - root.clientWidth}px` : '0px');
    root.classList.toggle('lock', locked);
  }, [locked]);
  useEffect(() => {
    const about = page.name === 'results' ? `${toLabel(page.q.to)} 항공권` : page.name === 'detail' ? `${cityOf(page.hit.to)} 항공권` : { sim: '유심·로밍 비교', home: '', picks: '저장', shared: '항공권', compare: '표 비교' }[page.name];
    document.title = about ? `${about} | 막판항공권` : TITLE;
    // 공유받은 표는 받은 주소를 그대로 둬요. 주소를 바꿀 수 없는 곳에서 열려도 화면은 그대로 움직여요.
    const url = page.name === 'sim' ? '?open=esim' : page.name === 'results' ? toUrl(page) : page.name === 'detail' ? dealUrl(page.hit, page.q, page.cap) : page.name === 'compare' ? compareUrl(page) : page.name === 'shared' ? undefined : location.pathname;
    try { if (url) history.replaceState(history.state, '', url); } catch { /* 주소는 그대로 둬요 */ }
  }, [page, sheets.length]);
  // 화면이 바뀌면 화면 읽기 프로그램이 새 화면의 처음부터 읽어요.
  const seen = useRef(depth);
  useEffect(() => {
    if (seen.current !== depth) document.querySelector('main')?.focus({ preventScroll: true });
    seen.current = depth;
  }, [depth]);

  const go = (v: ResultsView, entry: string) => { entering(entry); push(v); };
  const show = (query: Query, max: number) => (hit: Hit, l: RegularFare[] = regular) => push({ name: 'detail', hit: original(hit), q: query, cap: max, regular: l });
  const detail = (view: Omit<DetailView, 'name'>, beside?: boolean) => (
    <Detail key={view.hit.id} view={view} today={today} show={show(view.q, view.cap)} open={(v) => go(v, 'sold_out')} kept={kept} keep={keep} beside={beside} askPeople={() => push({ name: 'guests' })} />
  );
  const compare = (l: Hit[], query: Query, max = 0) => { track('compare', { count: l.length }); push({ name: 'compare', ids: l.map((h) => h.id), q: query, ...(max && { max }) }); };
  const form = { q, patch, open: (name: Field) => push({ name }) };

  return (
    <Tools.Provider value={tools}>
    <SimContext.Provider value={{map:simIndex,go:push}}>
      {OUTSIDE && (
        <header className="appbar">
          <div>
            {canPop && <button onClick={() => pop()} aria-label="뒤로"><Icon name="back" size={24} /></button>}
            <b>막판항공권</b>
            {page.name !== 'sim' && page.name !== 'picks' && page.name !== 'home' && saved > 0 && <PicksLink news={news} saved={saved} open={() => push({ name: 'picks' })} />}
          </div>
        </header>
      )}
      {(page.name === 'home' || page.name === 'sim') && <nav className="mode-nav" aria-label="비교 메뉴">
        <button aria-pressed={page.name==='home'} onClick={()=>{
          if(page.name!=='sim')return;
          const home=()=>patchPage({name:'home'},true);
          if(!page.steps)home();
          else pop(page.steps,page.direct?home:undefined);
        }}><Icon name="plane" size={20} />항공권</button>
        <button aria-pressed={page.name==='sim'} onClick={()=>{
          if(page.name==='home'){track('sim_enter',{entry_point:'tab'});push({...startSim(),steps:1});}
        }}><Icon name="wifi" size={20} />유심·로밍 비교</button>
      </nav>}
      {page.name==='sim' && <Suspense fallback={<main className="sim" role="status">유심·로밍 비교를 열고 있어요…</main>}>
        <SimPage v={page} push={push} patch={patchPage} back={then=>pop(1,then)} />
      </Suspense>}
      {page.name === 'home' && (
        <Home {...form} wide={wide} info={info} busy={!overview.data} failed={overview.failed} retry={overview.retry} budget={budget} range={range} setBudget={setBudget}
          shelf={shelf} setShelf={setShelf} last={last} run={(p, sort, view) => go({ ...newResults({ ...q, ...p }, budget * 10000, sort), ...view }, 'home')} quick={quick}
          // 예산을 직접 고른 손님이 찾을 때만 예산을 걸어요. 처음에 놓인 예산은 손님이 정한 값이 아니에요.
          search={() => go(newResults(q, picked ? picked * 10000 : 0), 'search_form')} show={show(q, budget * 10000)} today={today} kept={kept} keep={keep} openShare={() => push({ name: 'share' })}
          news={saved > 0 && <PicksPill news={news} picks={picks.length} conds={conds.length} open={() => push({ name: 'picks' })} />} />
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
            show={(hit, l) => (wide ? patchPage({ peek: hit.id }) : show(page.q, page.filter.maxPrice)(hit, l))} compare={(l) => compare(l, page.q, page.filter.maxPrice)}
            drill={(city, more) => push({ ...page, q: { ...page.q, to: `city:${city}` }, shown: FIRST, over: undefined, moved: undefined, peek: undefined, ...more })}
            kept={kept(page)} keep={() => keep(page)} />
          {wide && <Beside view={page} detail={(view) => detail(view, true)} />}
        </div>
      )}
      {page.name === 'detail' && detail(page)}
      {page.name === 'shared' && <Shared id={page.id} list={page.list} view={(hit) => detail({ hit, q: page.list.q, cap: page.list.filter.maxPrice, regular })} show={(h) => show(page.list.q, page.list.filter.maxPrice)(h)} open={(v) => go(v, 'sold_out')} kept={kept} keep={keep} home={() => push({ name: 'home' })} />}
      {page.name === 'compare' && <Compare view={page} given={chosen} today={today} change={(p) => patchPage(p)} askPeople={() => push({ name: 'guests' })} show={(h) => show(page.q, page.max ?? 0)(h)} open={(v) => go(v, 'sold_out')} kept={kept} keep={keep} />}
      {page.name === 'picks' && (
        <Picks picks={picks} conds={conds} news={news} today={today} people={q.adult + q.child} show={(h) => show(q, 0)(h)} drop={tools.save}
          more={(h, late) => go(newResults({ ...q, trip: h.trip, from: q.from || h.from, to: `city:${cityOf(h.to)}`, ...(late && { dateMode: 'within', ...weekendOf(today) }) }), 'saved')}
          openCond={(c) => go({ ...c.view, sort: 'new', grouped: false }, 'saved')} dropCond={(c) => toggleCond(c.url, today).then(setConds)}
          weekend={() => go(newResults({ ...q, to: '', dateMode: 'within', ...weekendOf(today) }), 'saved')} />
      )}
      {!locked && (page.name === 'home' || page.name === 'results' || page.name === 'picks') && <Tray open={() => (page.name === 'results' ? compare(chosen, page.q, page.filter.maxPrice) : compare(chosen, q))} />}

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
    </SimContext.Provider>
    </Tools.Provider>
  );
}

/** 넓은 화면에서 목록 옆에 펼친 표. 목록과 같은 셈(listOf)으로 골라서, 목록에서 빠진 표가 옆에 남지 않아요. 새 목록을 기다리는 동안은 보던 표를 흐리게 두고 단추를 잠가요. */
function Beside({ view, detail }: { view: ResultsView; detail: (v: Omit<DetailView, 'name'>) => ReactNode }) {
  const { data } = useApi('search', view.q), before = useRef<Omit<DetailView, 'name'>>();
  const list = useMemo(() => data && listOf(view, data.hits), [view, data]);
  if (data) before.current = list?.lead && { hit: original(list.lead), q: view.q, cap: view.filter.maxPrice, regular: data.regular };
  return (
    <aside className="pane" aria-label="고른 표" aria-busy={!data} {...(!data && { inert: '' })}>
      {before.current ? detail(before.current) : <p className="hint">{!list ? '항공권을 찾고 있어요…' : list.cities?.length || list.far.length ? '도시를 고르면 가장 먼저 볼 표가 여기에 펼쳐져요' : '이 조건에 맞는 표가 없어요'}</p>}
    </aside>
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
