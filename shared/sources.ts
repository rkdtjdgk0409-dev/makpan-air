import type { SourceId } from './types.ts';

/** bulk는 여행사가 미리 잡아 둔 좌석을 땡처리나 공동구매로 파는 곳이에요. 나머지는 누구나 사는 일반 항공권의 최저가예요. */
export const SOURCES: Record<SourceId, { name: string; home: string; bulk?: boolean }> = {
  modetour: { name: '모두투어', home: 'https://www.modetour.com/flights/discount-flight', bulk: true },
  hanatour: { name: '하나투어', home: 'https://www.hanatour.com/trp/air/CHPC0AIR0233M200', bulk: true },
  onlinetour: { name: '온라인투어', home: 'https://www.onlinetour.co.kr/flight/w/international/dcair/dcairList', bulk: true },
  ttang: { name: '땡처리닷컴', home: 'https://www.ttang.com/', bulk: true },
  ybtour: { name: '노랑풍선', home: 'https://fly.ybtour.co.kr/booking/findDiscountAir.lts?efcTpCode=INV&efcCode=INV', bulk: true },
  jejudotcom: { name: '제주닷컴', home: 'https://www.jeju.com/item/air_list.html' },
  myrealtrip: { name: '마이리얼트립', home: 'https://www.myrealtrip.com/' },
  kiwi: { name: 'Kiwi.com', home: 'https://www.kiwi.com/' },
  jejuair: { name: '제주항공', home: 'https://www.jejuair.net/ko/main/base/index.do' },
};
