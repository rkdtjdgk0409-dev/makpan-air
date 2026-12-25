// GitHub의 예약 실행은 몇 시간씩 늦거나 빠질 때가 있어서, Cloudflare의 타이머가 대신 가격 모으기를 불러요.
export default {
  async scheduled(_: unknown, env: { REPO: string; GH_TOKEN: string }) {
    const res = await fetch(`https://api.github.com/repos/${env.REPO}/actions/workflows/refresh.yml/dispatches`, {
      method: 'POST',
      headers: { authorization: `Bearer ${env.GH_TOKEN}`, accept: 'application/vnd.github+json', 'user-agent': 'refresh-timer' },
      body: JSON.stringify({ ref: 'main', inputs: { from: 'timer' } }),
    });
    if (!res.ok) throw new Error(`GitHub ${res.status} ${await res.text()}`);
  },
};
