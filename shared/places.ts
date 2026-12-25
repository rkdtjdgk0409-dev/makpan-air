export interface Place { code: string; city: string; name: string; region: string; also?: string }

export const ORIGINS: Place[] = [
  { code: 'SEL', city: '서울', name: '인천+김포', region: '국내' },
  { code: 'ICN', city: '인천', name: '인천국제공항', region: '국내' },
  { code: 'GMP', city: '김포', name: '김포국제공항', region: '국내' },
  { code: 'PUS', city: '부산', name: '김해국제공항', region: '국내' },
  { code: 'TAE', city: '대구', name: '대구국제공항', region: '국내' },
  { code: 'CJJ', city: '청주', name: '청주국제공항', region: '국내' },
  { code: 'MWX', city: '무안', name: '무안국제공항', region: '국내' },
  { code: 'CJU', city: '제주', name: '제주국제공항', region: '국내' },
];

/** 나라별로 묶은 'CODE|도시|공항|다르게 부르는 이름'. 나라와 다른 이름은 도시를 찾을 때만 써요. */
const d = (region: string, countries: Record<string, string[]>): Place[] => Object.entries(countries).flatMap(([country, rows]) =>
  rows.map((r) => { const [code, city, name, alias = ''] = r.split('|'); return { code, city, name, region, also: `${country} ${alias}` }; }));

/** 국제선 없이 국내선만 다녀서, 출발지를 고를 때 따로 모아 보여 줄 공항 */
export const DOMESTIC_ONLY = d('국내', {
  한국: ['KWJ|광주|광주공항', 'RSU|여수|여수공항|순천', 'USN|울산|울산공항', 'KPO|포항|포항경주공항|경주', 'HIN|진주|사천공항|사천', 'KUV|군산|군산공항|전주', 'WJU|원주|원주공항', 'YNY|양양|양양국제공항|속초 강릉'],
});

