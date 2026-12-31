import type { SourceId } from './types.ts';

interface Source {
  name: string; home: string;
  /** 여행사가 미리 잡아 둔 좌석을 땡처리나 공동구매로 파는 곳. 나머지는 누구나 사는 일반 항공권의 최저가예요. */
  bulk?: boolean;
  /** 표 링크가 여는 화면. list 노선과 날짜가 맞는 목록, dates 여러 날짜가 섞인 목록, city 도착 도시만 맞는 목록, trip 가는 날과 오는 날이 맞는 목록, ticket 그 표 */
  opens: 'list' | 'dates' | 'city' | 'trip' | 'ticket';
  /** 환불과 변경 조건을 판매처가 목록에 밝힌 만큼만 짧게. 비우면 판매처에서 확인해야 해요. */
  refund?: string;
}
export const SOURCES: Record<SourceId, Source> = {
  modetour: { name: '모두투어', home: 'https://www.modetour.com/flights/discount-flight', bulk: true, opens: 'city' },
  hanatour: { name: '하나투어', home: 'https://www.hanatour.com/trp/air/CHPC0AIR0233M200', bulk: true, opens: 'list' },
  onlinetour: { name: '온라인투어', home: 'https://www.onlinetour.co.kr/flight/w/international/dcair/dcairList', bulk: true, opens: 'list' },
  ttang: { name: '땡처리닷컴', home: 'https://www.ttang.com/', bulk: true, opens: 'dates', refund: '안 되는 경우가 많아요' },
  ybtour: { name: '노랑풍선', home: 'https://fly.ybtour.co.kr/booking/findDiscountAir.lts?efcTpCode=INV&efcCode=INV', bulk: true, opens: 'city', refund: '안 돼요' },
  jejudotcom: { name: '제주닷컴', home: 'https://www.jeju.com/item/air_list.html', opens: 'list', refund: '날짜와 이름은 못 바꾸고, 취소하면 수수료가 나와요' },
  myrealtrip: { name: '마이리얼트립', home: 'https://www.myrealtrip.com/', opens: 'trip' },
  kiwi: { name: 'Kiwi.com', home: 'https://www.kiwi.com/', opens: 'ticket' },
  jejuair: { name: '제주항공', home: 'https://www.jejuair.net/ko/main/base/index.do', opens: 'list' },
};
