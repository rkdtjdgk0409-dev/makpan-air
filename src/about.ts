import { CITY_PAGES, cityPath, FROM_PAGES, fromPath } from '../shared/cities.ts';

/** 첫 화면 아래의 설명 글. 웹사이트는 화면이 그려지기 전의 첫 HTML에도 같은 글을 담아서(vite.config.ts), 검색 엔진이 자바스크립트 없이 읽어요. */
interface Part { title: string; text: string[]; list?: string[] }

/** 웹사이트에만 나오는 소개. 토스 안에서는 토스가 앱을 소개해 줘요. */
export const INTRO: Part = {
  title: '막판항공권은 이런 곳이에요',
  text: [
    '하나투어, 노랑풍선, 온라인투어, 땡처리닷컴에 나온 땡처리 항공권을 한곳에 모아 보여 줘요. 제주항공, 제주닷컴, 마이리얼트립, Kiwi.com의 일반 항공권은 따로 세어서, 지금 조건에 땡처리가 없어도 갈 수 있는 곳을 알 수 있어요.',
    '출발 공항과 인원, 쓸 수 있는 연차를 고르고 1인 예산을 정하면 그 돈으로 다녀올 수 있는 도시가 나와요. 도시를 눌러도 조건은 그대로 이어지고, 표마다 모두의 합계와 연차, 집에 도착하는 시각, 언제 확인한 가격인지 적어 둬요.',
    '표 두세 개를 담으면 비행 시각에 맞는 숙소까지 더한 값으로 견주고, 링크를 보내면 함께 갈 사람이 좋은 일정을 골라 답장할 수 있어요. 조건을 저장해 두면 다음에 왔을 때 새로 나온 표와 값이 내린 표, 사라진 표를 알려 줘요. 오사카, 후쿠오카, 도쿄, 다낭, 방콕, 타이베이 같은 해외 도시와 제주 등 국내선을 찾아 보세요.',
  ],
};

export const TERMS: Part = {
  title: '싼 이유와 조건',
  text: ['땡처리 표는 여행사가 단체로 미리 잡아 둔 좌석이거나, 출발이 가까워졌는데 남은 좌석이에요. 일반 항공권으로 적힌 표는 누구에게나 파는 보통 표 중에서 싼 것이에요.'],
  list: [
    '표를 열면 마이리얼트립과 Kiwi.com, 제주항공에서 본 같은 날짜의 참고가도 나와요. 항공편과 부치는 짐, 결제 카드가 다를 수 있어서 얼마나 싼지는 적지 않아요.',
    '출발 미확정 표는 인원이 모여야 떠나요. 출발이 확정된 뒤에 결제해요.',
    '환불이나 일정 변경이 안 되는 표가 많아요.',
    '~가 붙은 가격은 최저가라서, 고른 날짜에 따라 더 비쌀 수 있어요.',
    '연차는 주말과 공휴일을 빼고 세요. 밤 9시 뒤에 떠나는 날과 새벽 6시 전에 돌아오는 날도 빼요.',
    '예약과 결제는 표를 파는 곳에서 해요. 숙소는 마이리얼트립에서 따로 예약해요.',
  ],
};

const html = ({ title, text, list = [] }: Part) =>
  `<section class="part note"><h2>${title}</h2>${text.map((t) => `<p>${t}</p>`).join('')}${list.length ? `<ul>${list.map((t) => `<li>${t}</li>`).join('')}</ul>` : ''}</section>`;

/** 다른 검색 페이지로 가는 링크. 첫 화면과 검색 페이지가 같이 쓰고, 지금 페이지(except)는 빼요. */
export const cityLinks = (except = '') =>
  `<ul class="cities">${[...FROM_PAGES.map(([s, , name]) => [fromPath(s), name]), ...CITY_PAGES.map(([s, c]) => [cityPath(s), `${c} 항공권`])].filter(([path]) => path !== except).map(([path, name]) => `<li><a href="${path}">${name}</a></li>`).join('')}</ul>`;

/** 앱이 그려지면 통째로 바뀌는 첫 HTML. 불러오는 동안의 첫 화면과 같은 모양이에요. */
export const FIRST_HTML = `<header class="appbar"><div><b>막판항공권</b></div></header><main class="home"><div class="hero"><h1>여행사 땡처리 항공권<br>가격 비교</h1><p class="lead">예산을 정하면 다녀올 수 있는 도시가 나와요.</p><div class="wall">${'<div class="ghost round"></div>'.repeat(6)}</div></div>${html(INTRO)}<section class="part note"><h2>도시별 땡처리 항공권</h2>${cityLinks()}</section>${html(TERMS)}</main>`;
