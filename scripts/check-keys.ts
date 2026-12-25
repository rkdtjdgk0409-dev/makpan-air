// 올리기가 "Authentication error"로 막힐 때 어느 열쇠가 문제인지 알려요. 실행 기록이 공개라서 값, 이름, 이메일은 찍지 않아요.
const token = process.env.CLOUDFLARE_API_TOKEN ?? '', account = process.env.CLOUDFLARE_ACCOUNT_ID ?? '';
const ask = async (path: string) => {
  const res = await fetch(`https://api.cloudflare.com/client/v4${path}`, { headers: { authorization: `Bearer ${token.trim()}` } });
  return { status: res.status, body: (await res.json().catch(() => ({}))) as { success?: boolean; result?: any; errors?: { code: number }[] } };
};
const show = (name: string, r: Awaited<ReturnType<typeof ask>>) => console.log(`${name}: ${r.status} ${r.body.success ? 'ok' : `실패 ${r.body.errors?.map((e) => e.code).join(',')}`}`);

console.log(`토큰 앞뒤 빈칸 없음: ${token === token.trim()}`);
console.log(`계정 ID가 32자리 16진수: ${/^[0-9a-f]{32}$/.test(account)}`);
const user = await ask('/user/tokens/verify');
show('토큰(사용자용) 확인', user);
const list = await ask('/accounts');
show('계정 목록', list);
if (list.body.success) console.log(`토큰이 보는 계정 ${list.body.result.length}개, 그 안에 넣은 계정 ID 있음: ${list.body.result.some((a: { id: string }) => a.id === account.trim())}`);
show('넣은 계정의 Workers', await ask(`/accounts/${account.trim()}/workers/scripts`));

export {};