export const DESTINATIONS: Place[] = [
  ...d('국내', { 한국: ['CJU|제주|제주국제공항|제주도', 'GMP|김포|김포국제공항|서울', 'PUS|부산|김해국제공항', 'CJJ|청주|청주국제공항', 'TAE|대구|대구국제공항'] }), ...DOMESTIC_ONLY,
  ...d('일본', {
    일본: ['NRT|도쿄|나리타국제공항|동경', 'HND|도쿄|하네다공항', 'KIX|오사카|간사이국제공항|교토', 'FUK|후쿠오카|후쿠오카공항', 'CTS|삿포로|신치토세공항|홋카이도 북해도', 'OKA|오키나와|나하공항', 'NGO|나고야|주부국제공항', 'FSZ|시즈오카|시즈오카공항|후지산', 'TAK|다카마쓰|다카마쓰공항|다카마츠', 'MYJ|마쓰야마|마쓰야마공항|마츠야마', 'KMJ|구마모토|구마모토공항', 'KOJ|가고시마|가고시마공항', 'NGS|나가사키|나가사키공항', 'HSG|사가|사가공항', 'HIJ|히로시마|히로시마공항', 'KKJ|기타큐슈|기타큐슈공항', 'KMI|미야자키|미야자키공항', 'OIT|오이타|오이타공항|벳푸 유후인', 'HKD|하코다테|하코다테공항', 'YGJ|요나고|요나고공항|돗토리', 'TKS|도쿠시마|도쿠시마공항', 'SHI|미야코지마|시모지시마공항', 'UKB|고베|고베공항', 'SDJ|센다이|센다이국제공항', 'OBO|오비히로|도카치오비히로공항|홋카이도'],
  }),
  ...d('동남아', {
    베트남: ['DAD|다낭|다낭국제공항|호이안', 'CXR|나트랑|깜라인국제공항|나짱', 'PQC|푸꾸옥|푸꾸옥국제공항|푸꿕', 'HAN|하노이|노이바이국제공항|하롱베이', 'SGN|호찌민|떤선녓국제공항|호치민', 'HPH|하이퐁|깟비국제공항'],
    태국: ['BKK|방콕|수완나품공항|파타야', 'DMK|방콕|돈므앙공항', 'CNX|치앙마이|치앙마이국제공항', 'HKT|푸껫|푸껫국제공항|푸켓'],
    필리핀: ['CEB|세부|막탄세부국제공항', 'TAG|보홀|팡라오국제공항', 'KLO|보라카이|칼리보국제공항', 'CRK|클라크|클라크국제공항|앙헬레스', 'MNL|마닐라|니노이아키노국제공항'],
    말레이시아: ['BKI|코타키나발루|코타키나발루국제공항', 'KUL|쿠알라룸푸르|쿠알라룸푸르국제공항'],
    싱가포르: ['SIN|싱가포르|창이공항'],
    인도네시아: ['DPS|발리|응우라라이국제공항|덴파사르', 'CGK|자카르타|수카르노하타국제공항', 'BTH|바탐|항나딤국제공항', 'MDC|마나도|삼라툴랑이국제공항'],
    라오스: ['VTE|비엔티안|왓따이국제공항|방비엥'],
    캄보디아: ['SAI|시엠레아프|시엠레아프앙코르국제공항|씨엠립 앙코르와트', 'KTI|프놈펜|테초국제공항'],
    브루나이: ['BWN|브루나이|브루나이국제공항'],
  }),
  ...d('중국·대만', {
    중국: ['PVG|상하이|푸둥국제공항|상해', 'SHA|상하이|훙차오국제공항', 'TAO|칭다오|자오둥국제공항|청도', 'PEK|베이징|서우두국제공항|북경', 'PKX|베이징|다싱국제공항', 'HKG|홍콩|홍콩국제공항', 'MFM|마카오|마카오국제공항', 'YNJ|옌지|차오양촨국제공항|연길 백두산', 'HRB|하얼빈|타이핑국제공항', 'JMU|자무쓰|둥자오공항', 'CAN|광저우|바이윈국제공항', 'HGH|항저우|샤오산국제공항|항주', 'XMN|샤먼|가오치국제공항|하문', 'WEH|웨이하이|다수이보국제공항|위해', 'YNT|옌타이|펑라이국제공항|연태', 'KWL|구이린|량장국제공항|계림', 'DYG|장자제|허화국제공항|장가계', 'NKG|난징|루커우국제공항|남경', 'DLC|다롄|저우수이쯔국제공항|대련', 'SZX|선전|바오안국제공항|심천', 'CKG|충칭|장베이국제공항|중경'],
    대만: ['TPE|타이베이|타오위안국제공항|타이페이', 'TSA|타이베이|쑹산공항', 'KHH|가오슝|가오슝국제공항|까오슝', 'RMQ|타이중|타이중국제공항'],
  }),
  ...d('유럽', {
    프랑스: ['CDG|파리|샤를드골공항'], 영국: ['LHR|런던|히스로공항'],
    이탈리아: ['FCO|로마|피우미치노공항', 'MXP|밀라노|말펜사공항'], 스페인: ['BCN|바르셀로나|엘프라트공항', 'MAD|마드리드|바라하스공항'],
    체코: ['PRG|프라하|바츨라프하벨공항'], 튀르키예: ['IST|이스탄불|이스탄불공항|터키', 'SAW|이스탄불|사비하괵첸국제공항'],
    독일: ['FRA|프랑크푸르트|프랑크푸르트공항', 'MUC|뮌헨|뮌헨공항'], 네덜란드: ['AMS|암스테르담|스키폴공항'], 스위스: ['ZRH|취리히|취리히공항|인터라켄'],
    오스트리아: ['VIE|빈|빈국제공항|비엔나'], 헝가리: ['BUD|부다페스트|페렌츠리스트공항'], 폴란드: ['WAW|바르샤바|쇼팽공항'], 덴마크: ['CPH|코펜하겐|코펜하겐공항'], 핀란드: ['HEL|헬싱키|헬싱키반타공항'], 포르투갈: ['LIS|리스본|움베르투델가두공항'],
  }),
  ...d('북미', {
    미국: ['LAX|로스앤젤레스|로스앤젤레스국제공항|LA 엘에이', 'JFK|뉴욕|존F케네디국제공항', 'EWR|뉴욕|뉴어크리버티국제공항', 'HNL|호놀룰루|대니얼K이노우에국제공항|하와이', 'SFO|샌프란시스코|샌프란시스코국제공항', 'LAS|라스베이거스|해리리드국제공항|라스베가스', 'SEA|시애틀|시애틀타코마국제공항', 'ORD|시카고|오헤어국제공항', 'IAD|워싱턴|덜레스국제공항', 'BOS|보스턴|로건국제공항', 'ATL|애틀랜타|하츠필드잭슨국제공항|아틀란타', 'DFW|댈러스|댈러스포트워스국제공항|달라스'],
    캐나다: ['YVR|밴쿠버|밴쿠버국제공항|벤쿠버', 'YYZ|토론토|피어슨국제공항', 'YYC|캘거리|캘거리국제공항|밴프'],
    멕시코: ['CUN|칸쿤|칸쿤국제공항', 'MEX|멕시코시티|베니토후아레스국제공항'],
  }),
  ...d('남미', {
    브라질: ['GRU|상파울루|과룰류스국제공항', 'GIG|리우데자네이루|갈레앙국제공항'], 페루: ['LIM|리마|호르헤차베스국제공항', 'CUZ|쿠스코|벨라스코아스테테국제공항|마추픽추'],
    아르헨티나: ['EZE|부에노스아이레스|에세이사국제공항'], 칠레: ['SCL|산티아고|아르투로메리노베니테스국제공항'],
    볼리비아: ['LPB|라파스|엘알토국제공항|우유니'], 콜롬비아: ['BOG|보고타|엘도라도국제공항'],
  }),
  ...d('그 외 지역', {
    미국령: ['GUM|괌|괌국제공항', 'SPN|사이판|사이판국제공항|싸이판'], 호주: ['SYD|시드니|킹스포드스미스국제공항', 'MEL|멜버른|멜버른공항', 'BNE|브리즈번|브리즈번공항|골드코스트'],
    몽골: ['UBN|울란바토르|칭기즈칸국제공항'], 카자흐스탄: ['ALA|알마티|알마티국제공항'], 뉴질랜드: ['AKL|오클랜드|오클랜드국제공항'], 우즈베키스탄: ['TAS|타슈켄트|타슈켄트국제공항'], 이집트: ['CAI|카이로|카이로국제공항'],
  }),
];

