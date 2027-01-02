import test from 'node:test';
import assert from 'node:assert/strict';
import { day, valid, lowest, recommendations, selectPlans, type Plan, markets } from '../shared/sim.ts';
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
  const list=selectPlans(rows,'일본',4,1,[]);
  assert.deepEqual(list.map(x=>x.price),[3300,4000]);
  assert.deepEqual(selectPlans(rows,'일본',4,1,[0]),[rows[3]]);
  assert.equal(recommendations(list).length,1);
  assert.deepEqual(recommendations([{...plan,reviewed:false}]),[]);
});
test('핀다의 총량형과 타국 상품은 일별 요금 비교에서 제외',()=>{
 const row=(name:string,c='일본')=>'<a href="/'+c+'-이심/test"><span class="sr-only">4일 '+name+'</span>2,500원</a>';
 const plans=parsePlans('p',markets[0],row('매일 1GB')+row('총 1GB')+row('매일 1GB','대만'),at);
 assert.deepEqual(plans.map(x=>[x.price,x.days,x.mb]),[[2500,4,1024]]);
});
