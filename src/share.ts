/** 글과 링크를 받아 주는 곳들. 주소만 열면 그 앱의 보내는 화면이 나와요. */
export const places = (text: string, url: string) => {
  const [t, u] = [text, url].map(encodeURIComponent);
  return [
    { id: 'sms', name: '문자', href: `sms:?&body=${encodeURIComponent(`${text}\n${url}`)}` },
    { id: 'telegram', name: '텔레그램', href: `https://t.me/share/url?url=${u}&text=${t}` },
    { id: 'facebook', name: '페이스북', href: `https://www.facebook.com/sharer/sharer.php?u=${u}` },
  ] as const;
};

/** 카카오톡으로 보낼 카드. 첫 줄이 제목이고, 누르면 url이 열려요. */
export function kakaoCard(text: string, url: string, site: string) {
  const [title, ...rest] = text.split('\n'), link = { webUrl: url, mobileWebUrl: url };
  return { objectType: 'feed', content: { title, description: rest.join('\n'), imageUrl: `${site}og.png`, link }, buttons: [{ title: '막판항공권에서 보기', link }] };
}

interface Kakao { init(key: string): void; isInitialized(): boolean; Share: { sendDefault(card: ReturnType<typeof kakaoCard>): void } }
declare global { interface Window { Kakao?: Kakao } }

let asked: Promise<void> | undefined;
/** 카카오톡 공유 프로그램을 받아요. 누른 다음에 받으면 브라우저가 새 창을 막을 수 있어서, 공유 창을 열 때 미리 받아요. */
export const loadKakao = () => asked ??= new Promise<void>((done, stop) => {
  document.head.append(Object.assign(document.createElement('script'), {
    src: 'https://t1.kakaocdn.net/kakao_js_sdk/2.8.4/kakao.min.js', integrity: 'sha384-BGX7Wb16GmRFagri4bLJV2DgipVZaU2AI812GZtHtHzzDQJnfHasDXN5houxv45w', crossOrigin: 'anonymous', onload: () => done(), onerror: stop,
  }));
}).catch((e) => { asked = undefined; throw e; });
/** 카카오톡의 친구 고르는 화면을 열어요. 열지 못하면 false예요. */
export function toKakao(key: string, card: ReturnType<typeof kakaoCard>) {
  try {
    const k = window.Kakao!;
    if (!k.isInitialized()) k.init(key);
    k.Share.sendDefault(card);
    return true;
  } catch { return false; }
}
