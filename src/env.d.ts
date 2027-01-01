/** 올려 둔 웹사이트 주소(vite.config.ts의 SITE). */
declare const __SITE__: string;
/** 카카오톡 공유에 쓰는 JavaScript 키. 없으면 빈 글자예요. */
declare const __KAKAO__: string;

/** 구글 지도가 부르는 이름(src/google.ts) */
interface Window { gm_authFailure?: () => void; onGoogleMaps?: () => void }
