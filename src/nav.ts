import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

/**
 * 화면과 바텀시트를 방문 기록에 쌓아요. 토스 뒤로가기와 안드로이드 백버튼이 한 단계씩 닫고,
 * 앞뒤로 움직이면 보던 자리로 스크롤해요.
 */
export function useStack<T extends object>(first: () => T, isSheet: (v: T) => boolean) {
  const [nav, setNav] = useState(() => ({ list: [first()], at: 0 }));
  const now = useRef(nav);
  const visit = useRef(String(Math.random()));
  const spots = useRef<number[]>([]);
  const target = useRef<number>();
  const leaving = useRef(false);
  const after = useRef<() => void>();
  const set = (next: typeof nav) => { now.current = next; setNav(next); };
  const pageAt = () => {
    const { list, at } = now.current;
    let i = at;
    while (i > 0 && isSheet(list[i])) i--;
    return i;
  };

  useEffect(() => {
    history.scrollRestoration = 'manual';
    history.replaceState({ visit: visit.current, at: 0 }, '');
    const onPop = (e: PopStateEvent) => {
      leaving.current = false;
      const { list, at } = now.current;
      // 새로고침 전에 쌓인 기록이면 주소를 보고 화면을 다시 만들어요.
      if (e.state?.visit !== visit.current) {
        history.replaceState({ visit: visit.current, at: 0 }, '');
        target.current = 0;
        return set({ list: [first()], at: 0 });
      }
      if (!isSheet(list[at])) spots.current[at] = scrollY;
      const next = Math.min(e.state.at, list.length - 1), then = after.current;
      target.current = spots.current[next] ?? 0;
      set({ list, at: next });
      after.current = undefined;
      then?.();
    };
    addEventListener('popstate', onPop);
    return () => removeEventListener('popstate', onPop);
  }, []);
  useLayoutEffect(() => {
    if (target.current !== undefined) scrollTo(0, target.current);
    target.current = undefined;
  }, [nav]);

  const push = useCallback((v: T) => {
    const { list, at } = now.current;
    spots.current[at] = scrollY;
    if (!isSheet(v)) target.current = 0;
    history.pushState({ visit: visit.current, at: at + 1 }, '');
    set({ list: [...list.slice(0, at + 1), v], at: at + 1 });
  }, []);
  /** 바텀시트 아래에 있는 화면의 내용을 바꿔요. 목록이 달라지면 toTop으로 맨 위부터 보여 줘요. */
  const patchPage = useCallback((p: Partial<T>, toTop = false) => {
    const { list, at } = now.current, i = pageAt();
    if (toTop) { spots.current[i] = 0; target.current = 0; }
    set({ list: list.map((v, k) => (k === i ? { ...v, ...p } : v)), at });
  }, []);
  /** 쌓아 둔 화면을 모두 바꿔요. 표 화면에서 인원을 바꾸면, 뒤로 갔을 때의 목록도 그 인원이어야 해요. */
  const patchAll = useCallback((f: (v: T) => T) => { const { list, at } = now.current; set({ list: list.map(f), at }); }, []);
  /** 버튼을 빠르게 두 번 눌러도 한 번만 돌아가서 앱 밖으로 나가지 않아요. then은 돌아간 다음에 해요. */
  const pop = useCallback((steps = 1, then?: () => void) => {
    if (leaving.current) return;
    leaving.current = true;
    after.current = then;
    history.go(-steps);
  }, []);
  const at = pageAt();
  return { page: nav.list[at], sheets: nav.list.slice(at + 1, nav.at + 1), depth: at, canPop: nav.at > 0, push, pop, patchPage, patchAll };
}
