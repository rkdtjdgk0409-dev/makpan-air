// 윈도우는 국기 이모지를 글자로 보여 줘서 그림 파일을 써요. country-flag-icons(MIT), src/flags/LICENSE.
const files = import.meta.glob<string>('./flags/*.svg', { eager: true, query: '?url', import: 'default' });
const codes: Record<string, string> = {
  일본: 'JP', 베트남: 'VN', 태국: 'TH', 대만: 'TW', 중국: 'CN', 필리핀: 'PH', 미국: 'US',
  홍콩: 'HK', 싱가포르: 'SG', 말레이시아: 'MY', 인도네시아: 'ID', 호주: 'AU', 마카오: 'MO',
};
/** 나라 이름이 늘 옆에 있어서 대체 문구는 비워 둬요. */
export const Flag = ({ country }: { country: string }) => <img className="flag" src={files[`./flags/${codes[country]}.svg`]} width={24} height={16} alt="" />;
