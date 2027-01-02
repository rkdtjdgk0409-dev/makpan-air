import { useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import type { CityDeal, Hit, Query } from '../shared/types.ts';
import { CITIES, citiesIn, DOMESTIC_ONLY, ORIGINS, POPULAR } from '../shared/places.ts';
import { addDays, diffDays, short } from '../shared/dates.ts';
import { SOURCES } from '../shared/sources.ts';
import { airlines, applyFilter, bagIn, NO_FILTER, STAYS, TIMES, type Filter, type List } from './filter.ts';
import { priceRange } from './budget.ts';
import { man, passengerLabel } from './format.ts';
import { useApi } from './api.ts';
import { Flags, Range } from './Home.tsx';
import { Icon, Sticker } from './Sticker.tsx';

/** 브라우저의 dialog를 써서 초점 가두기와 되돌리기, Esc 닫기를 맡겨요. 시트 안에서 더 들어간 화면에는 exit을 줘요. */
export function Sheet({ title, close, exit, children }: { title: string; close: () => void; exit?: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null), gone = useRef(false);
  useLayoutEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => {
      gone.current = true;
      // 화면에서 지우기 전에, 위에 겹친 시트부터 닫아야 눌렀던 버튼으로 초점이 돌아가요.
      for (const s of [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].reverse()) if (d.open) s.close();
    };
  }, []);
  const back = () => ref.current!.close(), shut = exit ?? back;
  return (
    <dialog className={exit ? 'sheet deep' : 'sheet'} aria-label={title} ref={ref} onClose={() => gone.current || close()} onClick={(e: MouseEvent) => e.target === ref.current && shut()}>
      <div className="panel">
        <header>
          {exit && <button onClick={back} aria-label="뒤로"><Icon name="back" size={24} /></button>}
          <h2>{title}</h2><button onClick={shut} aria-label="닫기"><Icon name="x" size={22} /></button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

function PlaceRow({ on, pick, city, title, sub, right }: { on: boolean; pick: () => void; city?: string; title: string; sub: string; right?: string }) {
  return (
    <button className="pick" aria-pressed={on} onClick={pick}>
      {city !== undefined && <Sticker city={city} size={44} />}
      <span><b>{title}</b><span>{sub}</span></span>{right && <em className={right.endsWith('~') ? '' : 'no'}>{right}</em>}
    </button>
  );
}

export function OriginSheet({ value, pick }: { value: string; pick: (code: string) => void }) {
  return (
    <div className="body">
      {ORIGINS.map((p) => <PlaceRow key={p.code} on={value === p.code} pick={() => pick(p.code)} title={p.city} sub={p.name} />)}
      <PlaceRow on={value === ''} pick={() => pick('')} title="전체 출발지" sub="국내 모든 공항" />
      <section className="zone">
        <h3>국내선만 다니는 공항</h3>
        <ul className="boxes">{DOMESTIC_ONLY.map((p) => <li key={p.code}><button className="box" aria-pressed={value === p.code} onClick={() => pick(p.code)}>{p.city}</button></li>)}</ul>
      </section>
    </div>
  );
}

/** cities는 지금 조건의 도시별 최저가예요. 아직 모르면 비워 두고, 그때는 표가 없는 도시를 구분하지 않아요. */
interface PlaceProps { from: string; value: string; cities?: CityDeal[]; pick: (to: string) => void }
const prices = (cities?: CityDeal[]) => cities && new Map(cities.map((c) => [c.city, c.price]));

function Boxes({ list, value, price, pick, tag }: { list: string[]; value: string; price?: Map<string, number>; pick: (to: string) => void; tag?: boolean }) {
  const low = tag && price?.get(list[0]);
  return (
    <ul className="boxes">
      {list.map((city) => {
        const n = price?.get(city), none = price && n === undefined;
        return (
          <li key={city}><button className={none ? 'box no' : 'box'} aria-pressed={value === `city:${city}`} onClick={() => pick(`city:${city}`)}>
            {city}{tag && n && <span className={n === low ? 'tag' : ''}>{man(n)}~</span>}{none && <span className="hide">표 없음</span>}
          </button></li>
        );
      })}
    </ul>
  );
}

/** 지역마다 많이 가는 도시만 먼저 보여 줘요. 나머지는 전체보기나 찾기로 가요. */
export function PlaceSheet({ from, value, cities, pick, more }: PlaceProps & { more: (region: string) => void }) {
  const [word, setWord] = useState('');
  const w = word.trim().toLowerCase(), price = prices(cities);
  const found = w ? CITIES.filter((c) => c.words.includes(w)).sort((a, b) => +!!price?.has(b.city) - +!!price?.has(a.city)) : [];
  return (
    <div className="body tall">
      <div className="find"><input id="place" type="search" name="place" autoComplete="off" spellCheck={false} placeholder="도시, 나라, 공항 이름으로 찾기" value={word} onChange={(e) => setWord(e.target.value)} aria-label="도시, 나라, 공항 검색" /></div>
      {w ? found.map((c) => (
        <PlaceRow key={c.city} on={value === `city:${c.city}`} pick={() => pick(`city:${c.city}`)} city={c.city} title={c.city} sub={c.names.join(', ')}
          right={price && (price.has(c.city) ? `${man(price.get(c.city)!)}~` : '표 없음')} />
      )) : <>
        <button className="box any" aria-pressed={!value} onClick={() => pick('')}>전 세계 어디든지</button>
        <button className="box any" aria-pressed={value === 'region:해외'} onClick={() => pick('region:해외')}>해외 어디든지</button>
        {price && <p className="hint">회색 칸은 지금 조건에 표가 없는 도시예요</p>}
        {Object.entries(POPULAR).map(([region, popular]) => {
          const all = citiesIn(region, from), list = popular.filter((c) => all.includes(c));
          return (
            <section className="zone" key={region}>
              <h3>{region}</h3>{all.length > list.length && <button className="all" onClick={() => more(region)} aria-label={`${region} 전체보기`}>전체보기<Icon name="next" size={16} /></button>}
              <Boxes list={list} value={value} price={price} pick={pick} />
            </section>
          );
        })}
      </>}
      {w && !found.length && <p className="empty">‘{word.trim()}’에 맞는 도시가 없어요. 도시나 나라 이름으로 찾아 보세요.</p>}
    </div>
  );
}

/** 한 지역의 모든 도시. 표가 있는 도시를 싼 순서로 먼저 보여 줘요. */
export function RegionSheet({ region, from, value, cities, pick }: PlaceProps & { region: string }) {
  const price = prices(cities), all = citiesIn(region, from);
  const on = price ? all.filter((c) => price.has(c)).sort((a, b) => price.get(a)! - price.get(b)!) : all;
  const off = all.filter((c) => !on.includes(c));
  return (
    <div className="body tall">
      {on.length > 0 && <>
        <button className="box any" aria-pressed={value === `region:${region}`} onClick={() => pick(`region:${region}`)}>{region} 어디든지</button>
        {price && <h3>지금 조건에 표가 있는 곳</h3>}
        <Boxes list={on} value={value} price={price} pick={pick} tag />
      </>}
      {off.length > 0 && <>
        <h3>지금 조건에 표가 없는 곳</h3>
        <p className="hint">고르면 다른 사이트의 검색으로 이어 드려요</p>
        <Boxes list={off} value={value} price={price} pick={pick} />
      </>}
    </div>
  );
}

export function Calendar({ q, today, done }: { q: Query; today: string; done: (p: Partial<Query>) => void }) {
  const [mode, setMode] = useState(q.dateMode);
  const [start, setStart] = useState(q.start);
  const [end, setEnd] = useState<string | null>(q.end);
  const single = mode === 'exact' && q.trip === 'oneway';
  const months = Array.from({ length: 6 }, (_, i) => {
    const m = +today.slice(5, 7) - 1 + i;
    return `${+today.slice(0, 4) + Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, '0')}`;
  });
  const tap = (d: string) => {
    if (single) { setStart(d); setEnd(d); return; }
    // 왕복은 하룻밤 이상이라 같은 날을 두 번 누르면 시작일로 다시 잡아요.
    if (end || d < start || (d === start && q.trip === 'round')) { setStart(d); setEnd(null); } else setEnd(d);
  };
  const last = single ? start : end;
  return (
    <>
      <div className="body">
        <div className="tabs" role="group" aria-label="날짜 찾는 방법">
          <button aria-pressed={mode === 'within'} onClick={() => setMode('within')}>이 기간 안에서</button>
          <button aria-pressed={mode === 'exact'} onClick={() => setMode('exact')}>정확한 날짜</button>
        </div>
        <p className="hint">{mode === 'within' ? '고른 기간 안에 다녀올 수 있는 표를 모두 찾아요.' : single ? '이날 떠나는 표만 찾아요.' : '가는 날과 오는 날이 딱 맞는 표만 찾아요.'}</p>
        {mode === 'within' && (
          <div className="presets">{[7, 15, 30, 60].map((n) => (
            <button key={n} className="chip" aria-pressed={start === today && end === addDays(today, n)} onClick={() => { setStart(today); setEnd(addDays(today, n)); }}>{n}일 안</button>
          ))}</div>
        )}
        {months.map((m) => {
          const first = `${m}-01`;
          const pad = new Date(first + 'T00:00:00Z').getUTCDay();
          const days = diffDays(first, addDays(first, 31).slice(0, 7) + '-01');
          return (
            <section key={m} className="month"><h3>{+m.slice(0, 4)}년 {+m.slice(5)}월</h3>
              <div className="days">
                {[...'일월화수목금토'].map((c) => <i key={c}>{c}</i>)}
                {Array.from({ length: days }, (_, i) => {
                  const d = addDays(first, i);
                  const edge = d === start || d === last;
                  const mid = !!last && d > start && d < last;
                  return <button key={d} style={i ? undefined : { gridColumnStart: pad + 1 }} disabled={d < today} aria-pressed={edge} aria-label={short(d)}
                    className={[edge ? 'edge' : mid ? 'mid' : '', !!last && start < last && d === start ? 'a' : '', !!last && start < last && d === last ? 'z' : ''].join(' ')} onClick={() => tap(d)}><span>{i + 1}</span></button>;
                })}
              </div>
            </section>
          );
        })}
      </div>
      <footer><button className="btn wide" disabled={!last} onClick={() => done({ dateMode: mode, start, end: last! })}>
        {last ? (single ? `${short(start)} 선택` : `${short(start)} ~ ${short(last)} 선택`) : '끝나는 날을 골라 주세요'}
      </button></footer>
    </>
  );
}

export function PassengerSheet({ q, done }: { q: Query; done: (p: Partial<Query>) => void }) {
  const [n, setN] = useState({ adult: q.adult, child: q.child, infant: q.infant });
  const seats = n.adult + n.child;
  const rows = [
    ['adult', '성인', '만 12세 이상', n.adult > Math.max(1, n.infant), seats < 9],
    ['child', '소아', '만 2세~11세', n.child > 0, seats < 9],
    ['infant', '유아', '만 2세 미만, 성인 1명당 1명', n.infant > 0, n.infant < n.adult],
  ] as const;
  return (
    <>
      <div className="body">{rows.map(([k, label, sub, less, more]) => (
        <div className="stepper" key={k}>
          <div><b>{label}</b><span>{sub}</span></div>
          <button aria-label={`${label} 줄이기`} disabled={!less} onClick={() => setN({ ...n, [k]: n[k] - 1 })}>−</button>
          <output aria-live="polite">{n[k]}</output>
          <button aria-label={`${label} 늘리기`} disabled={!more} onClick={() => setN({ ...n, [k]: n[k] + 1 })}>+</button>
        </div>))}
      </div>
      <footer><button className="btn wide" onClick={() => done(n)}>{passengerLabel(n)} 선택</button></footer>
    </>
  );
}

/** 필터 조건 묶음. 시트와, 넓은 화면의 왼쪽 칸이 같이 써요. */
export function Filters({ q, patch, f, set, hits }: { q: Query; patch: (p: Partial<Query>) => void; f: Filter; set: (f: Filter) => void; hits: Hit[] }) {
  const top = priceRange(hits), { min, max } = priceRange(hits, f.maxPrice ? f.maxPrice / 10000 : undefined), cap = f.maxPrice ? f.maxPrice / 10000 : max;
  const toggle = (k: List, v: string) => set({ ...f, [k]: f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v] });
  const group = (title: string, k: List, items: [string, string][], hint?: string) => (
    <section><h3>{title}</h3>{hint && <p className="hint">{hint}</p>}<div className={k === 'dow' ? 'week' : 'wrap'}>{items.map(([v, label]) => (
      <button key={v} className="chip" aria-pressed={f[k].includes(v)} onClick={() => toggle(k, v)}>{label}</button>))}</div></section>
  );
  const uniq = (l: string[]) => [...new Set(l)].sort();
  return (
    <>
      {max > min && <section className="cap"><h3>1인 최대 가격 <b>{f.maxPrice ? `${cap}만원` : '제한 없음'}</b></h3>
        <Range name="max-price" label="1인 최대 가격" value={cap} min={min} max={max} say={f.maxPrice ? `${cap}만원 이하` : '제한 없음'} set={(n) => set({ ...f, maxPrice: n >= max && n >= top.max ? 0 : n * 10000 })} /></section>}
      <section><h3>표 조건</h3><Flags q={q} patch={patch} leave /></section>
      {group('떠나는 요일', 'dow', [...'월화수목금토일'].map((d) => [d, d]))}
      {hits.some((h) => h.stayDays) && group('여행 일수', 'stay', STAYS.map(([k, l]) => [k, l]), hits.some((h) => !h.stayDays) ? '일수를 고르면 며칠 일정인지 알려 주는 표만 나와요' : undefined)}
      {hits.some((h) => h.out?.dep) && group('가는 편 출발 시간', 'time', TIMES.map(([k, l]) => [k, l]), hits.some((h) => !h.out?.dep) ? '시간을 고르면 비행 시각을 알려 주는 표만 나와요' : undefined)}
      {(f.bag.length > 0 || hits.some(bagIn)) && group('부치는 짐', 'bag', [['in', '값에 포함된 표만']], '짐 값을 미리 알려 주는 곳은 Kiwi.com뿐이라, 다른 곳의 표는 따로 모아 둬요')}
      {group('파는 곳', 'source', uniq([...hits.map((h) => h.source), ...f.source]).map((s) => [s, SOURCES[s as Hit['source']]?.name ?? s]))}
      {group('항공사', 'airline', uniq([...hits.flatMap(airlines), ...f.airline]).map((a) => [a, a]))}
    </>
  );
}

export function FilterSheet({ q: asked, value, done }: { q: Query; value: Filter; done: (f: Filter, q: Query) => void }) {
  const [f, setF] = useState(value), [q, setQ] = useState(asked);
  const { data } = useApi('search', q), kept = useRef<Hit[]>([]);
  if (data) kept.current = data.hits;
  const n = applyFilter(kept.current, f).length;
  return (
    <>
      <div className="body"><Filters q={q} patch={(p) => setQ({ ...q, ...p })} f={f} set={setF} hits={kept.current} /></div>
      <footer className="two"><button className="btn sub" onClick={() => { setF(NO_FILTER); setQ({ ...q, directOnly: false, sureOnly: false, cheaperOnly: false, bulkOnly: false, leave: undefined, by: undefined }); }}>초기화</button><button className="btn wide" onClick={() => done(f, q)}>표 {n.toLocaleString('ko-KR')}개 보기</button></footer>
    </>
  );
}
