import { allowance, vendors, volume, type Plan } from '../shared/sim.ts';
import { cappedPasses, networks, operators, requiredMB, roamingPrices, tariffDate, type RoamChoice } from '../shared/roaming.ts';
import { openOutside, track } from './toss.ts';
import { won } from './format.ts';
import type { SimView } from './SimBridge.tsx';

type Props={
  v:SimView; patch:(change:Partial<SimView>)=>void; best?:Plan; loading:boolean; failed?:boolean;
  /** 조건을 고르는 화면에서는 아래에 붙은 막대에 두 값과 차액만 보여 줘요. */
  brief?:boolean; view?:()=>void;
};
const signed=(n:number)=>n?(n>0?'+':'−')+won(Math.abs(n)):'같은 값';

/** 조건 하나로 eSIM 최저가와 로밍 최저가를 나란히 놓아요. 고르는 화면과 결과 화면이 같은 셈을 써요. */
export function RoamCompare({v,patch,best,loading,failed,brief,view}:Props){
  const {country,days,people,carrier,share,custom}=v;
  const manual=carrier==='직접 입력';
  const unlimited=!v.mb||v.filters.includes(1);
  const shared=people>1 && share && !manual && !unlimited;
  const rows=unlimited?cappedPasses(v):roamingPrices(v);
  const esim=best && best.price*people;
  const roam=manual?(custom!==''?Number(custom):undefined):rows[0]?.price;
  const company=manual?'입력한 로밍':rows[0]?.carrier+' 로밍';
  // 하루 용량을 넘으면 느려지는 로밍은 완전무제한 eSIM과 같은 조건이 아니라서 싸다고 판정하지 않아요.
  const gap=(manual||!unlimited)&&esim!==undefined && roam!==undefined ? roam-esim : undefined;
  const applicable=networks.filter(c=>carrier==='전체'||c===carrier);
  const missing=applicable.filter(c=>!rows.some(r=>r.carrier===c));
  const per=(n:number)=>people>1&&<small>1인 약 {won(n/people)}</small>;
  const esimSide=<>
    <span className="duel-kind">eSIM 최저가</span>
    {best&&esim!==undefined?<><strong>{won(esim)}</strong>{per(esim)}<small>{vendors[best.seller]} ›<br/>{allowance(best)} · {best.days}일권</small></>
      :<><strong className="none">{loading?'확인 중':'없음'}</strong><small>{loading?'가격을 불러오고 있어요':failed?'가격을 불러오지 못했어요':'조건에 맞는 상품이 없어요'}</small></>}
  </>;
  const duel=<div className="duel" aria-live="polite">
    {view&&best?<button className={'duel-side'+(gap!==undefined&&gap>=0?' wins':'')} onClick={view}>{esimSide}</button>
      :<div className={'duel-side'+(gap!==undefined&&gap>=0?' wins':'')}>{esimSide}</div>}
    <div className={'duel-side'+(gap!==undefined&&gap<=0?' wins':'')}>
      <span className="duel-kind">{unlimited&&!manual?'로밍 · 속도 제한':'로밍 최저가'}</span>
      {roam!==undefined?<><strong>{won(roam)}</strong>{per(roam)}<small>{manual?'직접 입력한 총액':<>{rows[0].carrier} {rows[0].name}<br/>{rows[0].quota}</>}</small></>
        :<><strong className="none">{manual?'입력 전':'없음'}</strong><small>{manual?'아래에 로밍 총액을 넣어 주세요':'조건에 맞는 요금제가 없어요'}</small></>}
    </div>
    {gap!==undefined&&<p className="duel-gap">{gap===0?'총액이 같아요':<>{gap>0?'eSIM이':company+'이'} {people>1&&people+'명 합쳐 '}<b>{won(Math.abs(gap))}</b> 저렴해요</>}</p>}
    {unlimited&&!manual&&roam!==undefined&&<p className="duel-gap plain">로밍은 {rows[0].quota}를 넘으면 최대 400kbps로 느려져요</p>}
  </div>;
  if(brief)return <div className="duel-bar" aria-live="polite">
    <span className={gap!==undefined&&gap>=0?'wins':''}>eSIM <b>{esim!==undefined?won(esim):loading?'확인 중':failed?'불러오지 못함':'없음'}</b></span>
    <span className={gap!==undefined&&gap<=0?'wins':''}>로밍 <b>{roam!==undefined?won(roam):'없음'}</b></span>
    <small>{gap!==undefined?(gap?won(Math.abs(gap))+' 차이':'같은 값'):unlimited?'로밍은 속도 제한':people+'명 총액'}</small>
  </div>;

  return <section className="sim-box roam" aria-label="eSIM과 로밍 요금 비교">
    <div className="roam-head">
      <h2>eSIM과 로밍 가격 비교</h2>
      <p>{people}명 · {days}일 총액{!unlimited&&!manual&&' · '+(shared?'합계 ':'1인 ')+volume(requiredMB(v)*(shared?people:1))+' 이상'}{unlimited&&!manual&&' · 고속 무제한 기준'}</p>
    </div>
    <div className="roam-pick">
      <label>통신사<select value={carrier} onChange={e=>patch({carrier:e.target.value as RoamChoice['carrier'],people:Math.min(people,5),custom:''})}>
        <option value="전체">통신 3사</option>{networks.map(c=><option key={c}>{c}</option>)}<option>직접 입력</option>
      </select></label>
      <label>인원<select value={people} onChange={e=>patch({people:+e.target.value,share:+e.target.value>1&&people>1&&share,custom:''})}>
        {Array.from({length:manual?9:5},(_,i)=><option key={i} value={i+1}>{i+1}명</option>)}
      </select></label>
    </div>
    {people>1&&!manual&&!unlimited&&<div className="sim-switch" role="group" aria-label="로밍 가입 방법">
      <button aria-pressed={!shared} onClick={()=>patch({share:false})}>각자 가입</button>
      <button aria-pressed={shared} onClick={()=>patch({share:true})}>나눠 쓰기</button>
    </div>}
    {duel}
    {manual&&<label className="roam-input">할인·공유료 포함 {people}명 로밍 총액
      <input type="text" inputMode="numeric" placeholder="0원도 입력 가능" value={custom} onChange={e=>{
        const value=e.target.value.replaceAll(',','');
        if(/^\d{0,8}$/.test(value))patch({custom:value});
      }}/>원</label>}
    {rows.length>0&&<div className="roam-rows">
      {rows.map(q=><a className="roam-row" key={q.carrier+q.name}
        href={q.url} target="_blank" rel="noreferrer" onClick={e=>{track('roam_open',{country,days,carrier:q.carrier,people,shared});openOutside(e);}}>
        <span><b>{q.carrier} ↗</b><small>{q.name} · {q.quota}{q.fee!==undefined&&<><br/>{q.fee?'공유료 '+won(q.fee)+' 포함':'공유 추가 요금 없음'}</>}</small></span>
        <span className="roam-money"><strong>{won(q.price)}</strong>{!unlimited&&esim!==undefined&&<small>eSIM보다 {signed(q.price-esim)}</small>}</span>
      </a>)}
    </div>}
    {shared&&<p className="roam-terms">{applicable.includes('SKT')&&'SKT는 결합 가족 또는 공항 부스에서 가족 확인이 필요해요. '}
      {applicable.includes('KT')&&'KT는 동행도 서브 가입이 필요해요. '}
      {applicable.includes('LG U+')&&'U+는 나눠쓰기 등록이 필요해요.'}</p>}
    {manual?<p className="roam-terms">입력한 요금과 eSIM의 데이터 용량·기간이 맞는지 확인하세요.</p>:<>
      {missing.length>0&&<div className="roam-missing">
        {shared?'공유 요금제 한 개로 조건을 충족하지 못한 통신사예요. 각자 가입도 확인해 보세요.':
          '조건을 충족하는 등록 요금제가 없어요.'}
        <div>{missing.map(c=><a key={c} href={operators[c]} target="_blank" rel="noreferrer" onClick={openOutside}>{c} 확인 ↗</a>)}</div>
      </div>}
      <details className="roam-info"><summary>로밍 계산 기준 · {tariffDate} 확인</summary>
        <p>통신사별로 등록된 일반 요금 중 필요한 데이터가 충족되는 가장 저렴한 상품을 표시해요. 총량형 로밍은 하루 필요량에 여행 일수를 곱해 골라요. 30일권은 30일 이내 여행에만 적용하고, 일일권은 여행 일수만큼 계산해요. 여행 총량을 고르면 일일권은 제외해요.</p>
        <p>각자 가입은 1인 요금에 인원수를 곱해요. 나눠 쓰기는 같은 통신사 최대 5명이 요금제 하나를 같이 쓰는 조건으로, SKT·U+는 3천 원을 한 번 더하고 KT는 추가 요금이 없어요. eSIM은 1인 1개 기준이고, 고른 eSIM 조건은 로밍에 적용하지 않아요.</p>
        <p>U+ 패스는 온라인 가입 기준이에요. SKT 8GB 이상 상품의 증량 혜택은 2026년 12월 31일까지로 발표됐지만 {tariffDate}에도 공식 안내의 용량이 그대로였어요. 가입 전에 용량을 한 번 더 확인하세요.</p>
        <p>로밍은 부가세 포함 공개 요금이에요. 통화·문자, 현지 시간 기준, 핫스팟과 소진 후 속도는 달라요. 청년 할인·추가 충전·쿠폰·기본 요금제 혜택은 ‘직접 입력’으로 비교하세요.</p>
        <div>{networks.map(c=><a key={c} href={operators[c]} target="_blank" rel="noreferrer" onClick={openOutside}>{c} 공식 요금 ↗</a>)}</div>
      </details>
    </>}
  </section>;
}
