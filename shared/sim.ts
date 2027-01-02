import { place } from './places.ts';
import type { Hit } from './types.ts';

export const markets = [
  ['일본','JPN',463], ['베트남','VNM',462], ['태국','THA',465], ['대만','TWN',464],
  ['중국','CHN',488], ['필리핀','PHL',497], ['미국','USA',475], ['홍콩','HKG',500],
  ['싱가포르','SGP',0], ['말레이시아','MYS',472], ['인도네시아','IDN',518], ['호주','AUS',520], ['마카오','MAC',0],
] as const;
export const vendors = { d:'도시락eSIM', r:'로밍도깨비', p:'해외이심 핀다' };
export type Vendor = keyof typeof vendors;
export type Plan = {
  seller: Vendor; country: string; days: number; mb: number; price: number; url: string; at: number;
  unlimited?: boolean; hotspot?: boolean; speed?: number; network?: string; carrier?: string;
  refund?: string; support?: string; reviews?: number; reviewed?: boolean;
};
export const day = 86400000;
export const valid = (x: Plan, now = Date.now()) => {
  const host = {d:'www.dosirakesim.com',r:'www.rokebi.com',p:'esim-pinda.com'}[x.seller];
  return !!host && typeof x.url==='string' && x.url.startsWith('https://'+host+'/') &&
    Number.isSafeInteger(x.price) && x.price>0 && x.price<=1000000 && Number.isInteger(x.days) && x.days>=1 && x.days<=90 &&
    Number.isInteger(x.mb) && (x.unlimited ? x.mb===0 : x.mb>=500 && x.mb<=51200) &&
    markets.some(m=>m[0]===x.country) && x.at<=now+300000 && now-x.at<2*day;
};
export const patterns = [['가볍게','지도·메신저',500],['보통','SNS·사진',1024],['많이','영상·핫스팟',2048]] as const;
export const volume = (mb: number) => mb%1024 ? mb+'MB' : mb/1024+'GB';
export const allowance = (x:Plan) => x.unlimited ? '고속 데이터 완전무제한' : '매일 '+volume(x.mb);
export const warning = (x:Plan) => x.hotspot===false ? '핫스팟을 쓸 수 없어요.' :
  !x.unlimited && !x.speed ? '하루 제공량을 다 쓴 뒤의 속도가 공개되지 않았어요.' :
  !x.unlimited && x.speed!<=128 ? '하루 제공량을 다 쓰면 '+x.speed+'kbps로 느려져요.' : '';
export const tripOf = (h:Hit) => {
  if (!h.ret || h.departFrom!==h.departTo || h.trip!=='round') return;
  const country = h.to==='HKG'?'홍콩':h.to==='MFM'?'마카오':place(h.to)?.also?.split(' ')[0];
  const days = (Date.parse(h.ret)-Date.parse(h.depart))/day+1-(h.out?.arrDayOffset??0);
  if(country && days>0 && days<=90 && markets.some(m=>m[0]===country)) return {country,days};
};
export const simKey = (x:{country:string;days:number}) => x.country+'-'+x.days;
export function lowest(plans:Plan[]) {
  const map = new Map<string,Plan>();
  for(const p of plans) if(p.mb===1024 && p.price<(map.get(simKey(p))?.price??Infinity)) map.set(simKey(p),p);
  return map;
}
export const choices = ['핫스팟 필수','완전무제한만','로컬망만','발급 전 환불만'];
export function selectPlans(plans:Plan[],country:string,days:number,level:number,filters:number[]) {
  const min=patterns[level][2];
  return plans.filter(x=>x.country===country && x.days===days && (x.mb>=min || x.unlimited) &&
    filters.every(i=>[x.hotspot,x.unlimited,x.network==='로컬망',x.refund?.startsWith('발급 전 환불 가능')][i]))
    .sort((a,b)=>a.price-b.price || a.seller.localeCompare(b.seller));
}
export function recommendations(list: Plan[]) {
  const eligible=list.filter(x=>x.reviewed);
  if(!eligible.length)return [];
  const quality=(x:Plan)=>(x.hotspot?10:0)+(x.unlimited||Number(x.speed)>=256?10:0)+(x.network==='로컬망'?10:0);
  const trust=(x:Plan)=>(x.refund?.startsWith('발급 전 환불 가능')?10:0)+(x.support?.includes('24시간 상담원')?10:0);
  const score=(x:Plan)=>50*list[0].price/x.price+quality(x)+trust(x);
  const picks:{x:Plan;label:string;reason:string}[]=[];
  function add(x:Plan|undefined,label:string,reason:string){
    if(x && !picks.some(p=>p.x.seller===x.seller))picks.push({x,label,reason});
  }
  if(eligible[0].price===list[0].price)add(eligible[0],'최저가','같은 조건에서 총액이 가장 낮아요.');
  const best=[...eligible].sort((a,b)=>score(b)-score(a))[0];
  add(best,'균형','가격·조건·지원 합산 '+Math.round(score(best))+'점으로 가장 높아요.');
  add(eligible.find(x=>trust(x)===20),'안심','발급 전 환불과 24시간 상담원 연결이 가능해요.');
  return picks;
}
