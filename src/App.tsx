import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Hit, Overview, Query, RegularFare } from '../shared/types.ts';
import { addDays, todayKST } from '../shared/dates.ts';
import { cityOf, toLabel } from '../shared/places.ts';
import { useApi } from './api.ts';
import { firstBudget, priceRange } from './budget.ts';
import { useStack } from './nav.ts';
import { Home, SearchForm } from './Home.tsx';
import { Results } from './Results.tsx';
import { dealUrl, Detail, type DetailView } from './Detail.tsx';
import { saveMe, togglePick, type Me } from './kept.ts';
import { Picks, Shared } from './Picks.tsx';
import { Calendar, FilterSheet, OriginSheet, PassengerSheet, PlaceSheet, RegionSheet, Sheet } from './Sheets.tsx';
import { Icon } from './Sticker.tsx';
import { ShareApp } from './Share.tsx';
import { fromUrl, newResults, PAGE, toUrl, type ResultsView, type Sort } from './view.ts';

type Field = 'from' | 'to' | 'dates' | 'people';
type SheetView = { name: Field | 'edit' } | { name: 'region'; region: string } | { name: 'filter'; hits: Hit[] } | { name: 'share' };
type PageView = { name: 'home' } | ResultsView | DetailView | { name: 'shared'; id: string } | { name: 'picks' };
const TITLES = { from: '출발지', to: '도착지', region: '지역', dates: '여행 기간', people: '인원', edit: '검색 조건', filter: '필터', share: '친구에게 공유하기' };
const isSheet = (v: PageView | SheetView): v is SheetView => v.name in TITLES;
/** 토스가 위쪽 막대를 그려 주지 않는 곳. 미리보기와 웹사이트에서는 직접 그려요. */
const OUTSIDE = import.meta.env.MODE === 'preview' || import.meta.env.MODE === 'web';
/** 첫 화면의 제목. 웹사이트는 검색에 나올 긴 제목이에요. */
const TITLE = document.title;
/** 주소에 담긴 화면. 표 하나, 검색 결과, 아니면 첫 화면이에요. */
function opened(): PageView {
  const p = new URLSearchParams(location.search), id = p.get('deal');
  return id ? { name: 'shared', id } : fromUrl(p) ?? { name: 'home' };
}

