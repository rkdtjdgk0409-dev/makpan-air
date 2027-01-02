import { place } from './places.ts';
import type { Hit } from './types.ts';

export const markets = [
  ['일본','JPN',463], ['베트남','VNM',462], ['태국','THA',465], ['대만','TWN',464],
  ['중국','CHN',488], ['필리핀','PHL',497], ['미국','USA',475], ['홍콩','HKG',500],
  ['싱가포르','SGP',0], ['말레이시아','MYS',472], ['인도네시아','IDN',518], ['호주','AUS',520], ['마카오','MAC',0],
] as const;
export const vendors = { d:'도시락eSIM', r:'로밍도깨비', p:'해외이심 핀다' };
export type Vendor = keyof typeof vendors;
// 2027. 1. 2. 판매처 공식 페이지에서 확인한 환불·상담 조건. 공식 페이지에 없는 것은 비워 둬요.
export const terms: Partial<Record<Vendor,Pick<Plan,'refund'|'support'|'start'>>> = {
  r:{refund:'발급 전 환불 가능 · 구매 후 7일 안',support:'연중무휴 24시간 고객센터'},
  p:{refund:'발급 전 환불 가능 · 결제 후 90일이 지나면 자동 발급',support:'상담원 09:00~19:00 · 주말은 장애 문의만',start:'발급 후 180일 안 (일부 90일)'},
};
export type Plan = {
  seller: Vendor; country: string; days: number; mb: number; price: number; url: string; at: number;
  total?: boolean; unlimited?: boolean; hotspot?: boolean; speed?: number; network?: string; carrier?: string;
  refund?: string; support?: string; start?: string; reviews?: number; reviewed?: boolean;
};
export const day = 86400000;
export const valid = (x: Plan, now = Date.now()) => {
  if(!x || (x.total && x.unlimited) || !Number.isFinite(x.at))return false;
  const host = {d:'www.dosirakesim.com',r:'www.rokebi.com',p:'esim-pinda.com'}[x.seller];
  return !!host && typeof x.url==='string' && x.url.startsWith('https://'+host+'/') &&
    Number.isSafeInteger(x.price) && x.price>0 && x.price<=1000000 && Number.isInteger(x.days) && x.days>=1 && x.days<=90 &&
    Number.isInteger(x.mb) && (x.unlimited ? x.mb===0 : x.mb>=500 && x.mb<=51200) &&
    markets.some(m=>m[0]===x.country) && x.at<=now+300000 && now-x.at<2*day;
};
// 0은 제한 없는 일일 상품만 뜻해요. 총량형은 전체 유효기간 동안 쓰는 데이터예요.
export const dailyMB = [500,1024,2048,3072,4096,5120,6144,0];
export const packMB = [1,2,3,4,5,7,10,15,20,30,40,50].map(gb=>gb*1024);
export const volume = (mb: number) => !mb ? '무제한' : mb%1024 ? mb+'MB' : mb/1024+'GB';
export const allowance = (x:Plan) => x.unlimited ? '완전무제한' : (x.total?'총 ':'매일 ')+volume(x.mb);
export const warning = (x:Plan) => x.hotspot===false ? '핫스팟을 쓸 수 없어요.' :
  x.total && !x.speed ? '총량 소진 후 차단·추가 요금 여부를 확인하세요.' :
  !x.unlimited && !x.speed ? '하루 제공량을 다 쓴 뒤의 속도가 공개되지 않았어요.' :
  !x.unlimited && x.speed!<=128 ? '제공량을 다 쓰면 '+x.speed+'kbps로 느려져요.' : '';
/** 좁은 줄에 붙이는 짧은 이유. warning이 있을 때는 이것도 늘 있어요. */
export const caveat = (x:Plan) => x.hotspot===false ? '핫스팟 불가' : x.unlimited || x.speed && x.speed>128 ? '' :
  x.speed ? '소진 후 '+x.speed+'kbps' : '소진 후 속도 미공개';