/** 도착지를 고를 때 지역마다 먼저 보여 줄, 많이 가는 도시. 고른 근거는 README에 있어요. */
export const POPULAR: Record<string, string[]> = {
  국내: ['제주', '김포', '부산'],
  일본: ['도쿄', '오사카', '후쿠오카', '삿포로', '오키나와', '나고야'],
  동남아: ['다낭', '방콕', '나트랑', '싱가포르', '세부', '푸꾸옥'],
  '중국·대만': ['상하이', '칭다오', '베이징', '홍콩', '타이베이', '마카오'],
  유럽: ['파리', '런던', '로마', '바르셀로나', '프라하', '이스탄불'],
  북미: ['로스앤젤레스', '뉴욕', '호놀룰루', '샌프란시스코', '라스베이거스', '밴쿠버'],
  남미: ['상파울루', '리마', '부에노스아이레스'],
  '그 외 지역': ['괌', '사이판', '시드니'],
};
/** 오래 머무는 먼 지역 */
export const FAR = ['유럽', '북미', '남미'];

const byCode = new Map([...ORIGINS, ...DESTINATIONS].map((p) => [p.code, p]));
export const place = (code: string) => byCode.get(code);
export const isKorea = (code: string) => byCode.get(code)?.region === '국내';
export const cityOf = (code: string) => byCode.get(code)?.city ?? code;

/** 공항이 둘인 도쿄, 방콕, 타이베이도 하나로 묶은 도시 목록. 첫 공항 코드가 스티커 그림 이름이에요. */
export interface City { city: string; region: string; codes: string[]; names: string[]; /** 찾을 때 견줄 말 */ words: string }
export const CITIES = [...DESTINATIONS.reduce((m, p) => {
  const c = m.get(p.city) ?? { city: p.city, region: p.region, codes: [], names: [], words: '' };
  c.codes.push(p.code); c.names.push(p.name);
  // '중국·대만'은 넣지 않아야 '대만'을 찾을 때 중국 도시가 섞이지 않아요.
  c.words += [p.city, p.code, p.name, p.also, p.region.includes('·') ? '' : p.region, ''].join(' ').toLowerCase();
  return m.set(p.city, c);
}, new Map<string, City>()).values()];

/** 김포에서 제주 말고도 국내선이 다니는 도시 */
const FROM_GIMPO = ['부산', '광주', '여수', '울산', '진주'];
/** 국내선은 제주나 김포를 오가는 노선뿐이에요. */
const flies = (from: string, city: string) => from === 'CJU' ? city !== '제주'
  : city === '제주' || (from === 'SEL' || from === 'GMP' ? FROM_GIMPO.includes(city) : city === '김포' && FROM_GIMPO.includes(cityOf(from)));
/** 고를 수 있는 도시. 국내는 떠나는 곳에서 비행기가 다니는 도시만 남겨요. */
export const citiesIn = (region: string, from: string) =>
  CITIES.filter((c) => c.region === region && (region !== '국내' || !from || flies(from, c.city))).map((c) => c.city);

/** 도착지 조건이 도시 하나면 그 이름, 지역이나 어디든지면 undefined */
export function cityIn(to: string) {
  if (!to || to.startsWith('region:')) return;
  return to.startsWith('city:') ? to.slice(5) : cityOf(to);
}
export const toLabel = (to: string) => cityIn(to) ?? (to ? to.slice(7) + ' 어디든지' : '어디든지');
export const fromLabel = (from: string) => (from ? cityOf(from) : '전체 출발지');
