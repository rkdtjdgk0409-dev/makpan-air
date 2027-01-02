export type SourceId = 'modetour' | 'hanatour' | 'onlinetour' | 'ttang' | 'ybtour' | 'jejudotcom' | 'jejuair' | 'myrealtrip' | 'kiwi';

export interface Leg {
  /** HH:mm, 현지 시각. 판매처가 공개하지 않으면 비워요. */
  dep?: string;
  arr?: string;
  /** 도착이 출발 다음 날이면 1 */
  arrDayOffset?: number;
  /** 항공사와 편명. 가는 편과 오는 편을 따로 고르는 표에만 있어요. */
  flight?: string;
}

/** 판매처마다 다른 형식을 이 모양 하나로 맞춰요. */
export interface Deal {
  id: string;
  source: SourceId;
  /** 가는 편과 오는 편의 항공사가 다르면 ', '로 이어요. */
  airline: string;
  from: string;
  to: string;
  /** 출발 가능한 첫날과 마지막 날(YYYY-MM-DD). 날짜가 고정된 표는 둘이 같아요. */
  departFrom: string;
  departTo: string;
  trip: 'round' | 'oneway';
  /** 왕복 일정 일수. 3이면 출발일 포함 3일째에 돌아와요. 판매처가 목록에 안 알려 주면 비워요. */
  stayDays?: number;
  out?: Leg;
  back?: Leg;
  direct?: boolean;
  /** 성인 1인 총액(원). 세금과 유류할증료 포함. */
  price: number;
  /** "~부터" 가격이면 true */
  priceIsFrom?: boolean;
  seats?: number;
  /** 최소 예약 인원 */
  minPeople?: number;
  /** 인원이 모여야 출발이 정해지는 표면 false. 판매처가 안 알려 주면 비워요. */
  confirmed?: boolean;
  notes?: string[];
  /** 같은 날짜에 떠나는 일반 왕복 항공권 최저가. 땡처리 표에만 있어요. */
  usual?: Usual;
  url: string;
  collectedAt: string;
  /** 우리 목록에 처음 나온 시각. 처음부터 있던 표는 몰라서 비워요. */
  since?: string;
}

export interface Usual {
  price: number;
  /** 이 값으로 파는 곳. 비어 있으면 마이리얼트립의 최저가 달력에서 본 값이에요. */
  source?: SourceId;
  airline: string;
  depart: string;
  ret: string;
  /** 이 카드로 결제할 때만 되는 값이면 카드 이름 */
  card?: string;
}

export interface Query {
  trip: 'round' | 'oneway';
  /** 공항 코드, 'SEL'(인천+김포), 또는 ''(전체) */
  from: string;
  /** 공항 코드, 'city:도쿄' 같은 도시, 'region:일본' 같은 지역, 또는 ''(어디든지) */
  to: string;
  start: string;
  end: string;
  /** within: 기간 안의 모든 일정, exact: 가는 날과 오는 날이 정확히 일치 */
  dateMode: 'within' | 'exact';
  adult: number;
  child: number;
  infant: number;
  directOnly: boolean;
  /** 인원이 모여야 출발이 정해지는 표를 빼요. 판매처가 안 알려 준 표는 그대로 나와요. */
  sureOnly: boolean;
  /** 여행사 땡처리와 공동구매 표만 봐요. 일반 항공권은 빠져요. */
  bulkOnly: boolean;
  /** 같은 날짜의 일반 항공권 최저가보다 싼 땡처리 표만 봐요. 견줄 값이 없는 표는 빠져요. */
  cheaperOnly: boolean;
  /** 쓸 수 있는 연차 일수. 비우면 따지지 않고, 정하면 연차를 셀 수 없는 표(비행 시각을 모르는 표)는 빠져요. 왕복에서만 써요. */
  leave?: number;
  /** 돌아오는 날 이 시각(HH:mm)까지 도착하는 표만 봐요. 자정을 넘겨 도착하거나 시각을 모르는 표는 빠져요. 왕복에서만 써요. */
  by?: string;
}

export interface Hit extends Deal {
  /** 검색 조건에 맞는 가장 빠른 출발일과 그때의 귀국일 */
  depart: string;
  ret?: string;
  /** 검색 조건에 맞는 가장 늦은 출발일. 날짜가 고정된 표는 depart와 같아요. */
  last: string;
}

export interface RegularFare {
  from: string;
  to: string;
  seller: string;
  depart: string;
  ret: string;
  price: number;
  collectedAt: string;
}

export interface SearchResponse {
  hits: Hit[];
  /** 비행 시각을 몰라서 연차나 돌아오는 시각을 따지지 못하고 뺀 표 */
  untimed: Hit[];
  regular: RegularFare[];
  sources: SourceStatus[];
}

/** 도시 하나로 묶은 요약 */
export interface CityDeal {
  city: string;
  count: number;
  /** 대표로 보여 줄 표. 가격 낮은순으로 묶었으면 가장 싼 표예요. */
  low: Hit;
  /** 대표 표의 값과, 그 표가 출발 미확정인지 */
  price: number;
  unsure: boolean;
  /** 여행사 땡처리 표가 하나라도 있으면 true */
  bulk: boolean;
}

/** 첫 화면에 쓰는 요약. 도착지를 뺀 나머지 조건으로 계산해요. 예산에 맞춰 고르는 것은 화면에서 해요. */
export interface Overview {
  /** 조건에 맞는 표로 갈 수 있는 도시와 가장 싼 표 */
  cities: CityDeal[];
  /** 그 가운데 땡처리 표로 갈 수 있는 도시 */
  bulk: CityDeal[];
  /** 일반 항공권으로 갈 수 있는 도시. 땡처리만 보고 있을 때도 세어요. */
  normal: CityDeal[];
  /** 첫 화면 목록에 쓰는 표. 일반 항공권보다 싼 땡처리, 없으면 땡처리, 그것도 없으면 모두예요. 가격 낮은순 */
  hits: Hit[];
  /** 비행 시각을 몰라서 연차나 돌아오는 시각을 따지지 못하고 뺀 표의 가격, 낮은순 */
  untimed: number[];
  /** 바로 가기(shared/quick.ts)마다 갈 수 있는 도시 수 */
  quick: number[];
  /** 도시별 최저가만 넘겨 예산 막대를 움직여도 재검색 없이 같은 한도를 적용해요. */
  quickPrices?: number[][];
  regular: RegularFare[];
  collectedAt?: string;
}

export interface SourceStatus {
  id: SourceId;
  ok: boolean;
  count: number;
  collectedAt?: string;
  message?: string;
}
