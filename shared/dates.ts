/** 표가 수만 개여도 날짜는 몇백 개뿐이라, 한 번 셈한 값을 기억해 둬요. 휴대폰에서 검색이 두 배쯤 빨라져요. */
function once<T extends unknown[], V>(f: (...x: T) => V) {
  const seen = new Map<string, V>();
  return (...x: T) => { const k = x.join(); let v = seen.get(k); if (v === undefined) seen.set(k, v = f(...x)); return v; };
}
/** 날짜는 모두 'YYYY-MM-DD' 문자열로 다뤄서 시간대 오차가 생기지 않게 해요. */
export const addDays = once((iso: string, n: number) => {
  const t = new Date(iso + 'T00:00:00Z');
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
});
export const diffDays = (a: string, b: string) =>
  Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
/** 한국 시간 기준 오늘 */
export const todayKST = (now = Date.now()) => new Date(now + 9 * 3600000).toISOString().slice(0, 10);
const W = '일월화수목금토';
export const weekday = once((iso: string) => W[new Date(iso + 'T00:00:00Z').getUTCDay()]);
export const short = (iso: string) => `${+iso.slice(5, 7)}.${+iso.slice(8)}(${weekday(iso)})`;
