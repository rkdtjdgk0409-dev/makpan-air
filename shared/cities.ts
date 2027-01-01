/** 검색에 낼 도시별 페이지(/flights/<주소>). 땡처리 표가 많은 해외 도시와 제주를 골랐어요. 주소는 한 번 낸 뒤에는 바꾸지 않아요. */
export const CITY_PAGES: [slug: string, city: string][] = [
  ['osaka', '오사카'], ['fukuoka', '후쿠오카'], ['tokyo', '도쿄'], ['sapporo', '삿포로'], ['okinawa', '오키나와'], ['nagoya', '나고야'], ['kumamoto', '구마모토'],
  ['danang', '다낭'], ['nhatrang', '나트랑'], ['phuquoc', '푸꾸옥'], ['hanoi', '하노이'], ['hochiminh', '호찌민'], ['bangkok', '방콕'], ['chiangmai', '치앙마이'],
  ['cebu', '세부'], ['bohol', '보홀'], ['boracay', '보라카이'], ['clark', '클라크'], ['singapore', '싱가포르'], ['kotakinabalu', '코타키나발루'], ['bali', '발리'], ['vientiane', '비엔티안'],
  ['taipei', '타이베이'], ['taichung', '타이중'], ['kaohsiung', '가오슝'], ['hongkong', '홍콩'], ['macau', '마카오'], ['shanghai', '상하이'],
  ['guam', '괌'], ['jeju', '제주'],
];
export const cityPath = (slug: string) => `/flights/${slug}`;

/** 출발지마다 연차 하루로 다녀올 수 있는 해외 표를 모은 페이지(/from/<주소>). 표가 많은 곳부터 하나씩 늘려요. 주소는 한 번 낸 뒤에는 바꾸지 않아요. */
export const FROM_PAGES: [slug: string, code: string, name: string][] = [['busan', 'PUS', '부산 출발 연차 하루']];
export const fromPath = (slug: string) => `/from/${slug}`;
