import type { MouseEvent } from 'react';

/** 토스 앱 안에서는 토스 SDK를, 일반 브라우저에서는 브라우저 기능을 써요. */
const sdk = 'ReactNativeWebView' in globalThis ? () => import('@apps-in-toss/web-framework') : undefined;

/** seller를 주면 표를 보러 나간 것으로 기록해요. 콘솔에서 이 이벤트를 전환 지표로 골라요. */
export async function openOutside(e: MouseEvent<HTMLAnchorElement>, seller?: string) {
  if (!sdk) return;
  const url = e.currentTarget.href;
  e.preventDefault();
  try {
    const { Analytics, Device } = await sdk();
    if (seller) Analytics.click({ log_name: 'open_seller', seller })?.catch(() => {});
    await Device.openURL(url);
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

/** 공유받은 링크로 열었는데 토스가 조건을 주소에 옮겨 주지 않았으면, 처음 연 링크에서 가져와요. */
export async function adoptLink() {
  if (!sdk || /[?&](deal|trip)=/.test(location.search)) return;
  const params = (await sdk()).Environment.initialURL.split('?')[1];
  if (params) history.replaceState(null, '', `?${params}`);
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

/**
 * 글과 링크를 보내요. 토스에서는 이 앱의 같은 화면(params)을 여는 링크를, 밖에서는 url을 붙여요.
 * 공유 창이 없는 곳에서는 복사하고, 그 결과를 돌려줘요.
 */
export async function send(text: string, params: string, url: string) {
  if (sdk) {
    try {
      const { Share } = await sdk();
      const link = await appLink(url, params);
      return await Share.sendMessage({ message: `${text}\n${link}` });
    } catch { return '보내지 못했어요'; }
  }
  const message = `${text}\n${url}`;
  try { return await navigator.share({ text: message }); } catch (e) { if ((e as Error).name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(message); return '복사했어요'; } catch { return '복사하지 못했어요'; }
}
