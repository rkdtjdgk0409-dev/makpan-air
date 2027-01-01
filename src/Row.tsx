import { createContext, useContext } from 'react';
import type { CityDeal, Hit } from '../shared/types.ts';
import { cityOf, isKorea } from '../shared/places.ts';
import { short } from '../shared/dates.ts';
import { tradeoffs } from '../shared/search.ts';
import { SOURCES } from '../shared/sources.ts';
import { checked, dawnNote, keyFacts, md, pickDay, UNSURE, UNTIMED, whenLines, won } from './format.ts';
import { change } from './kept.ts';
import { Icon, Sticker } from './Sticker.tsx';
import { MAX_COMPARE } from './view.ts';

export const Price = ({ n, from, best }: { n: number; from?: boolean; best?: boolean }) => (
  <b className={best ? 'price tag' : 'price'}>{best && <span className="hide">최저가 </span>}{won(n)}{from && <small>~</small>}</b>
);
export const FEES = '세금 및 유류할증료 포함';

/** 표마다 있는 저장과 비교 단추. 어느 화면에서 눌러도 같은 목록에 담겨요. total이면 목록의 값을 1인 값 대신 모두의 합계로 적어요. */
interface Kit { saved: Hit[]; save: (h: Hit) => void; chosen: Hit[]; choose: (h: Hit) => void; total: boolean; setTotal: (on: boolean) => void }
export const Tools = createContext<Kit>({ saved: [], save: () => {}, chosen: [], choose: () => {}, total: false, setTotal: () => {} });
const has = (l: Hit[], h: Hit) => l.some((x) => x.id === h.id);

export function SaveButton({ h, label }: { h: Hit; label?: boolean }) {
  const { saved, save } = useContext(Tools), on = has(saved, h);
  return <button className={label ? '' : 'mark'} aria-pressed={on} aria-label={label ? undefined : `${cityOf(h.to)} ${short(h.depart)} 표 저장`} onClick={() => save(h)}><Icon name="save" size={22} />{label && (on ? '저장했어요' : '저장')}</button>;
}
export function CompareButton({ h, label }: { h: Hit; label?: boolean }) {
  const { chosen, choose } = useContext(Tools), on = has(chosen, h), full = !on && chosen.length >= MAX_COMPARE;
  return <button className={label ? '' : 'versus'} aria-pressed={on} disabled={full} title={full ? `${MAX_COMPARE}개까지 견줄 수 있어요` : undefined} aria-label={label ? undefined : `${cityOf(h.to)} ${short(h.depart)} 표 비교에 담기`} onClick={() => choose(h)}><Icon name={on ? 'check' : 'plus'} size={20} />비교</button>;
}

/** 한 항목이 두 줄로 갈라지지 않게 붙여요. */
export const dots = (l: (string | false | undefined)[], by = ' · ') => l.flatMap((t) => (t ? t.replaceAll(' ', '\u00a0') : [])).join(by);

/** '1.6(수) → 1.10(일)'. 날짜를 고르는 표는 파는 기간과 일수예요. */
export function days(h: Hit, exact = false) {
  if (!exact && pickDay(h)) return `${short(h.depart)} ~ ${short(h.departTo)} 출발${h.stayDays ? `, ${h.stayDays}일` : ''}`;
  return h.ret ? `${short(h.depart)} → ${short(h.ret)}` : `${short(h.depart)} 출발`;
}
const span = (l: Hit['out'], name: string) => l?.dep && `${name} ${l.dep}${l.arr ? ` → ${l.arr}` : ''}`;

/** 서울에서 떠나면 국제선은 인천, 국내선은 김포가 보통이라 아닐 때만 적어요. */
const leaves = (h: Hit, from: string) => (!from || (from === 'SEL' && (h.from === 'GMP') !== isKorea(h.to))) && `${cityOf(h.from)} 출발`;
const few = (h: Hit) => h.seats !== undefined && h.seats < 10 && `${h.seats}석 남음`;
/** 표를 고를 때 먼저 알아야 하는 것. 출발이 정해지지 않은 표는 눈에 띄게 적어요. */
export function facts(h: Hit, from: string) {
  return dots([leaves(h, from), ...h.airline.split(', '), h.direct === undefined ? '' : h.direct ? '직항' : '경유', h.confirmed && '출발 확정', few(h), !!h.minPeople && h.minPeople > 1 && `${h.minPeople}명부터`]);
}

/** 값 다음으로 눈에 띄는 한 줄. 여럿의 합계, 연차, 돌아오는 시각이고, 정해지지 않았거나 모르는 것은 색을 달리해요. */
function Key({ h, people, total }: { h: Hit; people: number; total?: boolean }) {
  const list = keyFacts(h, people, false, total);
  return list.length ? <span className="key">{list.map((t, i) => <span key={t}>{i > 0 && ' · '}{t === UNSURE || t === UNTIMED ? <em>{dots([t])}</em> : dots([t])}</span>)}</span> : null;
}

