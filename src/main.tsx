import { createRoot } from 'react-dom/client';
import { todayKST } from '../shared/dates.ts';
import { App } from './App.tsx';
import { lastVisit, loadConds, loadMe, loadPicks } from './kept.ts';
import { adoptLink } from './toss.ts';
import './style.css';

// 남겨 둔 것을 먼저 읽어야 첫 화면이 지난번 출발지와 예산으로 한 번에 그려져요. 토스가 늦게 답하면 기다리지 않아요.
const today = todayKST(), kept = Promise.all([loadMe(), loadPicks(today), loadConds(today), lastVisit(), adoptLink().catch(() => {})]);
const late = new Promise<[]>((done) => setTimeout(done, 500, []));
Promise.race([kept, late]).then(([me, picks, conds, last]) => createRoot(document.getElementById('root')!).render(<App me={me} picks={picks ?? []} conds={conds ?? []} last={last} />));
