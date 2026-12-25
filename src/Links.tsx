import { openOutside } from './toss.ts';
import { Icon } from './Sticker.tsx';

/** 다른 사이트의 검색 화면을 여는 버튼 묶음 */
export const Links = ({ list }: { list: { name: string; url: string }[] }) => (
  <div className="links">{list.map((l) => <a key={l.name} href={l.url} target="_blank" rel="noreferrer" onClick={(e) => openOutside(e)}>{l.name}<Icon name="out" size={16} /></a>)}</div>
);
