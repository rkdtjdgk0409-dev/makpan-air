/** 첫 화면 아래의 설명 글. 웹사이트는 화면이 그려지기 전의 첫 HTML에도 같은 글을 담아서(vite.config.ts), 검색 엔진이 자바스크립트 없이 읽어요. */
interface Part { title: string; text: string[]; list?: string[] }

/** 웹사이트에만 나오는 소개. 토스 안에서는 토스가 앱을 소개해 줘요. */
export const INTRO: Part = {
  title: '막판항공권은 이런 곳이에요',
  text: [
    '하나투어, 노랑풍선, 온라인투어, 땡처리닷컴에 나온 땡처리 항공권을 한곳에 모아 보여 줘요. 제주항공, 제주닷컴, 마이리얼트립, Kiwi.com의 일반 항공권도 함께 찾아서, 같은 날짜에 어느 쪽이 싼지 비교할 수 있어요.',
    '예산을 정하면 그 돈으로 다녀올 수 있는 도시가 나와요. 출발지와 도착지, 여행 기간, 인원으로 찾을 수도 있어요. 오사카, 후쿠오카, 도쿄, 다낭, 방콕, 타이베이 같은 해외 도시와 제주 등 국내선을 찾아 보세요.',
  ],
};

export const TERMS: Part = {
  title: '싼 이유와 조건',
  text: ['땡처리 표는 여행사가 단체로 미리 잡아 둔 좌석이거나, 출발이 가까워졌는데 남은 좌석이에요. 일반 항공권으로 적힌 표는 누구에게나 파는 보통 표 중에서 싼 것이에요.'],
  list: [
    '‘일반보다 싸요’는 마이리얼트립과 Kiwi.com, 제주항공에서 본 같은 날짜의 최저가와 견준 말이에요. 예약할 때는 달라질 수 있어요.',
    '출발 미확정 표는 인원이 모여야 떠나요. 출발이 확정된 뒤에 결제해요.',
    '환불이나 일정 변경이 안 되는 표가 많아요.',
    '~가 붙은 가격은 최저가라서, 고른 날짜에 따라 더 비쌀 수 있어요.',
    '예약과 결제는 표를 파는 곳에서 해요.',
  ],
};

const html = ({ title, text, list = [] }: Part) =>
  `<section class="part note"><h2>${title}</h2>${text.map((t) => `<p>${t}</p>`).join('')}${list.length ? `<ul>${list.map((t) => `<li>${t}</li>`).join('')}</ul>` : ''}</section>`;

import { cityLinks } from './landing.ts';

/** 앱이 그려지면 통째로 바뀌는 첫 HTML. 불러오는 동안의 첫 화면과 같은 모양이에요. */
export const FIRST_HTML = `<header class="appbar"><b>막판항공권</b></header><main class="home"><div class="hero"><h1>여행사 땡처리 항공권<br>가격 비교</h1><p class="lead">같은 날짜의 일반 항공권과 견줘서 싼 표를 찾아요.</p><div class="wall">${'<div class="ghost round"></div>'.repeat(6)}</div></div>${html(INTRO)}<section class="part note"><h2>도시별 땡처리 항공권</h2>${cityLinks()}</section>${html(TERMS)}</main>`;
