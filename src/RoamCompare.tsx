import { allowance, vendors, volume, type Plan } from '../shared/sim.ts';
import { cappedPasses, networks, operators, requiredMB, roamingPrices, tariffDate, type RoamChoice } from '../shared/roaming.ts';
import { openOutside, track } from './toss.ts';
import { won } from './format.ts';
import type { SimView } from './SimBridge.tsx';

type Props={
  v:SimView; patch:(change:Partial<SimView>)=>void; best?:Plan; loading:boolean;
  view:()=>void;
};
function Money({total,n}:{total:number;n:number}){
  return <span className="roam-money"><strong>{won(total)}</strong>
    {n>1&&<small>1인 약 {won(total/n)}</small>}
  </span>;
}

export function RoamCompare({v,patch,best,loading,view}:Props){
  const {country,days,people,carrier,share,custom}=v;
  const manual=carrier==='직접 입력';
  const unlimited=!v.mb||v.filters.includes(1);
  const shared=people>1 && share && !manual && !unlimited;
  const rows=unlimited?cappedPasses(v):roamingPrices(v);
  const esim=best && best.price*people;
  const roam=manual?(custom!==''?Number(custom):undefined):rows[0]?.price;
  const company=manual?'입력한 로밍':rows[0]?.carrier+' 로밍';
  const gap=(manual||!unlimited)&&esim!==undefined && roam!==undefined ? roam-esim : undefined;
  const applicable=networks.filter(c=>carrier==='전체'||c===carrier);
  const missing=applicable.filter(c=>!rows.some(r=>r.carrier===c));
  return <section className="roam" aria-label="eSIM과 로밍 요금 비교">
    <div className="roam-head">
      <h2>eSIM과 로밍</h2>
      <select aria-label="로밍 통신사" value={carrier} onChange={e=>patch({carrier:e.target.value as RoamChoice['carrier'],people:Math.min(people,5),custom:''})}>
        <option value="전체">통신 3사</option>{networks.map(c=><option key={c}>{c}</option>)}<option>직접 입력</option>
      </select>
      <select aria-label="동행 포함 인원" value={people} onChange={e=>patch({people:+e.target.value,share:+e.target.value>1&&people>1&&share,custom:''})}>
        {Array.from({length:manual?9:5},(_,i)=><option key={i} value={i+1}>{i+1}명</option>)}
      </select>
    </div>
    {people>1&&!manual&&!unlimited&&<div className="sim-switch" role="group" aria-label="로밍 가입 방법">
      <button aria-pressed={!shared} onClick={()=>patch({share:false})}>각자 가입</button>
      <button aria-pressed={shared} onClick={()=>patch({share:true})}>같은 통신사로 공유</button>
    </div>}
    {manual&&<label className="roam-input">할인·공유료 포함 {people}명 로밍 총액
      <input type="text" inputMode="numeric" placeholder="0원도 입력 가능" value={custom} onChange={e=>{
        const value=e.target.value.replaceAll(',','');
        if(/^\d{0,8}$/.test(value))patch({custom:value});
      }}/>원</label>}
    {shared&&<p className="roam-terms">{applicable.includes('SKT')&&'SKT는 결합 가족 또는 공항 부스에서 가족 확인이 필요해요. '}
      {applicable.includes('KT')&&'KT는 동행도 서브 가입이 필요해요. '}
      {applicable.includes('LG U+')&&'U+는 나눠쓰기 등록이 필요해요.'}</p>}
    <p className="roam-base">{people}명 · {days}일 총액
      {!unlimited&&!manual&&' · '+(shared?'합계 ':'1인 ')+volume(requiredMB(v)*(shared?people:1))+' 이상'}
      {unlimited&&!manual&&' · 고속 무제한 기준'}
    </p>
    <div aria-live="polite">
      {best&&esim!==undefined?<button className={'roam-row'+(gap===undefined||gap<0?'':' wins')} onClick={view}>
        <span><b>eSIM · {vendors[best.seller]} ›</b><small>{allowance(best)} · {people}개</small></span><Money total={esim} n={people}/>
      </button>:<p className="roam-empty">{loading?'eSIM 가격 확인 중…':'비교할 eSIM 가격이 없어요.'}</p>}
      {manual&&roam!==undefined&&<div className={'roam-row'+(gap!==undefined&&gap<=0?' wins':'')}>
        <b>내 로밍 요금</b><Money total={roam} n={people}/></div>}
      {unlimited&&!manual&&<p className="roam-terms"><b>속도 제한 로밍 · 별도 참고</b><br/>각자 가입 기준으로, 매일 아래 용량을 넘으면 최대 400kbps로 느려져요.</p>}
      {rows.map(q=><a className={'roam-row'+(gap!==undefined&&gap<=0&&q.price===roam?' wins':'')} key={q.carrier}
        href={q.url} target="_blank" rel="noreferrer" onClick={e=>{track('roam_open',{country,days,carrier:q.carrier,people,shared});openOutside(e);}}>
        <span><b>{q.carrier} ↗</b><small>{q.name} · {q.quota}</small>
          {q.fee!==undefined&&<small>공유료 {won(q.fee)} 포함</small>}</span>
        <Money total={q.price} n={people}/>
      </a>)}
      {gap!==undefined&&<div className="roam-gap">{gap===0?'총액이 같아요':
        <>{gap>0?'eSIM이':company+'이'} {people>1?'총 ':''}{won(Math.abs(gap))} 저렴해요</>}
        {!!gap&&<small>{gap>0&&rows.length>1?company+'과 비교':''}{people>1&&((gap>0&&rows.length>1?' · ':'')+'1인 약 '+won(Math.abs(gap)/people)+' 차이')}</small>}
      </div>}
    </div>
    {manual?<p className="roam-terms">입력한 요금과 eSIM의 데이터 용량·기간이 맞는지 확인하세요.</p>:<>
      {missing.length>0&&<div className="roam-missing">
        {shared?'공유 요금제 한 개로 조건을 충족하지 못한 통신사예요. 각자 가입도 확인해 보세요.':
          '조건을 충족하는 등록 요금제가 없어요.'}
        <div>{missing.map(c=><a key={c} href={operators[c]} target="_blank" rel="noreferrer" onClick={openOutside}>{c} 확인 ↗</a>)}</div>
      </div>}
      {rows.length>0&&<p className="roam-terms">
        {!v.total&&!unlimited&&'총량형 로밍은 하루 필요량에 여행 일수를 곱해 골랐어요. '}
        {rows.some(q=>q.carrier==='LG U+'&&q.name.includes('패스'))&&'U+ 패스는 온라인 가입 기준이에요. '}
        {v.filters.length>0&&'상세 필터는 eSIM에만 적용돼요. '}
        할인과 추가 충전은 제외했어요.
      </p>}
      <details className="roam-info"><summary>로밍 계산 기준 · {tariffDate} 확인</summary>
        <p>통신사별로 등록된 일반 요금 중 필요한 데이터가 충족되는 가장 저렴한 상품을 표시해요. 30일권은 30일 이내 여행에만 적용하고, 일일권은 여행 일수만큼 계산해요. 여행 총량을 고르면 일일권은 제외해요.</p>
        <p>각자 가입은 1인 요금에 인원수를 곱해요. 공유는 같은 통신사 최대 5명이 요금제 하나를 같이 쓰는 조건으로, SKT·U+는 3천 원을 한 번 더하고 KT는 추가 요금이 없어요. eSIM은 1인 1개 기준이에요.</p>
        <p>로밍은 부가세 포함 공개 요금이에요. 통화·문자, 현지 시간 기준, 핫스팟과 소진 후 속도는 달라요. 청년 할인·추가 충전·쿠폰·기본 요금제 혜택은 ‘직접 입력’으로 비교하세요.</p>
        <div>{networks.map(c=><a key={c} href={operators[c]} target="_blank" rel="noreferrer" onClick={openOutside}>{c} 공식 요금 ↗</a>)}</div>
      </details>
    </>}
  </section>;
}
