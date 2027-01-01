import type { MouseEvent } from 'react';

/** 토스 앱 안에서는 토스 SDK를, 일반 브라우저에서는 브라우저 기능을 써요. */
const sdk = 'ReactNativeWebView' in globalThis ? () => import('@apps-in-toss/web-framework') : undefined;

type Params = Record<string, string | number | boolean | undefined>;
/** 이번에 어디서 들어왔는지(arrived). 그 뒤의 기록마다 함께 담아서, 들어온 길마다 표를 본 사람과 파는 곳까지 간 사람을 셀 수 있어요. */
let came: Params = {};
/** 지금 보는 검색의 번호와 들어온 화면. 어떤 조건이 판매처까지 이어졌는지 봐요. */
let visit = { search_id: '', entry: '' };
export const entering = (entry: string) => { visit = { search_id: Math.random().toString(36).slice(2, 10), entry }; };
/** 쓰임새를 남겨요. 토스 앱 안에서만 남고 토스 콘솔에서 봐요. 누구인지 알 수 있는 것은 담지 않아요. */
export const track = (log_name: string, params: Params = {}, how: 'click' | 'impression' = 'click') => {
  sdk?.().then(({ Analytics }) => Analytics[how]({ log_name, ...came, ...visit, ...params })).catch(() => {});
};
const told = new Set<string>();
/** 이번에 연 동안 같은 것(key)은 한 번만 남겨요. 같은 표를 여러 번 열어도 한 번 본 것이에요. */
export function trackOnce(key: string, ...a: Parameters<typeof track>) {
  if (told.has(key)) return;
  told.add(key);
  track(...a);
}

/** 토스가 알려 주는 들어온 길(referrer). 값의 뜻: https://developers-apps-in-toss.toss.im/documentation/common/growth/analytics/referrer */
const ROUTES: [RegExp, string][] = [
  [/^(search|external_search)$/, '검색'], [/_via_intelli|^home_intelligence$|ads$/, '광고'], [/airdrop|^all_tab_reco/, '추천'], [/^all_tab_recent|^shortcut$/, '다시 찾아옴'],
  [/^(miniapphome|gamehome|store|all_tab|minihome_appsintoss)$/, '미니앱 홈'], [/^(external_share|contacts_module)$/, '공유'], [/^external_/, '외부 링크'], [/^(push|inbox)$/, '알림'],
];
export const routeOf = (ref = '') => (ref ? ROUTES.find(([re]) => re.test(ref))?.[1] ?? '기타' : '미확인');
/** 지금 주소의 들어온 길. 토스가 주소에 옮겨 주지 않았으면 처음 연 링크(first)에서 찾아요. */
export function refOf(search: string, first = '') {
  const get = (url: string) => new URLSearchParams(url.split('?')[1]).get('referrer') ?? '';
  return (get(search) || get(first)).replace(/[^\w-]/g, '').slice(0, 40);
}
/** 들어온 사람을 한 번 세요. day는 처음 온 날부터 며칠째인지, first는 처음 온 사람인지예요. */
export function arrived(referrer: string, day: number | string, first: boolean) {
  came = { referrer: referrer || '미확인', route: routeOf(referrer), day, first: first ? 'Y' : 'N', ver: __VER__ };
  track('visit', {}, 'impression');
}

/** 토스 안에서는 토스가 바깥 브라우저를 열게 해요. 링크를 담은 상자에 달아도 돼요. */
export async function openOutside(e: MouseEvent<HTMLElement>) {
  const url = (e.target as Element).closest('a')?.href;
  if (!sdk || !url) return;
  e.preventDefault();
  try {
    await (await sdk()).Device.openURL(url);
  } catch {
    window.location.href = url;
  }
}

/** 저장소를 못 쓰는 곳에서는 화면이 열려 있는 동안만 기억해요. */
const memory = new Map<string, string>();
export async function read(key: string) {
  try {
    return (sdk ? await (await sdk()).Storage.getItem(key) : localStorage.getItem(key)) ?? memory.get(key);
  } catch { return memory.get(key); }
}
export async function write(key: string, value: string) {
  memory.set(key, value);
  try {
    if (sdk) await (await sdk()).Storage.setItem(key, value); else localStorage.setItem(key, value);
  } catch { /* memory에 남아 있어요 */ }
}

const LINK = /[?&](deal|compare|start|when|open)=/;
/** 공유받은 링크로 열었는데 토스가 조건을 주소에 옮겨 주지 않았으면, 처음 연 링크에서 가져와요. 들어온 길을 돌려줘요. */
export async function adoptLink() {
  const first = sdk ? (await sdk()).Environment.initialURL : '', ref = refOf(location.search, first), params = `?${first.split('?')[1]}`;
  if (!LINK.test(location.search) && LINK.test(params)) history.replaceState(null, '', params);
  return ref;
}

/** 이 앱의 화면(params)을 여는 링크. 토스 밖에서는 url이에요. */
export async function appLink(url: string, params = '') {
  if (!sdk) return url;
  const { Share } = await sdk();
  // 토스에서 열린 주소는 맨 앞이 앱 이름이에요(앱이름.apps.tossmini.com).
  return Share.createLink({ path: `intoss://${location.hostname.split('.')[0]}${params}` });
}

/** PNG(data: 주소)를 휴대폰에 저장해요. 화면에 보여 줄 결과를 돌려줘요. */
export async function saveImage(png: string, fileName: string) {
  try {
    if (sdk) {
      const { File } = await sdk();
      if (!File.saveBase64.isSupported()) return '토스 앱을 업데이트하면 저장할 수 있어요';
      await File.saveBase64({ data: png.split(',')[1], fileName, mimeType: 'image/png' });
    } else {
      Object.assign(document.createElement('a'), { href: png, download: fileName }).click();
    }
    return '저장했어요';
  } catch { return '저장하지 못했어요'; }
}

export interface Message { text: string; url: string }
let ask = (_: Message) => {};
/** 토스 밖에서 보낼 것이 생기면 공유 창을 띄울 곳(App) */
export const onSend = (f: typeof ask) => { ask = f; return () => { ask = () => {}; }; };
/** 글과 링크를 보내요. 토스에서는 휴대폰의 공유 창에 이 앱의 같은 화면(params)을 여는 링크를, 밖에서는 우리 공유 창에 url을 담아요. 못 보냈을 때만 그 까닭을 돌려줘요. */
export async function send(text: string, params: string, url: string) {
  if (sdk) {
    try {
      const { Share } = await sdk();
      const link = await appLink(url, params);
      return await Share.sendMessage({ message: `${text}\n${link}` });
    } catch { return '보내지 못했어요'; }
  }
  ask({ text, url });
}
