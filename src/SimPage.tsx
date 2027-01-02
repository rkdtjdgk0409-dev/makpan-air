import { useState, type ReactNode } from 'react';
import { allowance, choices, dailyMB, markets, recommendations, selectPlans, vendors, volume, warning, type Plan } from '../shared/sim.ts';
import { useSimFeed, type SimView } from './SimBridge.tsx';
import { openOutside, track } from './toss.ts';
import { won } from './format.ts';
import { RoamCompare } from './RoamCompare.tsx';
import { SimData, suggest } from './SimData.tsx';
import { Flag } from './Flag.tsx';
import { popularDays } from './simDays.ts';
import './sim.css';

type Props = { v:SimView; push:(next:SimView)=>void; patch:(change:Partial<SimView>,top?:boolean)=>void; back:(then?:()=>void)=>void };
const stamp = (n:number)=>new Date(n).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
const tether=(x:Plan)=>x.hotspot===undefined?'미공개':x.hotspot?'가능':'불가';
const speed=(x:Plan)=>x.unlimited?'완전무제한':x.speed?x.speed+'kbps':x.total?'이용 조건 확인':'속도 미공개';
const lengths=[2,3,4,5,6,7,10,15,30];
const cost=(x:Plan,days:number)=><span className="sim-price"><strong>{won(x.price)}</strong><small>하루 약 {won(x.price/days)}</small></span>;
function Tags({x,safe}:{x:Plan;safe?:boolean}){
  return <span className="sim-tags">
    <span className={x.hotspot===false?'risk':''}>핫스팟 {tether(x)}</span>
    <span className={!x.unlimited && (!x.speed||x.speed<=128)?'risk':''}>{!x.unlimited && '소진 후 '}{speed(x)}</span>
    <span>{safe?'발급 전 환불':x.network??'망 미공개'}</span>
  </span>;
}
function Out({href,children}:{href:string;children:ReactNode}){
  return <a href={href} target="_blank" rel="noreferrer" onClick={openOutside}>{children} ↗</a>;
}

