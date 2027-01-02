import test from 'node:test';
import assert from 'node:assert/strict';
import { caveat, cheapest, day, warning, terms, valid, lowest, recommendations, selectPlans, type Plan, markets } from '../shared/sim.ts';
import { roamingPrices, cappedPasses, requiredMB, type RoamChoice } from '../shared/roaming.ts';
import { parsePlans } from '../server/sim.ts';
const at=Date.now();
const plan:Plan={at,country:'일본',days:4,mb:1024,price:4000,seller:'d',url:'https://www.dosirakesim.com/Product/Detail/1/1',reviewed:true};
test('유심 만료·가격·판매처 검증',()=>{
  assert.ok(valid(plan,at+2*day-1));
  assert.ok(!valid(plan,at+2*day));
  assert.ok(!valid({...plan,price:0}));
  assert.ok(!valid({...plan,url:'https://www.dosirakesim.com.example.org/'}));
});
test('카드에는 정확한 1GB만, 비교는 최소 용량과 필수 조건 적용',()=>{
  const rows=[plan,{...plan,days:3},{...plan,mb:512,price:1000},{...plan,mb:2048,price:3300,hotspot:true}];
  assert.equal(lowest(rows).get('일본-4'),plan);
  const need={country:'일본',days:4,mb:1024,total:false,filters:[],exact:false};
  const list=selectPlans(rows,need);
  assert.deepEqual(list.map(x=>x.price),[3300,4000]);
  assert.deepEqual(selectPlans(rows,{...need,filters:[0]}),[rows[3]]);
  assert.equal(recommendations(list).length,1);
  // 조건을 다 확인하지 못한 상품도 가장 싸면 최저가 카드로 나오고, 균형과 안심에는 들지 않아요.
  assert.deepEqual(recommendations([{...plan,reviewed:false}]).map(x=>x.label),['최저가']);
  assert.match(recommendations([{...plan,reviewed:false}])[0].reason,/공개되지 않은/);
  assert.deepEqual(recommendations([]),[]);
});
const need={country:'일본',days:4,mb:1024,total:false,filters:[],exact:false};
const user:RoamChoice={people:1,carrier:'전체',share:false,custom:''};
const ask={...need,...user};