/** 도시 한 줄. 대표 표의 날짜와 값이에요. from은 그 표가 도시에서 가장 싼 표일 때, best는 그 도시가 목록에서 가장 쌀 때예요. */
export function CityRow({ c, people, from, best, open }: { c: CityDeal; people: number; from?: boolean; best?: boolean; open: () => void }) {
  const h = c.low, { total } = useContext(Tools), when = pickDay(h) ? `${md(h.depart)}부터` : md(h.depart) + (h.ret ? ` ~ ${md(h.ret)}` : '');
  return (
    <button className="row city" onClick={open}>
      <Sticker city={c.city} size={44} now />
      <span className="lines">
        <span><b>{c.city}</b><b className={best ? 'price tag' : 'price'}>{best && <span className="hide">최저가 </span>}{won(total ? c.price * people : c.price)}{from && c.count > 1 && <small>부터</small>}</b></span>
        <Key h={h} people={people} total={total} />
        <span>{dots([when, h.direct ? '직항' : h.direct === false && '경유', `표 ${c.count.toLocaleString('ko-KR')}개`])}</span>
      </span>
    </button>
  );
}

interface Props {
  h: Hit; open: () => void;
  /** 고른 출발지. 뻔한 공항은 줄마다 적지 않아요. */
  from: string;
  /** 좌석에 앉는 사람 수 */
  people: number;
  exact?: boolean;
  best?: boolean;
  /** 여러 도시가 섞인 목록이면 도시 이름을 앞세워요. */
  mixed?: boolean;
  /** 저장할 때나 지난번에 본 가격. 주면 그때보다 오르내린 값을 적어요. */
  was?: number;
  /** 넓은 화면에서 옆에 펼쳐 둔 표 */
  on?: boolean;
}

/** 표 한 줄. 언제 확인한 값인지까지 함께 보여 줘요. 다른 값보다 싸거나 비싸다는 말은 적지 않아요. */
export function DealRow({ h, open, from, people, exact, best, mixed, was, on }: Props) {
  const src = SOURCES[h.source], { total } = useContext(Tools), dawn = dawnNote(h), fly = dots([span(h.out, '가는 편'), span(h.back, '오는 편')]);
  return (
    <div className={on ? 'deal on' : 'deal'}>
      <button className="row" onClick={open} aria-current={on || undefined}>
        <span className="what">
          <b>{mixed ? cityOf(h.to) : days(h, exact)}</b>
          {mixed && <span className="dawn">{days(h, exact)}</span>}
          <Key h={h} people={people} total={total} />
          <span>{facts(h, from)}{mixed && !src.bulk && ' · 일반 항공권'}</span>
          {(dawn || fly) && <span className={dawn ? 'dawn' : ''}>{dawn || fly}</span>}
          {was && <span className={h.price < was ? 'good' : ''}>{change(was, h.price)}</span>}
          <span className="seen">{dots([src.name, checked(h.collectedAt)])}</span>
        </span>
        <Price n={total ? h.price * people : h.price} from={h.priceIsFrom} best={best} />
      </button>
      <SaveButton h={h} />
      <CompareButton h={h} />
    </div>
  );
}

/** 첫 화면의 표 한 줄. 도시 스티커를 앞세우고, 표를 열기 전에 볼 것만 적어요. */
export function StickerRow({ h, today, from, people, open }: { h: Hit; today: string; from: string; people: number; open: () => void }) {
  const src = SOURCES[h.source], about = dots([...h.airline.split(', '), leaves(h, from), h.direct && '직항', !src.bulk && '일반 항공권', few(h)], ', ');
  // 귀국일 확인은 거의 모든 표에 해당해서 상세에서 알리고, 짧은 일정은 날짜로, 출발 미확정은 윗줄로 이미 보여요.
  const mind = dots(tradeoffs(h, today).filter((t) => !['귀국일 확인 필요', '짧은 일정', UNSURE].includes(t)).slice(0, 3), ', ');
  return (
    <button className="row" onClick={open}>
      <Sticker city={cityOf(h.to)} size={56} />
      <span className="what"><b>{cityOf(h.to)}</b><Key h={h} people={people} />{whenLines(h).map((l) => <span key={l}>{l}</span>)}<span>{about}{mind && ', '}<em>{mind}</em></span></span>
      <span className="how"><Price n={h.price} from={h.priceIsFrom} /><span>{src.name}</span></span>
    </button>
  );
}

export const Failed = ({ retry }: { retry: () => void }) => (
  <div className="state" role="alert">
    <Sticker city="none" size={104} /><h2>항공권을 불러오지 못했어요</h2><p>인터넷 연결을 확인하고 다시 시도해 주세요.</p>
    <button className="btn" onClick={retry}>다시 시도</button>
  </div>
);
