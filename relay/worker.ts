import { addDays, diffDays, todayKST } from '../shared/dates.ts';
import { place } from '../shared/places.ts';
import { findStays, whereIs } from '../server/stays.ts';

// 숙소 창구. 마이리얼트립의 검색 도구는 브라우저에서 바로 물을 수 없어서, 앱과 웹사이트가 표를 열 때 여기에 대신 물어요.
// /DAD/2027-01-05/2027-01-08 은 그 도시와 날짜의 숙소, /3665737 은 그 숙소의 자리예요.
const DAY = 24 * 3600;
/** 같은 것을 물으면 Cloudflare가 기억해 둔 답을 줘요(wrangler.jsonc의 cache). 토스 앱은 주소가 달라서 어디서나 읽게 해요. */
const reply = (data: unknown, status: number, cache: string) => Response.json(data, { status, headers: { 'access-control-allow-origin': '*', 'cache-control': cache } });

export default {
  async fetch(req: Request, _env: unknown, ctx: { waitUntil(work: Promise<unknown>): void }) {
    const { pathname } = new URL(req.url), gid = /^\/(\d{1,12})$/.exec(pathname)?.[1], [, code, from, to] = /^\/([A-Z]{3})\/(\d{4}-\d\d-\d\d)\/(\d{4}-\d\d-\d\d)$/.exec(pathname) ?? [];
    const today = todayKST(), nights = code ? diffDays(from, to) : 0;
    // 아는 도시와 그럴듯한 날짜만 대신 물어요.
    if (!gid && !(place(code) && from >= today && from <= addDays(today, 365) && nights >= 1 && nights <= 30)) return reply({ error: '도시나 날짜가 맞지 않아요' }, 400, `public, max-age=${DAY}`);
    const answer = gid ? whereIs(+gid) : findStays(code, from, to);
    // 물은 사람이 화면을 닫아도 끝까지 물어요. 도중에 끊기면 함께 읽던 robots.txt를 기다리는 다음 사람까지 멈춰요.
    ctx.waitUntil(answer.catch(() => {}));
    try {
      // 숙소의 자리는 바뀌지 않고, 가격은 한나절 안에서는 크게 바뀌지 않아요. 때가 지난 값은 일단 보여 주고 뒤에서 새로 물어요.
      return reply(await answer, 200, gid ? `public, max-age=${30 * DAY}` : `public, max-age=${DAY / 4}, stale-while-revalidate=${DAY / 2}`);
    } catch (e) {
      return reply({ error: String(e) }, 503, 'no-store');
    }
  },
};
