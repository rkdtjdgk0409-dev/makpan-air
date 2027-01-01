import { addDays, diffDays, todayKST } from '../shared/dates.ts';
import { partyCode } from '../shared/party.ts';
import { place } from '../shared/places.ts';
import { findParty } from '../server/flights.ts';
import { findStays, whereIs } from '../server/stays.ts';

// 숙소 창구. 판매처의 검색 도구는 브라우저에서 바로 물을 수 없어서, 앱과 웹사이트가 여기에 대신 물어요.
// /DAD/2027-01-05/2027-01-08/2 는 그 도시와 날짜에 두 명이 객실 하나에 묵을 숙소, 끝이 /2-1 이면 어른 둘과 아이 하나, /3665737 은 그 숙소의 자리예요.
// 인원이 없으면 두 명으로 봐요. 주소에 인원을 넣기 전에 만든 토스 앱이 그렇게 물어요.
// /fly/kiwi/PUS/TPE/2027-01-07/2027-01-10/2-1-1 은 그 날짜의 항공권을 어른 둘, 아이 하나, 유아 하나로 다시 찾은 것이에요(shared/party.ts).
const DAY = 24 * 3600;
const FLY = /^\/fly\/(myrealtrip|kiwi)\/([A-Z]{3})\/([A-Z]{3})\/(\d{4}-\d\d-\d\d)\/(\d{4}-\d\d-\d\d)\/([1-9](?:-\d(?:-[1-9])?)?)$/;
/** 다시 물을 항공권. 아는 노선과 그럴듯한 날짜, 한 번에 예약할 수 있는 인원만 대신 물어요. */
function flight(pathname: string, today: string) {
  const [, source, from, to, depart, ret, party = ''] = FLY.exec(pathname) ?? [], [adult, child = 0, infant = 0] = party.split('-').map(Number), q = { adult, child, infant };
  const ok = source && place(from) && place(to) && from !== to && depart >= today && depart <= addDays(today, 365) && ret >= depart && diffDays(depart, ret) <= 90 && adult + child <= 9 && infant <= adult && partyCode(q) === party;
  return ok ? () => findParty(source, from, to, depart, ret, q) : undefined;
}
/** 같은 것을 물으면 Cloudflare가 기억해 둔 답을 줘요(wrangler.jsonc의 cache). 토스 앱은 주소가 달라서 어디서나 읽게 해요. */
const reply = (data: unknown, status: number, cache: string) => Response.json(data, { status, headers: { 'access-control-allow-origin': '*', 'cache-control': cache } });

export default {
  async fetch(req: Request, _env: unknown, ctx: { waitUntil(work: Promise<unknown>): void }) {
    const { pathname } = new URL(req.url), gid = /^\/(\d{1,12})$/.exec(pathname)?.[1], [, code, from, to, adult = 2, child = 0] = /^\/([A-Z]{3})\/(\d{4}-\d\d-\d\d)\/(\d{4}-\d\d-\d\d)(?:\/([1-9])(?:-([1-8]))?)?$/.exec(pathname) ?? [];
    const today = todayKST(), nights = code ? diffDays(from, to) : 0, fly = flight(pathname, today);
    // 아는 도시와 그럴듯한 날짜만 대신 물어요.
    if (!gid && !fly && !(place(code) && from >= today && from <= addDays(today, 365) && nights >= 1 && nights <= 30)) return reply({ error: '도시나 날짜가 맞지 않아요' }, 400, `public, max-age=${DAY}`);
    const answer = fly ? fly() : gid ? whereIs(+gid) : findStays(code, from, to, +adult, +child);
    // 물은 사람이 화면을 닫아도 끝까지 물어요. 도중에 끊기면 함께 읽던 robots.txt를 기다리는 다음 사람까지 멈춰요.
    ctx.waitUntil(answer.catch(() => {}));
    try {
      const data = await answer;
      // 숙소의 자리는 바뀌지 않고, 가격은 한나절 안에서는 크게 바뀌지 않아요. 때가 지난 값은 일단 보여 주고 뒤에서 새로 물어요. 항공권과, 일부만 담은 답은 10분 뒤에 다시 물어요.
      return reply(data, 200, gid ? `public, max-age=${30 * DAY}` : fly || 'part' in data ? 'public, max-age=600' : `public, max-age=${DAY / 4}, stale-while-revalidate=${DAY / 2}`);
    } catch (e) {
      return reply({ error: String(e) }, 503, 'no-store');
    }
  },
};
