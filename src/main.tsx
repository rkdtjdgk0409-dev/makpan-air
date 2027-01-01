import { createRoot } from 'react-dom/client';
import { todayKST } from '../shared/dates.ts';
import { App } from './App.tsx';
import { lastVisit, loadConds, loadMe, loadPicks, visitDay } from './kept.ts';
import { adoptLink, arrived } from './toss.ts';
import './style.css';

const today = todayKST();
/** 며칠째 오는지는 이번 방문을 적기 전에 봐야 해요. */
const visited = visitDay(today).then(async (day) => ({ day, last: await lastVisit() }));
// 남겨 둔 것을 먼저 읽어야 첫 화면이 지난번 출발지와 예산으로 한 번에 그려져요. 토스가 늦게 답하면 기다리지 않아요.
const kept = Promise.all([loadMe(), loadPicks(today), loadConds(today), visited, adoptLink().catch(() => '')]);
kept.then(([, , , { day, last }, ref]) => arrived(ref, day, day === 0 && !last));
const late = new Promise<[]>((done) => setTimeout(done, 500, []));
Promise.race([kept, late]).then(([me, picks, conds, visit]) => createRoot(document.getElementById('root')!).render(<App me={me} picks={picks ?? []} conds={conds ?? []} last={visit?.last} />));
