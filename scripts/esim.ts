// 일반 항공권 배포 시점에만 실행. 이전 배포본을 읽어 정상적인 나라·판매처만 교체해요.
import { readFile, writeFile } from 'node:fs/promises';
import { politeFetch } from '../server/fetch.ts';
import { source, parsePlans } from '../server/sim.ts';
import { lowest, markets, valid, type Plan, type Vendor } from '../shared/sim.ts';

const root='https://makpan-air.makpanhub.workers.dev/';
const now=Date.now();
const file=process.argv[2];
async function previous(path:string):Promise<Plan[]> {
  const res=await fetch(root+path,{signal:AbortSignal.timeout(10000)});
  if(!res.ok) return [];
  const data=await res.json();
  return Array.isArray(data)?data:[];
}
// 이전 미니앱이 일일 가격으로 잘못 읽지 않도록 총량 자료를 별도 배포해요.
const old:Plan[]=file?JSON.parse(await readFile(file,'utf8')):
  (await Promise.all(['esim.json','esim-total.json'].map(path=>previous(path).catch(()=>[])))).flat();
const migrate=!old.some(p=>p?.total);

const goods=new Map<string,Plan[]>();
const key=(s:Vendor,c:string)=>s+c;
for(const p of old.filter(x=>valid(x,now))){
  const id=key(p.seller,p.country);
  if(!goods.has(id))goods.set(id,[]);
  goods.get(id)!.push(p);
}
async function collect(s:Vendor){
  for(const m of markets){
    const id=key(s,m[0]), last=goods.get(id)??[], url=source(s,m);
    if(!url || (!migrate && last.length && now-last[0].at<6*3600000))continue;
    if(Date.now()-now>75000)return;
    try{
      const res=await politeFetch(url,{headers:{'Accept-Language':'ko-KR,ko;q=0.9'}});
      const plans=parsePlans(s,m,await res.text(),Date.now());
      if(plans.filter(x=>!x.total).length<Math.max(2,last.filter(x=>!x.total).length/2))throw Error('options missing');
      const totals=last.filter(x=>x.total);
      goods.set(id,plans.filter(x=>x.total).length<totals.length/2
        ? [...plans.filter(x=>!x.total),...totals] : plans);
    }catch{console.warn('eSIM 갱신 보류',id);}
  }
}
if(!file){
  // 외부 사이트가 멈춰도 항공권 배포는 이어가요.
  let timer:ReturnType<typeof setTimeout>|undefined;
  await Promise.race([Promise.all((['d','r','p'] as const).map(collect)),new Promise(resolve=>{timer=setTimeout(resolve,85000)})]);
  clearTimeout(timer);
}
const all=[...goods.values()].flat().filter(x=>valid(x));
console.log('eSIM',all.length,'options',goods.size,'feeds');
if(!all.length)console.warn('::warning::eSIM 자료 없음');
await Promise.all([writeFile('dist-web/esim.json',JSON.stringify(all.filter(x=>!x.total))),
  writeFile('dist-web/esim-total.json',JSON.stringify(all.filter(x=>x.total))),
  writeFile('dist-web/esim-index.json',JSON.stringify([...lowest(all).values()]))]);
if(!file)process.exit(0);
