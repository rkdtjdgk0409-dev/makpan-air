import { useMemo } from 'react';
import { dailyMB, packMB, selectPlans, volume, type Plan } from '../shared/sim.ts';
import { won } from './format.ts';
import { openOutside } from './toss.ts';
import type { SimView } from './SimBridge.tsx';
import { reviewSample } from './simReviews.ts';

// 사용량은 Lumoo 2026 여행 표본, 주문은 eSIM SOS 2026.8.31~12.30 유료 주문 표본.
// 표본과 단위를 섞지 않고 나라별 하루 사용량과 기간형 주문을 따로 보여줘요.
const dailyUsage:Record<string,number>={
  일본:1.3, 태국:1.5, 중국:1.8, 대만:1.4, 말레이시아:1.6, 인도네시아:1,
  미국:0.6, 싱가포르:0.8, 호주:1.2, 필리핀:0.8, 홍콩:1.4, 마카오:1.4,
};
const packs:Record<string,[gb:number,orders:number,percent:number]>={
  일본:[10,32,48], 베트남:[10,55,31], 태국:[20,148,39], 중국:[10,177,31], 인도네시아:[10,57,34],
};
export function suggest(country:string,days:number,total:boolean){
  // 베트남은 별도 사용량 표본이 없어 정량형 후기에서 가장 잦았던 매일 2GB 기준.
  const use=dailyUsage[country]??(country==='베트남'?2:1);
  return total ? packMB.find(n=>n>=use*1024*days)??packMB.at(-1)! : Math.ceil(use)*1024;
}
// 컨슈머인사이트 2026년 하반기 조사(해외여행객 1,455명): 여행지별 [eSIM, 통신사 로밍] 이용률(%)
const used=(country:string):[string,number,number]=>['일본','중국','대만','홍콩','마카오'].includes(country)?['일본·중국 등 동아시아',43,31]:
  ['미국','호주'].includes(country)?['미주·유럽·대양주',31,38]:['동남아',39,31];
