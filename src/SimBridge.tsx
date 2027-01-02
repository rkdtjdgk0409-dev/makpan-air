import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { cheapest, lowest, terms, tripOf, valid, warning, type Plan, type Need } from '../shared/sim.ts';
import type { Hit } from '../shared/types.ts';
import { cityOf } from '../shared/places.ts';
import { won } from './format.ts';
import { track } from './toss.ts';
import type { RoamChoice } from '../shared/roaming.ts';

export type SimView = Need & RoamChoice & {
  name:'sim'; step:'pick'|'list'|'product'|'naver';
  city?:string; item?:string; order:string; steps:number; pickedMB?:boolean; direct?:boolean; fromForm?:boolean;
};
export const startSim = ():SimView=>({name:'sim',step:'pick',country:'일본',days:4,mb:2048,total:false,exact:false,carrier:'전체',people:1,share:false,custom:'',filters:[],order:'price',steps:0});
export const SimContext=createContext<{map:Map<string,Plan>;go:(page:SimView)=>void}>({map:new Map(),go:()=>{}});
export function useSimFeed(enabled:boolean,full:boolean,total=false){
  const path=full?(total?'esim-total.json':'esim.json'):'esim-index.json';
  const [result,set]=useState<{path:string;rows:Plan[]}>(),[error,fail]=useState(false),[turn,retry]=useState(0);
  useEffect(()=>{
    if(!enabled)return;
    let abort=new AbortController();
    let busy=false, last=0;
    async function load(){
      if(busy||gone||Date.now()-last<300000)return;
      busy=true;abort=new AbortController();
      const timer=setTimeout(()=>abort.abort(),20000);
      try{
        const base=import.meta.env.MODE==='web'?'/':__SITE__;
        const res=await fetch(base+path,{signal:abort.signal});
        if(!res.ok)throw Error();
        const now=Date.now(), rows:Plan[]=(await res.json()).filter((x:Plan)=>valid(x,now)&&!!x.total===total).map((x:Plan)=>({...x,...terms[x.seller]}));
        if(!rows.length)throw Error();
        if(!gone){set({path,rows});fail(false);last=now;}
      }catch{if(!gone){fail(true);set(undefined);}}
      finally{clearTimeout(timer);busy=false;}
    }
    let gone=false;
    const visible=()=>{if(!document.hidden)void load();};
    const delay=setTimeout(load,full?0:180), tick=setInterval(visible,300000);
    document.addEventListener('visibilitychange',visible);
    return ()=>{gone=true;abort.abort();clearTimeout(delay);clearInterval(tick);document.removeEventListener('visibilitychange',visible);};
  },[enabled,full,turn,path,total]);
  return {data:result?.path===path?result.rows:undefined,error,reload:()=>{fail(false);retry(v=>v+1);}};
}
export function useSimIndex(enabled:boolean){
  const {data}=useSimFeed(enabled,false);
  return useMemo(()=>lowest(data??[]),[data]);
}
export function SimLine({h,budget,detail=false}:{h:Hit;budget?:number;detail?:boolean}){
  const {map,go}=useContext(SimContext), trip=tripOf(h);
  if(!trip || h.priceIsFrom)return null;
  const plan=cheapest(map,trip);
  if(!plan)return null;
  const price=Math.round(h.price+plan.price), gap=price-(budget??0)*10000;
  const open=()=>{
    track('sim_enter',{entry_point:detail?'detail':'city',country:trip.country,days:trip.days});
    go({...startSim(),...trip,mb:1024,exact:true,pickedMB:true,city:cityOf(h.to),step:'list',steps:1});
  };
  return <div className={detail?'sim-bridge sim-foot':'sim-bridge'}>
    <button type="button" onClick={open}>
      <span>{detail?trip.country+' ':''}유심 최저가 +{won(plan.price)} ({trip.days}일 매일 1GB){warning(plan)&&<i aria-label="주의 사항 있음"/>}</span>
      <b>{detail?'비교 보기':'›'}</b>
    </button>
    {!detail && budget!==undefined && <p>1인 항공권+유심 <strong>{won(price)}</strong> · <span className={gap>0?'excess':''}>{gap>0?'예산 '+won(gap)+' 초과':'예산 안'}</span></p>}
  </div>;
}