export const tripOf = (h:Hit) => {
  if (!h.ret || h.departFrom!==h.departTo || h.trip!=='round') return;
  const country = h.to==='HKG'?'홍콩':h.to==='MFM'?'마카오':place(h.to)?.also?.split(' ')[0];
  const days = (Date.parse(h.ret)-Date.parse(h.depart))/day+1-(h.out?.arrDayOffset??0);
  if(country && days>0 && days<=90 && markets.some(m=>m[0]===country)) return {country,days};
};
export const simKey = (x:{country:string;days:number}) => x.country+'-'+x.days;
export function lowest(plans:Plan[]) {
  const map = new Map<string,Plan>();
  for(const p of plans) if(!p.total && p.mb===1024 && p.price<(map.get(simKey(p))?.price??Infinity)) map.set(simKey(p),p);
  return map;
}
/** 여행 일수를 덮는 1GB 상품 중 가장 싼 것. 더 긴 상품이 더 쌀 때도 있어서 비교 목록과 같은 규칙으로 골라요. */
export function cheapest(map:Map<string,Plan>,{country,days}:{country:string;days:number}) {
  let best:Plan|undefined;
  for(const p of map.values())if(p.country===country && p.days>=days && valid(p) &&
    (!best || p.price<best.price || p.price===best.price && p.days<best.days))best=p;
  return best;
}
export const choices = ['핫스팟','완전무제한만','로컬망','발급 전 환불','24시간 상담'];
export type Need = {country:string; days:number; mb:number; total:boolean; exact:boolean; filters:number[]};
export function selectPlans(plans:Plan[],{country,days,mb,total,exact,filters}:Need) {
  return plans.filter(x=>x.country===country && !!x.total===total &&
    x.days>=days &&
    (!mb ? x.unlimited : exact ? x.mb===mb : x.mb>=mb || x.unlimited) &&
    filters.every(i=>[x.hotspot,x.unlimited,x.network==='로컬망',x.refund?.startsWith('발급 전 환불 가능'),x.support?.includes('24시간 고객센터')][i]))
    .sort((a,b)=>a.price-b.price || (total ? b.days-a.days : a.days-b.days) || a.seller.localeCompare(b.seller));
}
export function recommendations(list: Plan[]) {
  const eligible=list.filter(x=>x.reviewed);
  const quality=(x:Plan)=>(x.hotspot?10:0)+(x.unlimited||Number(x.speed)>=256?10:0)+(x.network==='로컬망'?10:0);
  const trust=(x:Plan)=>(x.refund?.startsWith('발급 전 환불 가능')?10:0)+(x.support?.includes('24시간 고객센터')?10:0);
  const score=(x:Plan)=>50*list[0].price/x.price+quality(x)+trust(x);
  const picks:{x:Plan;label:string;reason:string}[]=[];
  function add(x:Plan|undefined,label:string,reason:string){
    // 한 상품이 여러 추천에 들면 카드 한 장에 합쳐요.
    const same=picks.find(p=>p.x.url===x?.url);
    if(same){same.label+='·'+label;if(label==='안심')same.reason+=' '+reason;}
    else if(x && !picks.some(p=>p.x.seller===x.seller))picks.push({x,label,reason});
  }
  // 가장 싼 상품은 조건을 다 확인하지 못했어도 늘 첫 카드로 보여 주고, 확인하지 못했다고 적어요.
  const low=eligible[0]?.price===list[0]?.price?eligible[0]:list[0];
  add(low,'최저가','같은 조건에서 총액이 가장 낮아요.'+(low&&!low.reviewed?' 핫스팟 등 공개되지 않은 조건이 있어요.':''));
  if(!eligible.length)return picks;
  const best=[...eligible].sort((a,b)=>score(b)-score(a))[0];
  add(best,'균형','가격·조건·지원 합산 '+Math.round(score(best))+'점으로 가장 높아요.');
  add(eligible.find(x=>trust(x)===20),'안심','발급 전 환불이 되고 고객센터를 24시간 열어요.');
  return picks;
}
