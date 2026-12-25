import { collectAll } from './store.ts';

/** 실행: npm run collect, 몇 곳만 새로 모으려면 npm run collect jejudotcom jejuair */
const { sources } = await collectAll(process.argv.slice(2));
console.table(sources);
if (sources.some((s) => !s.ok)) process.exitCode = 1;
