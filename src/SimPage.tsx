import { useState, type ReactNode } from 'react';
import { allowance, choices, markets, patterns, recommendations, selectPlans, vendors, volume, warning, type Plan } from '../shared/sim.ts';
import { useSimFeed, type SimView } from './SimBridge.tsx';
import { openOutside, track } from './toss.ts';
import { won } from './format.ts';
import './sim.css';

type Props = { v:SimView; push:(next:SimView)=>void; patch:(change:Partial<SimView>,top?:boolean)=>void; back:()=>void };
const stamp = (n:number)=>new Date(n).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
const tether=(x:Plan)=>x.hotspot===undefined?'미공개':x.hotspot?'가능':'불가';
const speed=(x:Plan)=>x.unlimited?'속도 제한 없음':x.speed?x.speed+'kbps':'속도 미공개';
const cost=(x:Plan)=><span className="sim-price"><strong>{won(x.price)}</strong><small>하루 약 {won(x.price/x.days)}</small></span>;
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
  const {country,days,level,step,filters,order}=v;
  const {data,error,reload}=useSimFeed(step!=='pick',true);
  const [query,search]=useState(''), [manual,custom]=useState(false), [shared,setShared]=useState(''), [people,count]=useState(2);
  const countries=markets.filter(m=>m[0].includes(query.trim()));
  const list=selectPlans(data??[],country,days,level,filters);
  const picks=recommendations(list);
  const rows=[...new Map([...list].reverse().map(x=>[x.seller,x])).values()].sort((a,b)=>
    (order==='reviews'?(b.reviews??-1)-(a.reviews??-1):order==='day'?a.price/a.days-b.price/b.days:0)||a.price-b.price);
  const go=(s:SimView['step'],item?:string)=>push({...v,step:s,item,steps:v.steps+1});
  const edit=()=>patch({step:'pick',filters:[],city:undefined},true);
  const condition=country+' · '+days+'일 · '+patterns[level][0];
  const product=data?.find(x=>x.url===v.item);
  const caution=list[0] && warning(list[0]);
  const card=(x:Plan,label?:string,reason?:string)=><button className={'sim-card'+(label?' featured':'')} key={x.url} onClick={()=>go('product',x.url)}>
    <span className="sim-pair"><span>{label&&<em>{label}</em>}<b>{vendors[x.seller]}</b></span>{cost(x)}</span>
    <span>{allowance(x)}{!x.unlimited && ' · 소진 후 '+speed(x)}</span>
    <Tags x={x} safe={label==='안심'}/>
    {reason && <small>{reason}</small>}
    {!label && x.reviews!==undefined && <small>공식몰 상품 후기 {x.reviews.toLocaleString()}개</small>}
  </button>;
  function detail(x:Plan){
    const facts=[
      ['핫스팟',tether(x)],['소진 후',speed(x)],['통신망',[x.network,x.carrier].filter(Boolean).join(' · ')],
      ['개통 기준',undefined],['사용 시작 기한',undefined],['통화·문자',undefined],['사용량 조회',undefined],
      ['발급 전·후 환불',x.refund],['고객센터',x.support],
    ];
    const other=list.filter(a=>a.seller===x.seller && a.url!==x.url);
    const report=new URLSearchParams({title:'유심 가격 확인 요청 · '+country+' '+days+'일 '+vendors[x.seller],body:allowance(x)+' · '+won(x.price)+' · '+stamp(x.at)+'\n'+x.url+'\n실제 표시된 가격 (개인정보 제외): '});
    return <>
      <button className="sim-link" onClick={back}>‹ 비교 목록</button>
      <h1>{vendors[x.seller]}</h1><p>{country} {days}일 · {allowance(x)}</p>
      <div className="sim-pair bill">{cost(x)}<small>공식몰 기준<br/>{stamp(x.at)} 수집</small></div>
      <dl>{facts.map(([k,t])=><div key={k}><dt>{k}</dt><dd>{t||'판매처에서 확인'}</dd></div>)}</dl>
      <div className="sim-note">{warning(x) && <p>{warning(x)}</p>}결제 전에 {days}일 옵션과 QR 발급 후 환불 가능 여부를 확인하세요.{x.seller==='p'&&' 토스 앱 결제가 필요한 상품이 있어요.'}</div>
      <a className="btn wide" href={x.url} target="_blank" rel="noreferrer" onClick={e=>{track('sim_seller',{seller:x.seller,country,days,price:x.price});openOutside(e);}}>판매처에서 구매하기 ↗</a>
      <p className="sim-caption">외부 사이트로 이동해요. 결제·설치 지원·환불은 판매처에서 해요.</p>
      {other.length>0 && <details><summary>이 판매처의 다른 상품 {other.length}개</summary>{other.map(a=>card(a))}</details>}
      <Out href={'https://github.com/rkdtjdgk0409-dev/makpan-air/issues/new?'+report}>가격 오류 신고 · GitHub 공개 작성</Out>
    </>;
  }
  const guide=step==='roaming'||step==='naver';
  return <main className="sim" tabIndex={-1}>
    <p className="sim-trust">광고 없음 · 수수료로 순위를 바꾸지 않아요</p>
    {step==='pick'?<>
      <h1>어디로 가세요?</h1>
      <div className="sim-chips">{countries.map(([name])=><button key={name} aria-pressed={country===name} onClick={()=>{patch({country:name,city:undefined});search('');}}>{name}</button>)}</div>
      <input className="country-search" type="search" placeholder="나라 검색" aria-label="나라 검색" value={query} onChange={e=>search(e.target.value)}/>
      {!countries.length&&<p role="status">아직 비교 데이터가 없어요. <button className="sim-link" onClick={()=>search('')}>전체 나라 보기</button></p>}
      <h2>며칠 머무세요?</h2>
      <div className="sim-chips">{[3,4,5,7,10].map(n=><button key={n} aria-pressed={n===days&&!manual} onClick={()=>{custom(false);patch({days:n});}}>{n}일</button>)}
        <button aria-pressed={manual||![3,4,5,7,10].includes(days)} onClick={()=>custom(true)}>직접 입력</button>
      </div>
      {(manual||![3,4,5,7,10].includes(days))&&<label className="sim-days"><input type="number" min="1" max="90" value={days||''} onChange={e=>patch({days:Number(e.target.value)})}/> 일 (1~90일)</label>}
      <h2>데이터는 얼마나 쓰세요?</h2>
      <div className="sim-level">{patterns.map(([title,label,mb],i)=><button key={i} aria-pressed={level===i} onClick={()=>patch({level:i})}><b>{title}</b><span>{label}</span><small>매일 {volume(mb)}+</small></button>)}</div>
      <button className="btn wide" disabled={!Number.isInteger(days)||days<1||days>90||!countries.some(m=>m[0]===country)} onClick={()=>{track('sim_search',{country,days,level});go('list');}}>eSIM 비교 결과 보기</button>
      <details><summary>내 폰에서 eSIM을 쓸 수 있을까요?</summary><p>전화 앱에 *#06#을 입력해 EID가 보이는지 확인하세요. 설정에서 eSIM 추가 메뉴와 통신사 잠금 여부도 확인하세요. EID 번호는 공유하지 마세요.</p></details>
    </>:guide?<>
      <button className="sim-link" onClick={back}>‹ 비교 목록</button>
      {step==='naver'?<>
        <h1>네이버에서도 확인해 보세요</h1>
        <p>여기서는 공식몰 가격만 비교해요. 네이버 쿠폰과 적립을 적용하면 더 저렴할 수 있어요.</p>
        <p>시작가 대신 {days}일과 데이터 용량을 선택한 최종 금액을 보세요. ‘무제한’도 하루 제공량과 소진 후 속도가 다를 수 있어요.</p>
        <Out href={'https://search.shopping.naver.com/search/all?query='+encodeURIComponent(country+' 이심 '+days+'일 매일 '+volume(patterns[level][2]))}>네이버에서 {country} {days}일 검색</Out>
      </>:<>
        <h1>동행과 로밍을 나눠 쓴다면?</h1>
        <p>통신사에서 {country} {days}일의 공유 가능 인원과 추가 요금을 확인해 주세요. 같은 데이터 용량인지도 확인하세요.</p>
        <div className="sim-chips"><Out href="https://www.tworld.co.kr/">SKT</Out><Out href="https://roaming.kt.com/">KT</Out><Out href="https://www.lguplus.com/plan/roaming/all-plans">LG U+</Out></div>
        <label className="sim-days">동행 포함 <select value={people} onChange={e=>count(Number(e.target.value))}>{[1,2,3,4,5,6,7,8,9].map(n=><option key={n} value={n}>{n}명</option>)}</select></label>
        <label>공유 비용 포함 로밍 총액(원)<input className="country-search" type="number" min="1" value={shared} onChange={e=>setShared(e.target.value)}/></label>
        {Number(shared)>0 && list[0]&&<p className="sim-note">로밍 1인 약 {won(+shared/people)} · {Number(shared)===list[0].price*people?'eSIM과 같아요':(+shared/people<list[0].price?'로밍이':'eSIM이')+' 1인 약 '+won(Math.abs(+shared/people-list[0].price))+' 저렴해요.'}</p>}
      </>}
    </>:error?<div role="alert">최신 공식몰 가격을 불러오지 못했어요. <button onClick={reload} className="sim-link">다시 시도</button></div>
    :!data?<p role="status">공식몰 가격을 불러오고 있어요…</p>
    :step==='product'?product?detail(product):<button onClick={back}>판매 조건이 바뀌었어요. 목록으로 돌아가기</button>
    :<>
      {v.city&&<p className="sim-context">{v.city} 일정으로 {days}일을 채웠어요.</p>}
      <div className="sim-pair"><h1>{condition}</h1><button className="sim-link" onClick={edit}>바꾸기</button></div>
      <small>공식몰 기준{list.length>0 && ' · '+stamp(Math.min(...list.map(x=>x.at)))+' 이후 수집'} · 한국 시간</small>
      <p className="sim-caption">매일 {volume(patterns[level][2])} 이상 또는 고속 완전무제한 · 1인 {days}일 총액</p>
      <details className="sim-filters"><summary>필터 {filters.length||''}</summary>
        {choices.map((title,i)=><label key={title}><input type="checkbox" checked={filters.includes(i)} onChange={()=>patch({filters:filters.includes(i)?filters.filter(f=>f!==i):[...filters,i]})}/>{title}</label>)}
      </details>
      {picks.map(p=>card(p.x,p.label,p.reason))}
      {caution&&<p className="sim-note">최저가 상품 · {caution}</p>}
      <div className="sim-pair"><h2>전체 판매처 {rows.length}곳</h2>
        <select aria-label="유심 정렬" value={order} onChange={e=>patch({order:e.target.value})}><option value="price">가격순</option><option value="day">하루 단가순</option><option value="reviews">리뷰 많은 순</option></select></div>
      {!rows.length&&<p className="sim-note">이 조건으로 확인된 상품이 없어요. <button onClick={()=>filters.length?patch({filters:[]}):edit()}>{filters.length?'필터 초기화':'조건 변경'}</button></p>}
      {rows.map(x=>card(x))}
      <p className="sim-caption">판매처마다 가장 저렴한 한 가지를 보여 드려요. 다른 옵션은 상품을 눌러 확인하세요. 회원가·쿠폰은 제외하며 실제 결제액은 달라질 수 있어요.</p>
      <button className="sim-more" onClick={()=>go('roaming')}>내 통신사 로밍과 비교하기 <b>›</b></button>
      <button className="sim-more" onClick={()=>go('naver')}>네이버에서 더 쌀 수도 있어요 <b>›</b></button>
      <details><summary>추천 기준 보기</summary><p>공식몰 공개가 기준이에요. 핫스팟 등 조건을 대조한 상품만 추천해요. 최저가는 전체 최저액과 일치할 때, 안심은 발급 전 환불과 24시간 상담원 지원을 확인했을 때만 표시해요.</p>
      <p>균형 점수는 최저가 ÷ 총액 × 50점, 핫스팟 가능·소진 후 256kbps 이상 또는 고속 완전무제한·로컬망 각 10점, 발급 전 환불과 24시간 상담원 지원 각 10점이에요. 같은 판매처는 한 번만 추천해요. 수수료는 반영하지 않아요.</p></details>
    </>}
  </main>;
}
