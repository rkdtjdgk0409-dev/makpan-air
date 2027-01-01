import { addDays, diffDays, todayKST } from '../shared/dates.ts';
import { cityOf, isKorea } from '../shared/places.ts';
import type { Found, Room, Where } from '../shared/stays.ts';
import spots from '../relay/spots.json' with { type: 'json' };
import { callTool } from './mcp.ts';

/** 항공권 달력과 같은 검색 도구예요. 1분에 다섯 번까지라고 알려 주지만 서버마다 따로 세서, 실제로는 열다섯 번쯤 받아 줘요. */
const MCP = 'https://mcp-servers.myrealtrip.com/mcp';

/** 마이리얼트립이 다르게 적는 도시. ask는 찾을 때 넣을 말, towns는 숙소에 적힌 도시 가운데 이 도시로 볼 이름, far는 그 안에서도 공항에서 50km가 넘어서 뺄 동네예요. 배나 비행기를 또 타야 하는 섬은 넣지 않아요. */
const TOWNS: Record<string, { ask?: string; towns?: string; far?: string }> = {
  김포: { ask: '서울' }, 제주: { towns: '제주시|서귀포' }, 광주: { ask: '광주광역시', towns: '광주|광주광역시' },
  다카마쓰: { towns: '다카마츠' }, 오키나와: { towns: '나하|온나|자탄|모토부|나고|요미탄|이토만|기노완|도미구스쿠|구니가미|난조|우라소에|우루마|나키진|오키나와' },
  나트랑: { towns: '나트랑|캄람|캄란' }, 호찌민: { towns: '호치민' }, 푸껫: { towns: '푸켓|파통|카론|사 쿠|카말라|초엥 탈레|위칫|마이 카오|라와이|찰롱' },
  세부: { towns: '세부|라푸라푸' }, 보홀: { towns: '팡라오|다우이스|타그빌라란' }, 클라크: { ask: '앙헬레스', towns: '앙헬레스 시티|마발라카트 시티' }, 마닐라: { towns: '마닐라|타기그|마카티|파사이|파라냐케' },
  발리: { towns: '우붓|스미냑|누사두아|캉구|꾸따|사누르|짐바란|쁘짜뚜|투반|케로보칸|웅아산|기안야르|파얀간|뜨갈랄랑|덴파사르|레기안' },
  시엠레아프: { ask: '씨엠립', towns: '씨엠립' }, 브루나이: { towns: '반다르 세리 베가완|제루동' },
  마카오: { towns: '마카오|코타이' }, 옌지: { towns: '옌볜 조선족 자치주', far: '안투 현' }, 하이퐁: { far: '깟 하이' }, 구이린: { far: '양숴|룽성 각족 자치현' }, 장자제: { towns: '장지아지에' }, 타이베이: { towns: '타이베이|신베이' },
  라스베이거스: { towns: '라스베이거스|파라다이스' },
};
/** 객실 하나로 빌리는 숙소. 도미토리와 침대 하나를 파는 곳은 넣지 않아요. */
const HOTEL = /^(호텔|리조트|아파트호텔|콘도|콘도 리조트)$/, HOUSE = /^(펜션|아파트|빌라|프라이빗 독채|료칸|한옥)$/;

interface Listed { gid: number; name: string; description: string; additionalPrice?: string | null; rating: number; reviewCount?: string; tags?: string[] }
const digits = (s = '') => Number(s.replace(/\D/g, ''));

/** 도시가 맞고, 값이 있고, 평점 4, 후기 10개가 넘는 방만 남겨요. 그 가운데 무엇을 보여 줄지는 화면이 골라요(pickStays). */
export function parseStays(list: Listed[], nights: number, city: string): Room[] {
  const { ask = city, towns = ask, far = '' } = TOWNS[city] ?? {}, known = towns.split('|');
  return list.flatMap((s) => {
    // '3.5성급 · 호텔 · 다낭 시티 센터 · 다낭 · 베트남'. 성급과 동네는 없을 때도 있고, 국내 숙소에는 나라가 없고, 싱가포르와 괌은 나라가 곧 도시예요.
    const parts = s.description.split(' · ').map((t) => t.trim()), grade = parts[0].endsWith('성급') ? parts.shift()! : '', [kind, ...where] = parts;
    const night = digits(/세금포함 ([\d,]+)원/.exec(s.additionalPrice ?? '')?.[1]), reviews = digits(s.reviewCount);
    const house = HOUSE.test(kind);
    if (!(house || HOTEL.test(kind)) || !where.slice(-2).some((w) => known.includes(w)) || far.split('|').includes(where[0]) || !night || s.rating < 4 || reviews < 10) return [];
    return [{ gid: s.gid, name: s.name.replace(/^\[.*?\]/, '').trim(), grade, area: [city, towns].includes(where[0]) ? '' : where[0], rating: s.rating, reviews, total: night * nights, free: !!s.tags?.includes('무료취소'), ...(house && { kind }) }];
  });
}

