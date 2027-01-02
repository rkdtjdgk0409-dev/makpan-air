import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { lowest, simKey, tripOf, valid, warning, type Plan } from '../shared/sim.ts';
import type { Hit } from '../shared/types.ts';
import { cityOf } from '../shared/places.ts';
import { won } from './format.ts';
import { track } from './toss.ts';

export type SimView = {
  name:'sim'; step:'pick'|'list'|'product'|'naver'|'roaming'; country:string; days:number; level:number;
  city?:string; item?:string; filters:number[]; order:string; steps:number;
};
export const startSim = ():SimView=>({name:'sim',step:'pick',country:'일본',days:4,level:1,filters:[],order:'price',steps:0});
export const SimContext=createContext<{map:Map<string,Plan>;go:(page:SimView)=>void}>({map:new Map(),go:()=>{}});
export function useSimFeed(enabled:boolean,full:boolean){
  const [data,set]=useState<Plan[]>(),[error,fail]=useState(false),[turn,retry]=useState(0);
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
        const res=await fetch(base+(full?'esim.json':'esim-index.json'),{signal:abort.signal});
        if(!res.ok)throw Error();
        const now=Date.now(), rows:Plan[]=(await res.json()).filter((x:Plan)=>valid(x,now));
        if(!rows.length)throw Error();
        if(!gone){set(rows);fail(false);last=now;}
      }catch{if(!gone){fail(true);set(undefined);}}
      finally{clearTimeout(timer);busy=false;}
    }
    let gone=false;
    const visible=()=>{if(!document.hidden)void load();};
    const delay=setTimeout(load,full?0:180), tick=setInterval(visible,300000);
    document.addEventListener('visibilitychange',visible);
    return ()=>{gone=true;abort.abort();clearTimeout(delay);clearInterval(tick);document.removeEventListener('visibilitychange',visible);};
  },[enabled,full,turn]);
  return {data,error,reload:()=>{fail(false);retry(v=>v+1);}};
}
export function useSimIndex(){
  const {data}=useSimFeed(true,false);
  return useMemo(()=>lowest(data??[]),[data]);
}
export function SimLine({h,budget,detail=false}:{h:Hit;budget?:number;detail?:boolean}){
  const {map,go}=useContext(SimContext), trip=tripOf(h);
  if(!trip || h.priceIsFrom)return null;
  const plan=map.get(simKey(trip));
  if(!plan || !valid(plan))return null;
  const price=Math.round(h.price+plan.price), gap=price-(budget??0)*10000;
  const open=()=>{
    track('sim_enter',{entry_point:detail?'detail':'city',country:trip.country,days:trip.days});
    go({...startSim(),...trip,city:cityOf(h.to),step:'list',steps:1});
  };
  return <div className={detail?'sim-bridge sim-foot':'sim-bridge'}>
    <button type="button" onClick={open}>
      <span>{detail?trip.country+' ':''}유심 최저가 +{won(plan.price)} ({trip.days}일 매일 1GB){warning(plan)&&<i aria-label="주의 사항 있음"/>}</span>
      <b>{detail?'비교 보기':'›'}</b>
    </button>
    {!detail && budget!==undefined && <p>1인 항공권+유심 <strong>{won(price)}</strong> · <span className={gap>0?'excess':''}>{gap>0?'예산 '+won(gap)+' 초과':'예산 안'}</span></p>}
  </div>;
}
