import { type Plan, type Vendor, valid, markets } from '../shared/sim.ts';
export type Market = typeof markets[number];
export function source(s:Vendor,[country,code,r]:Market) {
  if(s==='d')return 'https://www.dosirakesim.com/Product/List?cId='+code;
  if(s==='p')return 'https://esim-pinda.com/'+encodeURIComponent(country+'-이심');
  return r?'https://www.rokebi.com/esim/'+r:'';
}
export function parsePlans(seller:Vendor,market:Market,html:string,at:number) {
  const [country]=market, url=source(seller,market), out:Plan[]=[];
  if(!url || !html.includes(country))return out;
  const text=html.replaceAll('\\"','"');
  const add=(v:Omit<Plan,'seller'|'country'|'at'>)=>{
    const p={seller,country,at,...v};
    if(valid(p,at))out.push(p);
  };
  if(seller==='d'){
    for(const m of text.matchAll(/\{"seq":"[^"]*","code":"\d+","name":"[^"]{1,160}","basePrice":.{1,600}?"agencyInfo":\[[^\]]*\]\}/g)){
      try {
        const v=JSON.parse(m[0]);
        if(v.isSingleCountry!=='Y'||!v.name.includes(country)||!['4301001','4301002','4301003'].includes(v.dataType))continue;
        const unlimited=v.dataType==='4301003', total=v.dataType==='4301002';
        if(total && (!v.name.includes((v.dataProvideRealValue/1024)+'GB')||v.name.includes('/일')))continue;
        if(!total && !unlimited && !v.name.includes('/일'))continue;
        add({url:'https://www.dosirakesim.com/Product/Detail/1/'+v.code,days:v.useDay,price:v.price,total:total||undefined,
          mb:unlimited?0:v.dataProvideRealValue,unlimited,hotspot:v.hotSpotTethering==='Y'?true:v.hotSpotTethering==='N'?false:undefined,
          network:v.networkType==='4601002'?'로컬망':v.networkType==='4601001'?'로밍망':undefined,
          carrier:v.agencyInfo.map((a:{name:string})=>a.name).join(' · '),reviewed:!unlimited && ['Y','N'].includes(v.hotSpotTethering) && v.price<=v.basePrice,support:'상담원 07:00~21:00'});
      } catch { continue; }
    }
  }
  if(seller==='r'){
    const offers = new Map<string,number>();
    for(const m of text.replace(/,"priceSpecification":\{[^{}]*\}/g,'').matchAll(/\{"@type":"Offer",[^{}]{1,1200}\}/g)){
      try{
        const v=JSON.parse(m[0]);
        if(v.priceCurrency==='KRW' && v.availability==='https://schema.org/InStock' && v.url.startsWith(url+'?prodUuid='))offers.set(v.url,v.price);
      }catch{continue;}
    }
    for(const m of text.matchAll(/\{"key":"[\da-f-]{36}","uuid":"[\da-f-]{36}","name":"[^"]{1,130}","listPrice":.{1,780}?"type":"esim_product"\}/g)){
      try{
        const v=JSON.parse(m[0]), link=url+'?prodUuid='+v.key, price=offers.get(link);
        if(!price || v.price.value!==price || !['daily','total'].includes(v.field_daily) || /전용|묶음|더블|[Ii][Oo][Ss]/.test(v.field_description+v.name))continue;
        const total=v.field_daily==='total';
        if(total && (!v.name.includes(country)||!v.field_description.includes('총')))continue;
        const unlimited=/완전\s*무제한/.test(v.field_description)&&Number(v.fup)===0;
        add({url:link,price,total:total||undefined,days:v.days,mb:unlimited?0:Number(v.volume),unlimited,
          reviewed:typeof v.hotspot==='boolean' && (unlimited||Number(v.fup)>0),hotspot:typeof v.hotspot==='boolean'?v.hotspot:undefined,speed:Number(v.fup)>0?Number(v.fup):undefined,
          network:v.name.includes('로컬')?'로컬망':undefined});
      }catch{continue;}
    }
  }
  if(seller==='p'){
    const reviews = new Map<string,number>();
    for(const a of html.matchAll(/<a [^>]*href="(\/[^"]+)"[^>]*>(.{1,6000}?)<\/a>/g)){
      const stats=/★<\/span>\s*([\d.]+)<span [^>]+>후기\s*([\d,]+)/.exec(a[2].replaceAll('<!-- -->',''));
      if(stats)reviews.set(a[1],Number(stats[2].replaceAll(',','')));
    }
    for(const m of html.replaceAll('<!-- -->','').matchAll(/<a [^>]{0,200}?href="(\/[^"]{1,480})"[^>]*><span class="sr-only">(\d+)일\s+((?:매일|총)\s*([\d.]+)(GB|MB)|완전무제한)(?: · (로밍망|로컬망))?\s*<\/span>([\d,]+)원<\/a>/g)){
      if(!m[1].startsWith('/'+country+'-이심/')||/전용|묶음/.test(m[1]))continue;
      const unlimited=m[3]==='완전무제한';
      add({total:m[3].startsWith('총')||undefined,reviews:reviews.get(m[1].split('#')[0].split('/').slice(0,3).join('/')),url:'https://esim-pinda.com'+m[1],days:+m[2],network:m[6],price:Number(m[7].replaceAll(',','')),mb:unlimited?0:Number(m[4])*(m[5]==='GB'?1024:1),unlimited});
    }
  }
  const seen=new Set<string>();
  return out.filter(x=>!seen.has(x.url)&&seen.add(x.url));
}
