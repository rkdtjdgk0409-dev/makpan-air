// GitHub Actions가 부르는 파일이에요: node server/refresh.ts hanatour onlinetour
import { appendFile } from 'node:fs/promises';
import type { SourceId } from '../shared/types.ts';
import { collectDue } from './store.ts';

const publish = await collectDue(process.argv.slice(2) as SourceId[]);
if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `publish=${publish}\n`);
console.log(`publish=${publish}`);
