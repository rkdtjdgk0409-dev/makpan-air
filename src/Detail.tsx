import { useContext, useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Hit, Leg, Query, RegularFare } from '../shared/types.ts';
import { cityOf, place } from '../shared/places.ts';
import { addDays, diffDays, short } from '../shared/dates.ts';
import { compareLinks, compareReturn, saving, tradeoffs } from '../shared/search.ts';
import { SOURCES } from '../shared/sources.ts';
import { compareRows } from './compare.ts';
import { cantSeat, checked, guide, passengerLabel, perPerson, shareText, won } from './format.ts';
import { Links } from './Links.tsx';
import { Instead } from './Picks.tsx';
import { CompareButton, dots, FEES, SaveButton, Tools } from './Row.tsx';
import { StaySection, useRooms } from './Stays.tsx';
import { Icon, Sticker } from './Sticker.tsx';
import { openOutside, send, track } from './toss.ts';
import { PREVIEW, useCheck } from './api.ts';
import { dealUrl, newResults, type ResultsView } from './view.ts';

export interface DetailView { name: 'detail'; hit: Hit; q: Query; cap: number; regular: RegularFare[] }

/** 떠나고 내리는 네 지점. 시각은 모두 현지 시각이고, 여행지의 시각은 노란색이에요. */
function Band({ h, today }: { h: Hit; today: string }) {
  const [here, there] = [cityOf(h.from), cityOf(h.to)], pickDay = h.departFrom !== h.departTo, seller = SOURCES[h.source].name;
  const at = (day: string | undefined, leg: Leg | undefined, k: 'dep' | 'arr') => ({ day: day && short(k === 'arr' ? addDays(day, leg?.arrDayOffset ?? 0) : day), time: leg?.[k] });
  const points = [
    { ...at(h.depart, h.out, 'dep'), name: `${here} 출발`, away: false }, { ...at(h.depart, h.out, 'arr'), name: `${there} 도착`, away: true },
    ...(h.trip === 'round' ? [{ ...at(h.ret, h.back, 'dep'), name: `${there} 출발`, away: true }, { ...at(h.ret, h.back, 'arr'), name: `${here} 도착`, away: false }] : []),
  ].filter((p) => p.time);
  if (pickDay || !points.length) {
    // 시각을 모르거나 날을 고르는 표는 아는 날짜만 보여 줘요.
    return (
      <div className="band plain">
        <p><span>{here} 출발</span><b>{pickDay ? `${short(h.departFrom < today ? today : h.departFrom)} ~ ${short(h.departTo)} 중 하루` : short(h.depart)}</b></p>
        {h.trip === 'round' && <p><span>{there} 출발</span><b>{!pickDay && h.ret ? short(h.ret) : h.stayDays ? `떠나는 날 포함 ${h.stayDays}일째` : `${seller}에서 골라요`}</b></p>}
        <small>비행 시각은 {seller}에서 확인해야 해요</small>
      </div>
    );
  }
  return (
    <ol className="band" style={{ '--n': points.length } as CSSProperties}>
      {points.map((p) => <li key={p.name} className={p.away ? 'away' : ''}><span>{p.day}</span><b>{p.time}</b><i aria-hidden="true" /><span>{p.name}</span></li>)}
    </ol>
  );
}

/** 판매처에 다녀오면 화면 안에 나오는 카드. 예약했으면 숙소로, 표가 없었으면 비슷한 표로 이어 줘요. */
function Back({ seller, stay, close, list, show, open, id }: { seller: string; stay: boolean; close: () => void; list: ResultsView; id: string; show: (h: Hit) => void; open: (v: ResultsView) => void }) {
  const [said, say] = useState<'booked' | 'gone'>();
  const tell = (what: 'booked' | 'gone') => { track('after_seller', { answer: what }); say(what); };
  return (
    <section className="back" aria-label="판매처에 다녀온 다음">
      {!said ? <>
        <h2>{seller}에 그 표가 있었나요?</h2>
        <div><button className="btn sub" onClick={() => tell('booked')}>예약했어요</button><button className="btn sub" onClick={() => tell('gone')}>표가 없었어요</button></div>
        <button className="link" onClick={close}>아직 보고 있어요</button>
      </> : said === 'booked' ? <>
        <h2>확정 연락부터 받으세요</h2>
        <p>{seller}에서 예약이 확정됐다는 연락을 받은 다음에 숙소를 잡으면 안전해요.</p>
        <div>{stay && <button className="btn sub" onClick={() => { document.getElementById('stays')?.scrollIntoView(); }}>숙소 보기</button>}<button className="btn sub" onClick={close}>닫기</button></div>
      </> : <>
        <h2>금방 마감됐나 봐요</h2>
        <Instead list={list} except={id} show={show} open={open} />
        <button className="link" onClick={close}>닫기</button>
      </>}
    </section>
  );
}

