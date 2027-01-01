import { useEffect, useRef, useState } from 'react';
import qrcode from 'qrcode-generator';
import { appLink, saveImage, send } from './toss.ts';
import { kakaoCard, loadKakao, places, toKakao } from './share.ts';
import { Icon } from './Sticker.tsx';

const TEXT = '막판항공권에서 여행사 땡처리 항공권 가격을 비교해 보세요';
/** QR 둘레의 흰 여백(칸)과 한 칸의 점 수. 여백이 있어야 어두운 바탕에서도 읽혀요. */
const QUIET = 4, DOT = 12;

function draw(canvas: HTMLCanvasElement, text: string) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount(), side = (n + QUIET * 2) * DOT;
  canvas.width = canvas.height = side;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, side, side);
  g.fillStyle = '#000';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) g.fillRect((x + QUIET) * DOT, (y + QUIET) * DOT, DOT, DOT);
}

const MARKS = {
  kakao: <path d="M12 4.500c-5 0-9 3.100-9 7 0 2.500 1.700 4.700 4.200 5.900l-.8 3.100 3.600-2.300q1 .2 2 .2c5 0 9-3.100 9-6.900s-4-7-9-7Z" />,
  sms: <path d="M4 5h16v11.500h-9L6.500 20v-3.500H4Z" />,
  telegram: <path d="M21 4 2.800 11.200l5 1.800L18 6.500 10 14v5.500l2.800-3.400 4.400 3.300Z" />,
  facebook: <path d="M13.800 21v-8h2.700l.5-3.300h-3.200V7.800c0-1 .4-1.700 1.800-1.700H17V3.200Q16 3 14.900 3c-2.700 0-4.400 1.600-4.400 4.400v2.300H7.600V13h2.900v8Z" />,
  more: <path d="M7 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm7 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm7 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z" />,
};
const Mark = ({ id }: { id: keyof typeof MARKS }) => <i className={id}><svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">{MARKS[id]}</svg></i>;

/** 토스 밖에서 보낼 앱을 고르는 시트. 받은 사람이 링크를 누르면 보던 화면이 바로 열려요. */
export function SendSheet({ text, url }: { text: string; url: string }) {
  const [said, setSaid] = useState<string>(), touch = matchMedia('(pointer: coarse)').matches;
  useEffect(() => { if (__KAKAO__) loadKakao().catch(() => {}); }, []);
  const copy = () => navigator.clipboard.writeText(url).then(() => setSaid('링크를 복사했어요'), () => setSaid('복사하지 못했어요. 아래 주소를 길게 눌러 복사해 주세요.'));
  const more = () => navigator.share({ text: `${text}\n${url}` }).catch((e) => { if (e.name !== 'AbortError') setSaid('다른 앱을 열지 못했어요. 링크를 복사해 주세요.'); });
  return (
    <div className="body send">
      <p className="what">{text.split('\n')[0]}</p>
      <div className="apps">
        {__KAKAO__ && <button onClick={() => toKakao(__KAKAO__, kakaoCard(text, url, __SITE__)) || setSaid('카카오톡을 열지 못했어요. 링크를 복사해 주세요.')}><Mark id="kakao" />카카오톡</button>}
        {'share' in navigator && <button onClick={more}><Mark id="more" />{__KAKAO__ ? '다른 앱' : '카카오톡, 다른 앱'}</button>}
        {places(text, url).map((p) => (p.id !== 'sms' || touch) && <a key={p.id} href={p.href} target={p.id === 'sms' ? undefined : '_blank'} rel="noreferrer"><Mark id={p.id} />{p.name}</a>)}
      </div>
      <button className="btn wide sub" onClick={copy}>링크 복사</button>
      <p role="status">{said}</p>
      {said?.startsWith('복사하지') && <p className="url">{url}</p>}
    </div>
  );
}

/** 앱을 친구에게 알리는 시트. 옆에 있는 친구는 QR을 찍고, 멀리 있는 친구에게는 링크를 보내요. */
export function ShareApp() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [link, setLink] = useState<string | null>();
  const [said, setSaid] = useState<string>();
  useEffect(() => { appLink(__SITE__).then(setLink, () => setLink(null)); }, []);
  useEffect(() => { if (link) draw(canvas.current!, link); }, [link]);
  return (
    <div className="body share">
      {link === null ? <p role="alert">링크를 만들지 못했어요. 닫았다가 다시 열어 주세요.</p> : (
        <>
          <canvas ref={canvas} role="img" aria-label="막판항공권을 여는 QR 코드" />
          <p>카메라로 찍으면 막판항공권이 열려요</p>
          <button className="btn wide" disabled={!link} onClick={async () => setSaid(await send(TEXT, '', __SITE__) || undefined)}><Icon name="send" />링크 보내기</button>
          <button className="btn wide sub" disabled={!link} onClick={async () => setSaid(await saveImage(canvas.current!.toDataURL('image/png'), 'makpan-air-qr.png'))}>QR 이미지 저장</button>
          <p role="status">{said}</p>
        </>
      )}
    </div>
  );
}
