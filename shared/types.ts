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
  regular: RegularFare[];
  sources: SourceStatus[];
}

/** 도시 하나로 묶은 요약 */
export interface CityDeal {
  city: string;
  /** 이 도시 표 중 가장 싼 값 */
  price: number;
  count: number;
  /** 이 도시로 떠날 수 있는 가장 빠른 날. 가장 싼 표의 날짜와 다를 수 있어요. */
  soonest: string;
  /** 최저가로 파는 표가 모두 출발 미확정이면 true */
  unsure: boolean;
  /** 여행사 땡처리 표가 하나라도 있으면 true */
  bulk: boolean;
  /** 같은 날짜의 일반 항공권보다 가장 많이 싼 표의 비율. 0.25면 25% 싸고, 더 싼 표가 없으면 0이에요. */
  save: number;
}

/** 첫 화면에 쓰는 요약. 도착지를 뺀 나머지 조건으로 계산해요. */
export interface Overview {
  /** total, wall, soon이 땡처리 표만 센 값이면 true. 땡처리 표가 없는 조건에서는 일반 항공권을 세요. */
  bulk: boolean;
  /** 같은 날짜의 일반 항공권 최저가보다 싼 땡처리 표만 센 값이면 true. 그런 표가 하나도 없으면 땡처리 표를 모두 세요. */
  cheaper: boolean;
  total: number;
  /** 첫 화면에 보여 줄 도시, 가격 낮은순 */
  wall: CityDeal[];
  /** 일반 항공권까지 모두 센 도시. 도착지를 고를 때 가격을 보여 줘요. */
  cities: CityDeal[];
  /** 2주 안에만 떠날 수 있는 표. 도시마다 가장 싼 것 하나씩, 출발 빠른순 */
  soon: Hit[];
  /** 일반 항공권보다 많이 싼 표. 도시마다 하나씩, 많이 싼순 */
  best: Hit[];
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
