// GitHub Actions가 부르는 파일이에요: node server/refresh-stays.ts [이번에 물을 횟수]
import { load } from './store.ts';
import { collectStays } from './stays.ts';

const { deals } = await load(), { asked, failed, spots } = await collectStays(deals, Number(process.argv[2]) || undefined);
console.log(`숙소 가격: 날짜 ${asked}개를 물어 ${failed}개 실패, 숙소 위치 ${spots}곳을 더함`);
if (failed) console.log(`::warning::숙소 가격을 못 받은 날짜가 ${failed}개 있어요`);