/** 자리를 미리 알아 둔 숙소에는 자리를 붙여요. 물을 수 있는 횟수가 적어서, 자주 추천되는 숙소의 자리는 모아 두고 써요(scripts/sample-stays.ts). */
export const placed = (rooms: Room[], known: Record<string, Where> = spots as unknown as Record<string, Where>) => rooms.map((r) => (known[r.gid] ? { ...r, where: known[r.gid] } : r));

/** 정한 시간 안에 온 답만 받아요. */
const within = <T>(work: Promise<T>, ms: number) => new Promise<T | undefined>((done) => { const t = setTimeout(done, ms); work.then((v) => { clearTimeout(t); done(v); }); });

/** 그 도시에서 그 날짜에 그 인원이 객실 하나에 묵을 수 있는, 많이 찾는 숙소. 검색 도구는 인원을 넣으면 그 인원이 함께 쓰는 가장 싼 객실의 값을 주고, 그런 객실이 없는 곳에는 값을 비워 둬요. */
export async function findStays(code: string, from: string, to: string, adult = 2, child = 0, patience = 3000): Promise<Found> {
  const city = cityOf(code), nights = diffDays(from, to);
  const ask = async (stayTypes: string[]) => {
    // 검색 도구는 안에서 시간이 넘으면 숙소가 수천 곳이라면서 빈 목록을 주고, 같은 것을 또 물으면 그 빈 목록을 다시 줘요. 그래서 수를 줄여 다시 물어요.
    for (const size of [100, 60]) {
      const { stays = [], pagination } = await callTool<{ stays?: Listed[]; pagination?: { totalCount?: number } }>(MCP, 'searchStays', {
        keyword: TOWNS[city]?.ask ?? city, checkIn: from, checkOut: to, adultCount: adult, childCount: child, isDomestic: isKorea(code), size, stayTypes, minReviewRating: 4,
      }, 0);
      if (stays.length || !pagination?.totalCount) return parseStays(stays, nights, city);
    }
    throw new Error(`${city} 숙소 목록이 비어 있어요`);
  };
  // 네 명부터는 한데 묵기 좋은 펜션과 아파트도 찾아요. 함께 물으면 많이 찾는 호텔에 밀려 하나도 안 나와서 따로 물어요.
  const first = ask(['HOTELS', 'RESORTS']), second = adult + child > 3 && ask(['PENSION_PRIVATEHOUSE', 'TRADITIONAL_ACCOMMODATION']).catch(() => undefined), hotels = await first;
  // 너무 자주 물었으면 1분까지 기다려야 해서, 호텔보다 많이 늦으면 호텔만 보여 줘요.
  const houses = second ? await within(second, patience) : [];
  return { at: new Date().toISOString(), rooms: placed([...hotels, ...houses ?? []]), ...(!houses && { part: true }) };
}

interface Detail { location?: { latitude: number; longitude: number; address?: string }; rooms?: { ratePlan?: { checkInTime?: string } }[] }
/** 숙소의 자리와 입실 시각. 주소에 섞인 번호와 나라 이름은 틀린 것이 많아서, 구글 지도에서 찾기 좋게 빼요. */
export async function whereIs(gid: number): Promise<Where> {
  const day = addDays(todayKST(), 30), { location: l, rooms } = await callTool<Detail>(MCP, 'getStayDetail', { gid, checkIn: day, checkOut: addDays(day, 1), adultCount: 2 }, 0);
  if (!l) throw new Error(`${gid} 숙소의 자리를 몰라요`);
  const parts = (l.address ?? '').split(/, */).filter((p, i, all) => p && !/^([A-Z]{3}|[\d-]+|[가-힣]+)$/.test(p) && all.indexOf(p) === i), checkIn = rooms?.[0]?.ratePlan?.checkInTime?.slice(0, 5);
  return { at: [l.latitude, l.longitude], address: parts.join(', '), ...(checkIn && { checkIn }) };
}
