/**
 * 도시 스티커 그림을 src/stickers/*.svg 로 만들어요. 실행: npm run stickers
 * 그림은 96x96 안에 그리고, 흰 테두리는 같은 모양을 두껍게 한 번 더 그려서 자동으로 붙여요.
 * 한 도시만 바꾸려면 여기서 고치거나, 같은 이름의 SVG 파일을 바꿔 넣으면 돼요.
 */
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { ART } from './sticker-art.ts';

const CUT = 9;
const dir = new URL('../src/stickers/', import.meta.url);

/** 그림의 모든 도형을 흰색으로 두껍게 만들어 칼선 테두리를 만들어요. */
function dieCut(art: string) {
  return art.replace(/<(path|circle|ellipse|rect)\b([^>]*)\/>/g, (_, tag: string, attrs: string) => {
    const line = /fill="none"/.test(attrs);
    const width = Number(/stroke-width="([\d.]+)"/.exec(attrs)?.[1] ?? 0) + CUT;
    const shape = attrs.replace(/\s(fill|stroke|stroke-width|stroke-linecap|stroke-linejoin|opacity|stroke-dasharray)="[^"]*"/g, '');
    return `<${tag}${shape}${line ? ' fill="none"' : ''} stroke-width="${width}"/>`;
  });
}

mkdirSync(dir, { recursive: true });
for (const f of readdirSync(dir)) if (f.endsWith('.svg')) rmSync(new URL(f, dir));
for (const [code, art] of Object.entries(ART)) {
  const flat = art.replace(/\s*\n\s*/g, '');
  writeFileSync(new URL(`${code}.svg`, dir),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-3 -3 102 102"><g fill="#fff" stroke="#fff" stroke-linecap="round" stroke-linejoin="round">${dieCut(flat)}</g>${flat}</svg>\n`);
}
console.log(`${Object.keys(ART).length}개 스티커를 만들었어요`);
