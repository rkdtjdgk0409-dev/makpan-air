import type { Hit } from '../shared/types.ts';
import { cityOf, isKorea } from '../shared/places.ts';
import { saving, tradeoffs } from '../shared/search.ts';
import { SOURCES } from '../shared/sources.ts';
import { versus, whenLines, won } from './format.ts';
import { change } from './kept.ts';
import { Sticker } from './Sticker.tsx';

export const Price = ({ n, from, best }: { n: number; from?: boolean; best?: boolean }) => (
  <b className={best ? 'price tag' : 'price'}>{best && <span className="hide">최저가 </span>}{won(n)}{from && <small>~</small>}</b>
);

export const COMPARED = '같은 날짜의 일반 항공권 최저가와 견줬어요';

interface Props {
  h: Hit; today: string; open: () => void;
  /** 고른 출발지. 뻔한 공항은 줄마다 적지 않아요. */
  from: string;
  exact?: boolean;
  best?: boolean;
  /** 한 도시의 표만 모은 목록이면 도시 대신 떠나는 날을 앞세워요. */
  alone?: boolean;
  /** 저장할 때의 가격. 주면 일반 항공권 대신 그때와 견줘요. */
  was?: number;
}

/** 한 항목이 두 줄로 갈라지지 않게 붙여요. */
const list = (l: (string | false | undefined)[]) => l.flatMap((t) => (t ? t.replaceAll(' ', '\u00a0') : [])).join(', ');

/** 표 한 줄. 첫 화면과 검색 결과, 저장한 표가 같이 써요. */
export function DealRow({ h, today, open, from, exact, best, alone, was }: Props) {
  const src = SOURCES[h.source];
  // 서울에서 떠나면 국제선은 인천, 국내선은 김포가 보통이라 아닐 때만 적어요.
  const far = !from || (from === 'SEL' && (h.from === 'GMP') !== isKorea(h.to));
  const facts = list([...h.airline.split(', '), far && `${cityOf(h.from)} 출발`, h.direct && '직항', !src.bulk && '일반 항공권', h.seats !== undefined && h.seats < 10 && `${h.seats}석 남음`]);
  // 귀국일 확인은 거의 모든 표에 해당해서 상세에서 알리고, 짧은 일정은 날짜로 이미 보여요.
  const mind = list(tradeoffs(h, today).filter((t) => t !== '귀국일 확인 필요' && t !== '짧은 일정').slice(0, 3));
  const when = whenLines(h, exact), title = alone ? when.shift() : cityOf(h.to);
  const save = saving(h), [side, good] = was ? [change(was, h.price), h.price < was] : [versus(save), save !== undefined && save > 0];
  return (
    <button className="row" onClick={open}>
      {!alone && <Sticker city={cityOf(h.to)} size={56} />}
      <span className="what"><b>{title}</b>{when.map((l) => <span key={l}>{l}</span>)}<span>{facts}{mind && ', '}<em>{mind}</em></span></span>
      <span className="how"><Price n={h.price} from={h.priceIsFrom} best={best} />{side && <span className={good ? 'good' : ''}>{side}</span>}<span>{src.name}</span></span>
    </button>
  );
}

export const Failed = ({ retry }: { retry: () => void }) => (
  <div className="state" role="alert">
    <Sticker city="none" size={104} /><h2>항공권을 불러오지 못했어요</h2><p>인터넷 연결을 확인하고 다시 시도해 주세요.</p>
    <button className="btn" onClick={retry}>다시 시도</button>
  </div>
);
