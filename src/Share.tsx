import { useEffect, useRef, useState } from 'react';
import qrcode from 'qrcode-generator';
import { appLink, saveImage, send } from './toss.ts';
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