test('핀다의 총량형과 타국 상품은 일별 요금 비교에서 제외',()=>{
  const row=(name:string,c='일본')=>'<a href="/'+c+'-이심/test/'+name+'"><span class="sr-only">4일 '+name+'</span>2,500원</a>';
  const plans=parsePlans('p',markets[0],row('매일 1GB · 로밍망')+row('총 1GB')+row('매일 1GB','대만'),at);
  assert.equal(plans.length,2);
  assert.equal(selectPlans(plans,need)[0].network,'로밍망');
  assert.equal(selectPlans(plans,{...need,total:true})[0].total,true);
  assert.equal(lowest(plans.slice(1)).size,0);
});
test('총량은 여행일을 모두 포함해야 하고 매일형·무제한과 섞이지 않는다',()=>{
  const rows=[plan,{...plan,total:true,days:3},{...plan,total:true,days:30},{...plan,unlimited:true,mb:0}];
  assert.deepEqual(selectPlans(rows,{...need,total:true}),[rows[2]]);
  assert.deepEqual(selectPlans(rows,{...need,mb:0}),[rows[3]]);
  assert.deepEqual(selectPlans(rows,{...need,mb:0,total:true}),[]);
  assert.deepEqual(selectPlans(rows,{...need,exact:true}),[plan]);
});
test('매일 4GB가 없는 경우 큰 용량 포함과 정확한 용량 검색을 구분한다',()=>{
  const rows=[plan,{...plan,mb:5120},{...plan,mb:3072}];
  assert.deepEqual(selectPlans(rows,{...need,mb:4096}),[rows[1]]);
  assert.deepEqual(selectPlans(rows,{...need,mb:4096,exact:true}),[]);
});
test('로밍은 1인 일일 필요량 x 일수 이상, 여행 총량은 일수로 재계산하지 않는다',()=>{
  assert.equal(requiredMB({...ask,mb:2048}),8192);
  assert.equal(requiredMB({...ask,mb:2048,total:true}),2048);
  assert.deepEqual(roamingPrices({...ask,mb:2048}).map(r=>r.price),[39000,44000,44000]);
  assert.deepEqual(roamingPrices({...ask,total:true,mb:2048}).map(r=>r.price),[29000,29000,33000]);
});
test('공유 시 전체 데이터가 충분한 요금제와 한 번만 청구되는 추가 요금 적용',()=>{
  const group=roamingPrices({...ask,people:3,share:true});
  assert.deepEqual(group.map(r=>[r.carrier,r.price,r.fee]),[['LG U+',47000,3000],['SKT',62000,3000],['KT',66000,0]]);
  assert.equal(roamingPrices({...ask,people:3,share:false,carrier:'KT'})[0].price,99000);
  assert.equal(roamingPrices({...ask,people:5,mb:5120,share:true}).length,0);
  assert.equal(roamingPrices({...ask,people:6,share:true}).length,0);
});
test('U+ 아시아 요금제는 지원 지역과 개별 가입에만 반영',()=>{
  const asia={...ask,days:6,carrier:'LG U+' as const};
  assert.equal(roamingPrices(asia)[0].price,39000);
  assert.equal(roamingPrices({...asia,country:'미국'})[0].price,44000);
  assert.equal(roamingPrices({...asia,days:3,people:2,share:true})[0].price,47000);
});
test('1일권과 30일권, 공유 여부, 통신사, 만료 확인',()=>{
  assert.equal(roamingPrices({...ask,days:1,mb:500})[0].price,9900);
  assert.equal(roamingPrices({...ask,days:1,mb:3072,carrier:'KT'})[0].price,15000);
  assert.equal(roamingPrices({...ask,total:true,days:31}).length,0);
  assert.equal(roamingPrices({...ask,country:'지원 밖'}).length,0);
  assert.equal(roamingPrices({...ask,carrier:'직접 입력'}).length,0);
});
test('속도 제한 요금은 무제한 최저가에서 제외하고 참고용으로만 제공',()=>{
  assert.deepEqual(roamingPrices({...ask,mb:0}),[]);
  assert.deepEqual(roamingPrices({...ask,filters:[1]}),[]);
  assert.deepEqual(cappedPasses({...ask,mb:0,days:2}).map(x=>x.price),[26400,30000,35200]);
});
test('더 긴 상품이 싸면 함께 비교하고, 카드의 최저가도 목록과 같다',()=>{
  const rows=[{...plan,days:11,price:14900},{...plan,days:15,price:8070},{...plan,days:10,price:100}];
  const trip={country:'일본',days:11};
  assert.deepEqual(selectPlans(rows,{...need,...trip}).map(x=>x.price),[8070,14900]);
  assert.equal(cheapest(lowest(rows),trip)?.price,8070);
  // 값이 같으면 여행 일수에 가까운 상품이 먼저예요.
  assert.equal(selectPlans([rows[1],{...rows[0],price:8070}],{...need,...trip})[0].days,11);
  assert.equal(cheapest(lowest(rows),{country:'일본',days:16}),undefined);
});
test('환불과 24시간 상담 조건은 공식 페이지에서 확인한 판매처만 통과하고, 안심 추천이 나온다',()=>{
  const r={...plan,seller:'r' as const,url:'r',price:5000,hotspot:true,speed:384,...terms.r}, p={...plan,seller:'p' as const,...terms.p};
  const rows=[plan,r,p];
  assert.deepEqual(selectPlans(rows,{...need,filters:[3]}).map(x=>x.seller).sort(),['p','r']);
  assert.deepEqual(selectPlans(rows,{...need,filters:[4]}).map(x=>x.seller),['r']);
  const cheap={...plan,hotspot:true,network:'로컬망',price:3000};
  assert.deepEqual(recommendations([cheap,{...r,price:9000}]).map(x=>x.label),['최저가·균형','안심']);
  assert.deepEqual(recommendations([cheap,{...r,price:3100}]).map(x=>x.label),['최저가','균형·안심']);
});
test('유심 줄에 붙는 짧은 이유는 주의할 점이 있는 상품에만 나온다',()=>{
  const all=[plan,{...plan,speed:128},{...plan,speed:384},{...plan,hotspot:false,speed:384},{...plan,mb:0,unlimited:true}];
  assert.deepEqual(all.map(caveat),['소진 후 속도 미공개','소진 후 128kbps','','핫스팟 불가','']);
  for(const x of all)assert.equal(!!caveat(x),!!warning(x));
});
