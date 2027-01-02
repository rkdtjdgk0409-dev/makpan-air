import { CITIES } from '../shared/places.ts';

const files = import.meta.glob<string>('./stickers/*.svg', { eager: true, query: '?url', import: 'default' });
const file = (name: string) => files[`./stickers/${name}.svg`];
const byCity = new Map(CITIES.map((c) => [c.city, file(c.codes[0])]));

/** 도시 스티커 그림. 도시 이름은 늘 옆에 글자로 있어서 그림에는 대체 문구를 넣지 않아요. */
export function Sticker({ city, size, now }: { city?: string; size: number; now?: boolean }) {
  const src = (city && byCity.get(city)) || file(city === 'none' ? 'NONE' : 'ANY');
  return <img className="sticker" src={src} width={size} height={size} alt="" decoding="async" loading={now ? 'eager' : 'lazy'} draggable={false} />;
}

const PATHS = {
  next: 'm9 5 7 7-7 7', to: 'M3 12h17m-6-6 6 6-6 6', out: 'M14 4h6v6M20 4l-9 9M18 14v5H5V6h5', x: 'm6 6 12 12M18 6 6 18', back: 'm15 5-7 7 7 7',
  // 토스 미니앱의 찜 단추로 보이지 않게, 표를 저장하는 단추에는 하트 대신 책갈피를 써요.
  save: 'M6.500 4h11v16L12 15.800 6.500 20Z', send: 'M12 15V4M8 8l4-4 4 4M5 13v7h14v-7', plus: 'M12 5v14M5 12h14', check: 'm5 12.500 4.500 4.500L19 7.500', plane: 'M12 3v18M12 9.500 4 14m8-4.500 8 4.500M12 18.500 9 20.500m3-2 3 2', find: 'M10.500 17a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13ZM20 20l-4.800-4.800', down: 'm6 9 6 6 6-6',
  wifi: 'M3 9.500a13 13 0 0 1 18 0M6.200 13a8.500 8.500 0 0 1 11.600 0M9.300 16.400a4 4 0 0 1 5.400 0M12 19.800h.010',
};
export const Icon = ({ name, size = 20 }: { name: keyof typeof PATHS; size?: number }) => (
  <svg className="icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[name]} fill="none" stroke="currentColor" strokeWidth="2.200" strokeLinecap="round" strokeLinejoin="round" /></svg>
);
