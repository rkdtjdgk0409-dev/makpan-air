import type { Hit } from './types.ts';
import { addDays, weekday } from './dates.ts';

/** 평일에 쉬는 공휴일과 대체공휴일. 한국천문연구원의 2027년 월력요항을 옮겼어요(https://astro.kasi.re.kr/kor/life/post/calendarData?year=2027). 해가 바뀌기 전에 다음 해를 더하고 KNOWN을 옮겨요. */
const HOLIDAYS = ['2026-12-25', '2027-01-01', '2027-02-08', '2027-02-09', '2027-03-01', '2027-05-03', '2027-05-05', '2027-05-13', '2027-07-19', '2027-08-16', '2027-09-14', '2027-09-15', '2027-09-16', '2027-10-04', '2027-10-11', '2027-12-27'];
const KNOWN = '2027-12-31';

/** 퇴근하고 떠날 수 있는 시각과, 돌아와서 출근할 수 있는 시각 */
export const LEAVE_RULE = { after: '21:00', before: '06:00' };

/** 이 표로 다녀올 때 쉬어야 하는 평일 수. 비행 시각이나 그해 공휴일을 모르면 undefined예요. */
export function leaveDays(h: Pick<Hit, 'trip' | 'depart' | 'ret' | 'out' | 'back'>) {
  if (h.trip !== 'round' || !h.ret || !h.out?.dep || !h.back?.arr) return;
  const home = addDays(h.ret, h.back.arrDayOffset ?? 0);
  if (home > KNOWN) return;
  let n = 0;
  const last = h.back.arr < LEAVE_RULE.before ? addDays(home, -1) : home;
  for (let d = h.out.dep >= LEAVE_RULE.after ? addDays(h.depart, 1) : h.depart; d <= last; d = addDays(d, 1)) if (!'토일'.includes(weekday(d)) && !HOLIDAYS.includes(d)) n++;
  return n;
}

/** 금요일에 떠나 월요일까지 돌아오는 주말. 떠나기 사나흘 전에는 땡처리 표가 거의 마감돼서, 금요일이 나흘 넘게 남은 첫 주말을 골라요. */
export function weekendOf(today: string) {
  let start = addDays(today, 4);
  while (weekday(start) !== '금') start = addDays(start, 1);
  return { start, end: addDays(start, 3), name: weekday(today) === '월' ? '이번 주말' : '다음 주말' };
}