export default function SimPage({v,push,patch,back}:Props){
  const {country,days,mb,total,exact,step,filters,order}=v;
  const {data,error,reload}=useSimFeed(step!=='naver',true,total);
  const [query,search]=useState(''), [manual,custom]=useState(false), [more,expand]=useState(false);
  const names=markets.map(m=>m[0]);
  const countries=more?names.filter(name=>name.includes(query.trim())):
    [...names.slice(0,5),names.slice(0,5).some(a=>a===country)?names[5]:country];
  const choose=(name:string,n:number)=>patch({country:name,days:n,city:undefined,custom:'',
    ...(!v.pickedMB && n>0 && n<=90?{mb:suggest(name,n,total)}:{})});
  const list=selectPlans(data??[],v);
  const picks=recommendations(list);
  const rows=[...new Map([...list].reverse().map(x=>[x.seller,x])).values()].sort((a,b)=>
    (order==='reviews'?(b.reviews??-1)-(a.reviews??-1):0)||a.price-b.price);
  const go=(s:SimView['step'],item?:string)=>push({...v,step:s,item,steps:v.steps+1,fromForm:step==='pick'||v.fromForm});
  const edit=()=>{
    custom(false);
    const form:SimView={...v,step:'pick',city:undefined,fromForm:false};
    if(v.fromForm)back(()=>patch({...form,steps:v.steps-1},true));
    else patch(form,true);
  };
  const capacity=(!mb||filters.includes(1))?'완전무제한':(total?'총 ':'매일 ')+volume(mb)+(exact?'':' 이상');
  const condition=country+' '+days+'일 · '+capacity;
  const product=data?.find(x=>x.url===v.item);
  const caution=list[0] && warning(list[0]);
  const card=(x:Plan,label?:string,reason?:string)=><button className={'sim-card'+(label?' featured':'')} key={x.url} onClick={()=>go('product',x.url)}>
    <span className="sim-pair"><span>{label&&<em>{label}</em>}<b>{vendors[x.seller]}</b></span>{cost(x,days)}</span>
    <span>{allowance(x)} · {x.days}일권{!total&&x.days>days&&<i className="longer">{days}일 여행에 더 긴 상품</i>}</span>
    <Tags x={x} safe={!!label?.includes('안심')}/>
    {reason && <small>{reason}</small>}
    {!label && x.reviews!==undefined && <small>공식몰 상품 후기 {x.reviews.toLocaleString()}개</small>}
  </button>;
  function detail(x:Plan){
    const facts=[
      ['핫스팟',tether(x)],['소진 후',x.unlimited?'해당 없음':speed(x)],['통신망',[x.network,x.carrier].filter(Boolean).join(' · ')],
      ['개통 기준',undefined],['사용 시작 기한',x.start],['통화·문자',undefined],['사용량 조회',undefined],
      ['발급 전·후 환불',x.refund],['고객센터',x.support],
    ];
    const other=list.filter(a=>a.seller===x.seller && a.url!==x.url).slice(0,8);
    const report=new URLSearchParams({title:'유심 가격 확인 요청 · '+country+' '+days+'일 '+vendors[x.seller],body:allowance(x)+' · '+x.days+'일권 · '+won(x.price)+' · '+stamp(x.at)+'\n'+x.url+'\n실제 표시된 가격 (개인정보 제외): '});
    return <section className="sim-box">
      <button className="sim-link" onClick={()=>back()}>‹ 비교 목록</button>
      <h1>{vendors[x.seller]}</h1><p>{country} {days}일 여행 · {allowance(x)} · {x.days}일권 (1인)</p>
      <div className="sim-pair bill">{cost(x,days)}<small>공식몰 기준<br/>{stamp(x.at)} 수집</small></div>
      <dl>{facts.map(([k,t])=><div key={k}><dt>{k}</dt><dd>{t||'판매처에서 확인'}</dd></div>)}</dl>
      <div className="sim-note">{warning(x) && <p>{warning(x)}</p>}결제 전에 {x.days}일 옵션과 QR 발급 후 환불 가능 여부를 확인하세요.{x.seller==='p'&&' 토스 앱 결제가 필요한 상품이 있어요.'}</div>
      <a className="btn wide" href={x.url} target="_blank" rel="noreferrer" onClick={e=>{track('sim_seller',{seller:x.seller,country,days,price:x.price,mb:x.mb,total:!!x.total,valid_days:x.days});openOutside(e);}}>판매처에서 구매하기 ↗</a>
      <p className="sim-caption">외부 사이트로 이동해요. 결제·설치 지원·환불은 판매처에서 해요.</p>
      {other.length>0 && <details><summary>이 판매처의 다른 상품 {other.length}개</summary>{other.map(a=>card(a))}</details>}
      <Out href={'https://github.com/rkdtjdgk0409-dev/makpan-air/issues/new?'+report}>가격 오류 신고 · GitHub 공개 작성</Out>
    </section>;
  }
  const needs=<div className="sim-needs" role="group" aria-label="eSIM 조건">
    {choices.map((title,i)=>i===1?null:<button key={title} aria-pressed={filters.includes(i)} onClick={()=>patch({filters:filters.includes(i)?filters.filter(f=>f!==i):[...filters,i]})}>{title}</button>)}
  </div>;
  const dailyAlternative=total?dailyMB.find(n=>n*days>=mb):undefined;
  const invalid=!Number.isInteger(days)||days<1||days>90;
  return <main className="sim" tabIndex={-1}>
    <p className="sim-trust">광고 없음 · 수수료로 순위를 바꾸지 않아요</p>
    {step==='pick'?<>
      <section className="sim-box">
        <h1>어디로 가세요?</h1>
        <div className="sim-lands">
          {countries.map(name=><button key={name} aria-pressed={country===name} onClick={()=>{choose(name,days);search('');expand(false);}}><Flag country={name}/>{name}</button>)}
        </div>
        {more&&<input className="country-search" type="search" placeholder="나라 검색" aria-label="나라 검색" value={query} onChange={e=>search(e.target.value)}/>}
        {!countries.length&&<p role="status">아직 비교 데이터가 없어요. <button className="sim-link" onClick={()=>search('')}>전체 나라 보기</button></p>}
        <button className="sim-all" aria-expanded={more} onClick={()=>{search('');expand(!more);}}>{more?'접기':'나라 '+names.length+'곳 모두 보기'}</button>
        <h2>며칠 머무세요?</h2>
        <div className="sim-lengths">{lengths.map(n=><button key={n} aria-pressed={n===days&&!manual} onClick={()=>{custom(false);choose(country,n);}}>{n}일</button>)}
          <button aria-pressed={manual||!lengths.includes(days)} onClick={()=>custom(true)}>직접</button>
        </div>
        {(manual||!lengths.includes(days))&&<label className="sim-days"><input type="number" step="1" min="1" max="90" value={days||''} onChange={e=>choose(country,Number(e.target.value))}/> 일 (1~90일)</label>}
        {popularDays[country]&&<p className="sim-caption">{country} eSIM 후기는 {popularDays[country][0]}일권이 가장 많아요.</p>}
      </section>
      <section className="sim-box">
        <SimData v={v} patch={patch} plans={data}/>
        <h3>eSIM 조건 <small>여러 개 선택</small></h3>
        {needs}
      </section>
      <section className="sim-go" aria-label="지금 조건의 최저가">
        <RoamCompare brief v={v} patch={patch} best={invalid?undefined:list[0]} loading={!error&&!data} failed={error}/>
        <button className="btn wide" disabled={invalid||!countries.some(m=>m===country)} onClick={()=>{track('sim_search',{country,days,mb,total,exact});go('list');}}>{country} {invalid?'':days+'일 '}eSIM·로밍 비교하기</button>
      </section>
      <details><summary>내 폰에서 eSIM을 쓸 수 있을까요?</summary><p>전화 앱에 *#06#을 입력해 EID가 보이는지 확인하세요. 설정에서 eSIM 추가 메뉴와 통신사 잠금 여부도 확인하세요. EID 번호는 공유하지 마세요.</p></details>
    </>:step==='naver'?<section className="sim-box">
      <button className="sim-link" onClick={()=>back()}>‹ 비교 목록</button>
      <h1>네이버에서도 확인해 보세요</h1>
      <p>여기서는 공식몰 가격만 비교해요. 네이버 쿠폰과 적립을 적용하면 더 저렴할 수 있어요.</p>
      <p>시작가 대신 {days}일 여행에 맞는 기간과 데이터 용량을 선택한 최종 금액을 보세요. ‘무제한’도 하루 제공량과 소진 후 속도가 다를 수 있어요.</p>
      <Out href={'https://search.shopping.naver.com/search/all?query='+encodeURIComponent(country+' 이심 '+days+'일 '+capacity.replace(' 이상',''))}>네이버에서 {country} {days}일 검색</Out>
    </section>:step==='product'?(error?<div role="alert">가격을 불러오지 못했어요. <button onClick={reload} className="sim-link">다시 시도</button></div>:
      !data?<p role="status">가격 확인 중…</p>:product?detail(product):<button onClick={()=>back()}>판매 조건이 바뀌었어요. 목록으로 돌아가기</button>)
    :<>
      {v.city&&<p className="sim-context">{v.city} 일정으로 {days}일을 채웠어요.</p>}
      <div className="sim-pair sim-condition"><h1>{condition}</h1><button className="sim-link" onClick={edit}>바꾸기</button></div>
      <RoamCompare v={v} patch={patch} best={list[0]} view={()=>go('product',list[0].url)} loading={!error&&!data} failed={error}/>
      {error?<div role="alert">eSIM 가격을 불러오지 못했어요. <button onClick={reload} className="sim-link">다시 시도</button></div>
      :!data?<p role="status">공식몰 가격을 불러오고 있어요…</p>:<section className="sim-box">
      <h2>eSIM 판매처 비교</h2>
      <small>1인 가격 · 공식몰{list.length>0 && ' · '+stamp(Math.min(...list.map(x=>x.at)))+' 이후 수집'} · 한국 시간</small>
      {total&&<p className="sim-caption">여행 기간 이상 쓸 수 있는 총량형만 비교해요.</p>}
      {!exact&&mb>0&&list.length>0&&list[0].mb!==mb&&<p className="sim-caption">선택한 용량보다 큰 상품도 포함했어요. 현재 최저가는 {allowance(list[0])} 상품이에요.</p>}
      {needs}
      {picks.map(p=>card(p.x,p.label,p.reason))}
      {caution&&<p className="sim-note">최저가 상품 · {caution}</p>}
      <div className="sim-pair"><h2>전체 판매처 {rows.length}곳</h2>
        <select aria-label="유심 정렬" value={order} onChange={e=>patch({order:e.target.value})}><option value="price">가격순</option><option value="reviews">리뷰 많은 순</option></select></div>
      {!rows.length&&<div className="sim-note">이 조건으로 확인된 eSIM이 없어요.
        {filters.length>0?<button className="sim-link" onClick={()=>patch({filters:[]})}>조건 모두 풀기</button>:
          exact?<button className="sim-link" onClick={()=>patch({exact:false},true)}>더 큰 용량도 보기</button>:
          dailyAlternative?<button className="sim-link" onClick={()=>patch({total:false,mb:dailyAlternative,custom:'',pickedMB:true},true)}>하루 {volume(dailyAlternative)} 이상으로 비교</button>:
          <button className="sim-link" onClick={edit}>조건 변경</button>}
      </div>}
      {rows.map(x=>card(x))}
      <p className="sim-caption">판매처마다 가장 저렴한 한 가지를 보여 드려요. 다른 옵션은 상품을 눌러 확인하세요. 회원가·쿠폰은 제외하며 실제 결제액은 달라질 수 있어요.</p>

      <button className="sim-more" onClick={()=>go('naver')}>네이버에서 더 쌀 수도 있어요 <b>›</b></button>
      <details><summary>추천 기준 보기</summary><p>공식몰 공개가 기준이에요. 최저가는 총액이 가장 낮은 상품이고, 균형과 안심은 핫스팟 등 조건을 대조한 상품에서만 골라요. 안심은 발급 전 환불과 24시간 고객센터를 확인했을 때만 표시해요.</p>
      <p>균형 점수는 최저가 ÷ 총액 × 50점, 핫스팟 가능·소진 후 256kbps 이상 또는 고속 완전무제한·로컬망 각 10점, 발급 전 환불과 24시간 고객센터 각 10점이에요. 같은 판매처는 한 번만 추천해요. 수수료는 반영하지 않아요.</p><p>일일형은 여행 일수보다 긴 상품이 더 싸면 그것도 함께 비교해요.</p></details>
      </section>}
    </>}
  </main>;
}