export function SimData({v,patch,plans}:{v:SimView;patch:(change:Partial<SimView>)=>void;plans?:Plan[]}){
  const {country,days,mb,total,exact}=v;
  const usage=dailyUsage[country], joint=country==='마카오'||country==='홍콩';
  const popular=packs[country];
  const counts=Object.entries(reviewSample[country]??{}).sort((a,b)=>b[1]-a[1]);
  const n=counts.reduce((sum,x)=>sum+x[1],0);
  const top=counts.filter(x=>x[1]===counts[0][1]).map(x=>x[0]);
  const safeDays=Number.isInteger(days)&&days>=1&&days<=90?days:1;
  const choices=total?packMB:dailyMB;
  const fit=suggest(country,safeDays,total);
  const most=total?(popular?popular[0]*1024:undefined):dailyMB.find(b=>top.includes(volume(b)));
  // 용량마다 지금 조건의 eSIM 최저가를 함께 보여 줘서, 결과를 열기 전에 비교할 수 있어요.
  const prices=useMemo(()=>plans&&new Map(choices.map(b=>[b,selectPlans(plans,{...v,days:safeDays,mb:b,exact:exact&&b>0})[0]?.price])),[plans,v,choices,safeDays,exact]);
  const select=(next:number)=>patch({mb:next,pickedMB:true,exact:next===0?false:exact,custom:''});
  const mode=(next:boolean)=>{
    if(next!==total) patch({total:next,mb:suggest(country,safeDays,next),pickedMB:false,exact:false,custom:''});
  };
  return <section className="data-choice">
    <h2>1인당 필요한 데이터</h2>
    <div className="sim-switch" role="group" aria-label="데이터 제공 방식">
      <button aria-pressed={!total} onClick={()=>mode(false)}>하루마다</button>
      <button aria-pressed={total} onClick={()=>mode(true)}>여행 전체</button>
    </div>
    <div className="sim-level" role="group" aria-label="데이터 용량">
      {choices.map(b=>{
        const price=prices?.get(b), tag=b===fit?'추천':b===most?(total?'주문 최다':'후기 최다'):'';
        return <button key={b} aria-pressed={b===mb} onClick={()=>select(b)}>
          {tag&&<em className={b===fit?'':'pop'}>{tag}</em>}<b>{volume(b)}</b><small>{!prices?' ':price?won(price):'없음'}</small>
        </button>;
      })}
    </div>
    <div className="sim-limit">
      <span>{!mb?'고속 데이터 완전무제한':(total?'총 ':'매일 ')+volume(mb)+(exact?'만':' 이상')}</span>
      {!!mb&&<label><input type="checkbox" checked={exact} onChange={e=>patch({exact:e.target.checked,pickedMB:true})}/>eSIM은 이 용량만</label>}
    </div>
    <details className="sim-insight" key={country+total}>
      <summary>
        {!total&&n>0?country+(usage&&!joint?' 하루 평균 '+usage+'GB':'')+' · 후기 최다 '+top.join(' / '):
          total&&popular?country+' 주문 표본 최다 · 30일 '+popular[0]+'GB':
          usage?(joint?'홍콩·마카오':country)+' 하루 평균 '+usage+'GB':'여행 데이터 선택 가이드'}
      </summary>
      {usage&&<p>{joint?'홍콩·마카오 합산':country} 여행자의 하루 평균은 <b>{usage}GB</b>예요.
        {days===safeDays&&' '+days+'일이면 약 '+Number((days*usage).toFixed(1))+'GB예요.'} <a href="https://www.thelumoo.com/esim/travel-data-report" target="_blank" rel="noreferrer" onClick={openOutside}>Lumoo 2026 ↗</a></p>}
      {!usage&&<p>하루 사용량 자료가 부족해 무제한을 뺀 일일형 후기에서 가장 많이 보인 하루 2GB를 기준으로 잡았어요.</p>}
      <p>{total?'하루 기준량에 체류일을 곱해 가까운 상위 용량을 골라요. 총량은 50GB까지 선택할 수 있어요.':usage?'하루 평균을 올림해 기본 용량을 골라요. 항공권에서 들어오면 카드와 같은 1GB로 시작해요.':'영상과 핫스팟을 자주 쓴다면 더 큰 용량도 살펴보세요.'}</p>
      {total&&popular&&<p>eSIM SOS의 {country} 유료 주문 {popular[1]}건에서 가장 많은 상품은 30일 총 {popular[0]}GB({popular[2]}%)였어요. 유효기간과 체류일은 달라요. <a href="https://esimsos.net/en/how-much-data-do-travelers-use" target="_blank" rel="noreferrer" onClick={openOutside}>주문 통계 ↗</a></p>}
      {!total&&n>0&&<>
        {counts.map(([label,num])=>{
          const size=dailyMB.find(b=>volume(b)===label);
          return <button key={label} disabled={size===undefined} onClick={e=>{
            if(size!==undefined)select(size);
            e.currentTarget.closest('details')?.removeAttribute('open');
          }}><span>{label}</span><span className="sim-bar"><i style={{width:100*num/n+'%'}}/></span><span>{num}건</span></button>;
        })}
        <p><a href={'https://esim-pinda.com/'+encodeURIComponent(country+'-이심')+'/후기'} target="_blank" rel="noreferrer" onClick={openOutside}>해외이심 핀다 ↗</a> 후기 중 일일 용량·무제한을 확인한 {n}건이에요. 막대를 누르면 용량을 바꿀 수 있어요.</p>
      </>}
      <p>{used(country)[0]} 여행객은 eSIM {used(country)[1]}%, 통신사 로밍 {used(country)[2]}%를 썼어요. <a href="https://zdnet.co.kr/view/?no=20261224111408" target="_blank" rel="noreferrer" onClick={openOutside}>컨슈머인사이트 2026 ↗</a></p>
      <p>2027년 1월 2일 확인한 자료예요. 용량별 국내 판매량은 공개된 곳이 없어 사용량·후기·해외 주문 표본으로 대신했어요.</p>
    </details>
  </section>;
}
