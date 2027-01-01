/** 공개 페이지를 예의 있게 읽어요: robots.txt를 지키고, 같은 사이트는 간격을 두고 한 번씩만 요청해요. */
export const UA = process.env.COLLECTOR_UA ?? 'FlightDealCollector/0.1';
const GAP = Number(process.env.COLLECTOR_GAP_MS ?? 2000);
const next = new Map<string, number>();
const robots = new Map<string, { at: number; txt: Promise<string> }>();

export class BlockedByRobots extends Error {}

/** 가장 긴 규칙이 이기고, 길이가 같으면 허용이 이겨요(RFC 9309). */
export function allowed(txt: string, path: string, agent = UA) {
  const name = agent.split('/')[0].toLowerCase();
  const groups: { agents: string[]; rules: [boolean, string][] }[] = [];
  let open = false;
  for (const raw of txt.split(/\r?\n/)) {
    const m = raw.replace(/#.*/, '').match(/^\s*([\w-]+)\s*:\s*(.*?)\s*$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    if (key === 'user-agent') {
      if (!open) groups.push({ agents: [], rules: [] });
      groups.at(-1)!.agents.push(m[2].toLowerCase());
      open = true;
    } else if (key === 'allow' || key === 'disallow') {
      open = false;
      if (m[2]) groups.at(-1)?.rules.push([key === 'allow', m[2]]);
    }
  }
  const mine = groups.filter((g) => g.agents.includes(name));
  const rules = (mine.length ? mine : groups.filter((g) => g.agents.includes('*'))).flatMap((g) => g.rules);
  let best: [boolean, number] = [true, -1];
  for (const [ok, rule] of rules) {
    const re = new RegExp('^' + rule.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\$(?!$)/g, '\\$'));
    if (re.test(path) && (rule.length > best[1] || (rule.length === best[1] && ok))) best = [ok, rule.length];
  }
  return best[0];
}

async function robotsOf(origin: string) {
  const res = await fetch(origin + '/robots.txt', { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(15000) });
  if (res.status >= 500) throw new BlockedByRobots(`${origin} robots.txt ${res.status}`);
  return res.ok ? res.text() : '';
}

/** 하루 동안 기억해요. 못 읽은 것은 기억하지 않고 다음에 다시 읽어요. */
function robotsFor(origin: string) {
  const old = robots.get(origin);
  if (old && Date.now() - old.at < 24 * 3600_000) return old.txt;
  const txt = robotsOf(origin);
  robots.set(origin, { at: Date.now(), txt });
  txt.catch(() => robots.delete(origin));
  return txt;
}

export async function politeFetch(url: string, init: RequestInit = {}, gap = GAP) {
  const u = new URL(url);
  if (!allowed(await robotsFor(u.origin), u.pathname + u.search)) throw new BlockedByRobots(`robots.txt가 막은 주소: ${u.origin}${u.pathname}`);
  const at = Math.max(Date.now(), next.get(u.origin) ?? 0);
  next.set(u.origin, at + gap);
  const rest = (ms: number) => new Promise((r) => setTimeout(r, ms));
  await rest(at - Date.now());
  const ask = () => fetch(url, { ...init, headers: { 'user-agent': UA, ...init.headers }, signal: AbortSignal.timeout(20000) });
  // 연결이 잠깐 끊긴 때는 한 번만 다시 물어요. 안 그러면 한 번 끊겼다고 그 판매처를 통째로 못 모아요.
  let res = await ask().catch(() => rest(gap).then(ask));
  // 얼마나 쉴지 초로 알려 주는 곳도 있고, 언제부터 다시 되는지 시각으로 알려 주는 곳도 있어요.
  const told = Number(res.headers.get('retry-after')) || Number(res.headers.get('x-ratelimit-reset')) - Date.now() / 1000, wait = told > 0 ? told : 60;
  // 너무 자주 물었다는 답(429)이면 사이트가 말한 만큼, 말이 없으면 1분 쉬고 한 번만 다시 물어요.
  if (res.status === 429 && wait <= 120) { await rest(wait * 1000); res = await ask(); }
  if (!res.ok) throw new Error(`${u.host} ${res.status}`);
  return res;
}