interface Props {
  view: Omit<DetailView, 'name'>; today: string;
  show: (h: Hit) => void; open: (v: ResultsView) => void;
  /** 이 노선의 조건을 저장했는지, 저장하기 */
  kept: (v: ResultsView) => boolean; keep: (v: ResultsView) => void;
  /** 인원을 고르는 시트 열기 */
  askPeople: () => void;
  /** 넓은 화면에서 목록 옆에 펼쳤으면 true */
  beside?: boolean;
}

export function Detail({ view: { hit: listed, q, cap, regular }, today, show, open, kept, keep, askPeople, beside }: Props) {
  const src = SOURCES[listed.source], city = cityOf(listed.to), { saved } = useContext(Tools);
  const now = useCheck(listed.id, src.bulk);
  // 다시 확인한 값이 있으면 화면의 값과 좌석을 그 값으로 바꿔요.
  const hit = typeof now === 'object' && now.state === 'ok' ? { ...listed, price: now.price, seats: now.seats, collectedAt: now.collectedAt } : listed;
  const state = now === 'asking' ? now : now?.state;
  const people = q.adult + q.child, stay = useRooms(hit, q, today), stays = useRef<HTMLDivElement>(null);
  const list = newResults({ ...q, trip: hit.trip, from: q.from || hit.from, to: `city:${city}` }, cap), why = cantSeat(hit, people);
  const cant = why && <>{why} <button className="link" onClick={() => open(list)}>{people}명이 탈 표 찾기</button></>;

  // 판매처로 나갔다가 이 화면으로 돌아왔는지
  const left = useRef(false), [back, setBack] = useState(false);
  useEffect(() => {
    const seen = () => { if (document.visibilityState === 'visible' && left.current) { left.current = false; setBack(true); scrollTo(0, 0); } };
    document.addEventListener('visibilitychange', seen);
    return () => document.removeEventListener('visibilitychange', seen);
  }, []);
  const [said, setSaid] = useState<string>();
  const share = async () => {
    // 미리보기는 남이 못 여니까 웹사이트의 주소를 보내요.
    const url = dealUrl(hit, q, cap), said = await send(shareText(hit), url, new URL(url, import.meta.env.MODE === 'web' ? location.href : __SITE__).href);
    if (said) { setSaid(said); setTimeout(setSaid, 2000); }
  };

  const ret = compareReturn(hit, q), pickDay = hit.departFrom !== hit.departTo;
  const { usual } = hit, seller = SOURCES[usual?.source ?? 'myrealtrip'].name;
  const seen = regular.filter((r) => r.from === hit.from && r.to === hit.to)
    .sort((a, b) => Math.abs(diffDays(a.depart, hit.depart)) - Math.abs(diffDays(b.depart, hit.depart))).slice(0, 2);
  const refs = [...(usual ? [{ ...usual, seller }] : []), ...seen], top = Math.max(hit.price, ...refs.map((r) => r.price));
  const links = compareLinks({ ...hit, ret }, q);
  const facts = compareRows([hit], q, today).filter((r) => ['쓰는 연차', '출발 확정', '남은 좌석', '부치는 짐', '환불과 변경'].includes(r.name));
  const mind = [...tradeoffs(hit, today).filter((t) => !['귀국일 확인 필요', '출발 미확정', '짧은 일정', '밤 출발', '새벽 출발'].includes(t)), ...(hit.notes ?? [])];
  const Root = beside ? 'div' : 'main';
  return (
    <Root className="detail" tabIndex={-1}>
      <header className="ticket">
        <h1>{cityOf(hit.from)} <Icon name="to" /><span className="hide">에서</span> {city}</h1>
        <Sticker city={city} size={72} now />
        <p className="cost"><b className={(saving(hit) ?? 0) > 0 ? 'tag' : ''}>{won(hit.price)}{hit.priceIsFrom && <small>~</small>}</b> 1인 {hit.trip === 'round' ? '왕복' : '편도'}</p>
        <p className="state-line">{dots([hit.confirmed === false ? '출발 미확정' : hit.confirmed && '출발 확정', hit.seats !== undefined && `${hit.seats}석 남음`, `${src.name} ${checked(hit.collectedAt)}`])}</p>
        {/* 숙소를 기다릴 때도 한 줄을 차지해서, 값이 온 뒤에 아래 단추가 밀리지 않아요. */}
        {stay.now && !stay.now.unsure && <p className="state-line">{stay.state === 'ok'
          ? <a href="#stays" onClick={(e) => { e.preventDefault(); stays.current?.scrollIntoView(); }}>숙소까지 더하면 1인 {won(perPerson(hit.price, stay.picks[0].total, people))}부터</a>
          : <span>{stay.state === 'asking' ? '숙소까지 더한 값을 찾고 있어요' : stay.state === 'failed' ? (PREVIEW ? '이 표의 숙소는 미리보기에 담지 않았어요' : '숙소 가격은 받지 못했어요') : '이 날짜에 맞는 숙소는 찾지 못했어요'}</span>}</p>}
        <div className="acts" aria-live="polite"><SaveButton h={hit} label /><CompareButton h={hit} label /><button onClick={share}><Icon name="send" />{said ?? '보내기'}</button></div>
      </header>

      {state && state !== 'unknown' && (
        <p className={state === 'gone' || hit.price !== listed.price ? 'asked news' : 'asked'} role="status">
          {state === 'asking' ? `${src.name}에 지금 값을 다시 묻고 있어요`
            : state === 'gone' ? `방금 확인하니 ${src.name}에 이 표가 안 보여요. 마감됐을 수 있어요`
            : hit.price === listed.price ? `방금 ${src.name}에서 다시 확인한 값이에요`
            : `방금 확인하니 ${won(listed.price)}에서 ${won(hit.price)}으로 바뀌었어요`}
        </p>
      )}
      {cant && <p className="asked news" role="status">{cant}</p>}
      {back && <Back seller={src.name} stay={stay.picks.length > 0} close={() => setBack(false)} list={list} id={hit.id} show={show} open={open} />}
      {saved.some((s) => s.id === hit.id) && !kept(list) && (
        <p className="asked news">{city} 조건도 저장해 두면 다음에 열 때 새 표를 세어 드려요. <button className="link" onClick={() => keep(list)}>조건 저장</button></p>
      )}

      <section>
        <h2>일정</h2>
        <Band h={hit} today={today} />
        <p className="hint">{dots(hit.airline.split(', '))}<br />{dots([hit.direct === undefined ? '' : hit.direct ? '직항' : '경유', hit.out?.flight && `가는 편 ${hit.out.flight}`, place(hit.to)?.name])}{hit.out?.dep && <><br />시각은 모두 현지 시각이에요</>}</p>
        {pickDay && <p className="hint">가격은 이 기간의 최저가예요. 고른 날짜에 따라 더 비쌀 수 있어요.</p>}
      </section>

      <section>
        <h2>예약 전에 확인할 점</h2>
        <dl className="facts">
          {facts.map((r) => <div key={r.name}><dt>{r.name}</dt><dd>{r.cells[0]}</dd></div>)}
          <div><dt>표 종류</dt><dd>{src.bulk ? '여행사 땡처리' : '일반 항공권'}</dd></div>
        </dl>
        {mind.length > 0 && <ul className="mindful">{mind.map((m) => <li key={m}>{m}</li>)}</ul>}
      </section>

      <div ref={stays}><StaySection h={hit} q={q} stay={stay} askPeople={askPeople} cant={cant} /></div>

      <section>
        <h2>가격 비교</h2>
        {refs.length > 0 && <>
          <ul className="bars">
            <li><span>이 표</span><b>{won(hit.price)}{hit.priceIsFrom && '~'}</b><i className="deal-bar" style={{ width: `${(hit.price / top) * 100}%` }} /></li>
            {refs.map((r) => (
              <li key={r.seller + r.depart}><span>{r.seller} {short(r.depart)} ~ {short(r.ret)}{'card' in r && r.card && `, ${r.card} 결제`}</span><b>{won(r.price)}</b><i style={{ width: `${(r.price / top) * 100}%` }} /></li>
            ))}
          </ul>
          <p className="hint">견준 값은 참고 가격이에요. 부치는 짐과 비행 시각이 이 표와 다를 수 있고, 저장된 값이라 예약할 때 달라질 수 있어요.</p>
        </>}
        <p className="ask">{short(hit.depart)}{ret && ` ~ ${short(ret)}`} 일반 항공권 찾기</p>
        <Links list={links.filter((l) => l.sameTrip)} />
        <p className="ask">항공사 홈페이지</p>
        <Links list={links.filter((l) => !l.sameTrip)} />
      </section>

      <div className="bar">
        <p><b>{src.name}</b> {guide(hit)}</p>
        <div><span>{passengerLabel(q)}</span><b>{won(hit.price * people)}{hit.priceIsFrom && '~'}</b><span className="hide">{FEES}</span></div>
        <a className="btn" href={hit.url} target="_blank" rel="noreferrer" onClick={(e) => { left.current = true; track('open_seller', { seller: hit.source, special: !!src.bulk, in_budget: !cap || hit.price <= cap }); openOutside(e); }}>{src.name}에서 보기</a>
      </div>
    </Root>
  );
}
