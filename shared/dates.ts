/** 날짜는 모두 'YYYY-MM-DD' 문자열로 다뤄서 시간대 오차가 생기지 않게 해요. */
export function addDays(iso: string, n: number) {
  const t = new Date(iso + 'T00:00:00Z');
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}
export const diffDays = (a: string, b: string) =>
  Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
/** 한국 시간 기준 오늘 */
export const todayKST = (now = Date.now()) => new Date(now + 9 * 3600000).toISOString().slice(0, 10);
const W = '일월화수목금토';
export const weekday = (iso: string) => W[new Date(iso + 'T00:00:00Z').getUTCDay()];
export const short = (iso: string) => `${+iso.slice(5, 7)}.${+iso.slice(8)}(${weekday(iso)})`;
