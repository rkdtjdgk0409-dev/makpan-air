import { markets, volume, type Need } from './sim.ts';

// 일반 요금 기준. 가입 조건이 있는 연령·멤버십·프로모션·별도 충전은 포함하지 않아요.
export const tariffDate='2027. 1. 2.';
export const operators = {
  'SKT':'https://m.tworld.co.kr/customer/faq/do-like-this?id=B00090',
  'KT':'https://globalroaming.kt.com/product/data/gasam',
  'LG U+':'https://www.lguplus.com/plan/roaming/all-plans',
};
export type Operator = keyof typeof operators;
export const networks=Object.keys(operators) as Operator[];
export type RoamChoice = { carrier:Operator|'전체'|'직접 입력'; people:number; share:boolean; custom:string };
type Rate = {
  carrier:Operator; name:string; url:string; mb:number; price:number;
  daily?:boolean; sharedFee?:number; countries?:string[];
};
const packs = (carrier:Operator,name:string,sharedFee:number,prices:[number,number][]):Rate[] =>
  prices.map(([gb,price])=>({carrier,name,sharedFee,url:operators[carrier],mb:gb*1024,price}));
const dayPass=(carrier:Operator,name:string,mb:number,price:number,url:string):Rate=>({carrier,name,mb,price,url,daily:true});
const skDay='https://m.tworld.co.kr/product/roaming/fee-info';
const ktBase='https://globalroaming.kt.com/product/data/';
const uBase='https://www.lguplus.com/plan/roaming/gnr/';
const rates:Rate[]=[
  ...packs('SKT','baro',3000,[[3,29000],[8,39000],[16,59000],[32,79000],[64,99000]]),
  ...packs('KT','함께 쓰는 로밍',0,[[5,33000],[10,44000],[20,66000],[40,77000]]),
  // https://www.lguplus.com/support/service/notice/2000052421 (온라인 신청 기준)
  ...packs('LG U+','로밍패스',3000,[[4,29000],[13,44000],[25,59000],[49,79000]]),
  {carrier:'LG U+',name:'아시아로밍패스',url:uBase+'LRZ1007732',mb:7*1024,price:39000,
    countries:['일본','중국','베트남','대만','홍콩','마카오']},
  dayPass('SKT','OnePass 500',500,9900,skDay),
  dayPass('SKT','OnePass Data VIP',5120,17600,skDay),
  dayPass('KT','하루종일 베이직',1024,11000,ktBase+'dru_period'),
  dayPass('KT','하루종일 플러스',2048,13000,ktBase+'dru_lte'),
  dayPass('KT','하루종일 프리미엄',5120,15000,ktBase+'dru_unlimit'),
  dayPass('LG U+','제로 프리미엄',4096,13200,uBase+'LRZ0003094'),
];
export type Quote = { carrier:Operator; name:string; url:string; quota:string; price:number; fee?:number };
export const requiredMB=(v:Pick<Need,'mb'|'total'|'days'>)=>v.mb*(v.total?1:v.days);
export function roamingPrices(v:Need & RoamChoice):Quote[] {
  const {days,people,country,carrier,mb,total}=v;
  if(!markets.some(m=>m[0]===country)||!Number.isInteger(days)||days<1||days>90||
    !Number.isInteger(people)||people<1||people>5||!mb||v.filters.includes(1))return [];
  const quotes:Quote[]=[];
  const shared=v.share && people>1;
  const need=requiredMB(v);
  for(const r of rates){
    if(carrier!=='전체' && carrier!==r.carrier)continue;
    if(r.countries && !r.countries.includes(country))continue;
    // 하루마다 리셋되는 요금제는 일시 사용이 가능한 총량을 보장하지 않아요.
    if(r.daily ? (total || r.mb<mb || shared) : (days>30 || r.mb<need*(shared?people:1)))continue;
    if(shared && r.sharedFee===undefined)continue;
    const fee=shared?r.sharedFee:undefined;
    const price=r.price*(r.daily?days:1)*(shared?1:people)+(fee??0);
    const quota=(r.daily?'매일 ':shared?'공유 ':people>1?'각 ':'총 ')+volume(r.mb);
    quotes.push({carrier:r.carrier,name:r.name,url:r.url,quota,price,fee});
  }
  const seen=new Set<string>();
  return quotes.sort((a,b)=>a.price-b.price).filter(q=>!seen.has(q.carrier)&&seen.add(q.carrier));
}

// 고속 무제한을 선택한 경우에만 참고용으로 노출. 동등한 용량의 최저가 판정에는 넣지 않아요.
export function cappedPasses({carrier,country,days,people}: Need & RoamChoice):Quote[]{
  if(!markets.some(m=>m[0]===country)||!Number.isInteger(days)||days<1||days>90||
     !Number.isInteger(people)||people<1||people>5)return [];
  return rates.filter(r=>r.daily && r.mb>=4096 && (carrier==='전체'||carrier===r.carrier))
    .map(r=>({carrier:r.carrier,name:r.name,url:r.url,price:r.price*days*people,quota:'매일 '+volume(r.mb)}))
    .sort((a,b)=>a.price-b.price);
}