export function App({ me, kept: keptPicks }: { me?: Me; kept: Hit[] }) {
  const today = todayKST();
  const { page: top, sheets, depth, canPop, push, pop, patchPage } = useStack<PageView | SheetView>(opened, isSheet);
  const page = top as PageView;
  const [q, setQ] = useState<Query>(() => page.name === 'results' ? page.q : {
    trip: 'round', from: 'SEL', to: '', start: today, end: addDays(today, 30), dateMode: 'within', adult: 1, child: 0, infant: 0, directOnly: false, sureOnly: false, bulkOnly: false, cheaperOnly: false, ...me,
  });
  const patch = (p: Partial<Query>) => {
    setQ((o) => ({ ...o, ...p }));
    if ('from' in p || 'adult' in p) saveMe({ ...q, ...p });
  };
  const [shelf, setShelf] = useState<Sort>('save');
  const [picks, setPicks] = useState(keptPicks);
  const save = (hit: Hit) => togglePick(hit, today).then(setPicks);

  // 조건을 바꾸는 동안에는 앞에서 본 결과를 흐리게 남겨 두어서 화면이 깜빡이지 않아요.
  const overview = useApi('overview', { ...q, to: '' });
  const kept = useRef<Overview>();
  if (overview.data) kept.current = overview.data;
  const info = overview.failed ? undefined : overview.data ?? kept.current;
  const [picked, setBudget] = useState<number>();
  const cities = info?.wall ?? [], range = priceRange(cities);
  const budget = Math.max(range.min, Math.min(picked ?? firstBudget(cities), range.max));

  const locked = sheets.length > 0;
  useLayoutEffect(() => {
    // 컴퓨터에서는 스크롤 막대가 사라지는 만큼 비워 두어서 화면이 옆으로 밀리지 않아요.
    const root = document.documentElement;
    root.style.setProperty('--gap', locked ? `${innerWidth - root.clientWidth}px` : '0px');
    root.classList.toggle('lock', locked);
  }, [locked]);
  useEffect(() => {
    const about = page.name === 'results' ? `${toLabel(page.q.to)} 항공권` : page.name === 'detail' ? `${cityOf(page.hit.to)} 항공권` : { home: '', picks: '저장한 표', shared: '항공권' }[page.name];
    document.title = about ? `${about} | 막판항공권` : TITLE;
    // 주소를 바꿀 수 없는 곳에서 열려도 화면은 그대로 움직여요.
    const url = page.name === 'results' ? toUrl(page) : page.name === 'detail' ? dealUrl(page.hit.id) : page.name === 'shared' ? dealUrl(page.id) : location.pathname;
    try { history.replaceState(history.state, '', url); } catch { /* 주소는 그대로 둬요 */ }
  }, [page, sheets.length]);
  // 화면이 바뀌면 화면 읽기 프로그램이 새 화면의 처음부터 읽어요.
  const seen = useRef(depth);
  useEffect(() => {
    if (seen.current !== depth) document.querySelector('main')?.focus({ preventScroll: true });
    seen.current = depth;
  }, [depth]);

  const show = (query: Query) => (hit: Hit, regular: RegularFare[]) => push({ name: 'detail', hit, q: query, regular });
  const detail = (view: Omit<DetailView, 'name'>) => <Detail view={view} today={today} saved={picks.some((p) => p.id === view.hit.id)} save={() => save(view.hit)} />;
  const regular = info?.regular ?? [];
  const form = { q, patch, open: (name: Field) => push({ name }) };

  return (
    <>
      {OUTSIDE && (
        <header className="appbar">
          {canPop && <button onClick={() => pop()} aria-label="뒤로"><Icon name="back" size={24} /></button>}
          <b>막판항공권</b>
        </header>
      )}
      {page.name === 'home' && (
        <Home {...form} info={info} busy={!overview.data} failed={overview.failed} retry={overview.retry} budget={budget} setBudget={setBudget} shelf={shelf} setShelf={setShelf}
          run={(p, maxPrice, sort) => push(newResults({ ...q, ...p }, maxPrice, sort))} show={show(q)} today={today} picks={picks} openPicks={() => push({ name: 'picks' })} openShare={() => push({ name: 'share' })} />
      )}
      {page.name === 'results' && (
        <Results view={page} today={today} change={patchPage} edit={() => { setQ(page.q); push({ name: 'edit' }); }}
          openFilter={(hits) => push({ name: 'filter', hits })} show={show(page.q)}
          only={(p) => { patch(p); patchPage({ q: { ...page.q, ...p }, shown: PAGE }, true); }}
          drill={(city) => push({ ...page, q: { ...page.q, to: `city:${city}` } })}
          again={(p) => patchPage(newResults({ ...page.q, ...p }), true)} />
      )}
      {page.name === 'detail' && detail(page)}
      {page.name === 'shared' && <Shared id={page.id} view={(hit) => detail({ hit, q, regular })} home={() => push({ name: 'home' })} />}
      {page.name === 'picks' && <Picks picks={picks} today={today} show={(hit) => show(q)(hit, regular)} drop={save} more={(city) => push(newResults({ ...q, to: `city:${city}` }))} />}

      {sheets.map((v) => isSheet(v) && (
        <Sheet key={v.name} title={v.name === 'region' ? v.region : TITLES[v.name]} close={() => pop()} exit={v.name === 'region' ? () => pop(2) : undefined}>
          {v.name === 'share' && <ShareApp />}
          {v.name === 'edit' && <SearchForm {...form} run={() => { patchPage(newResults(q), true); pop(); }} />}
          {v.name === 'from' && <OriginSheet value={q.from} pick={(from) => { patch({ from }); pop(); }} />}
          {v.name === 'to' && <PlaceSheet from={q.from} value={q.to} cities={info?.cities} pick={(to) => { patch({ to }); pop(); }} more={(region) => push({ name: 'region', region })} />}
          {v.name === 'region' && <RegionSheet region={v.region} from={q.from} value={q.to} cities={info?.cities} pick={(to) => { patch({ to }); pop(2); }} />}
          {v.name === 'dates' && <Calendar q={q} today={today} done={(p) => { patch(p); pop(); }} />}
          {v.name === 'people' && <PassengerSheet q={q} done={(p) => { patch(p); pop(); }} />}
          {v.name === 'filter' && page.name === 'results' && <FilterSheet hits={v.hits} value={page.filter} done={(filter) => { patchPage({ filter }, true); pop(); }} />}
        </Sheet>
      ))}
    </>
  );
}
