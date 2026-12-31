import { BlockedByRobots, politeFetch } from './fetch.ts';

/** 판매처가 프로그램용으로 공개한 검색 도구(MCP)를 한 번 불러요. */
export async function callTool<T>(url: string, name: string, args: object, gap?: number): Promise<T> {
  const res = await politeFetch(url, {
    method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
  }, gap);
  const text = await res.text();
  // 답이 JSON으로 오기도 하고, 이벤트 스트림의 data 줄로 오기도 해요.
  const { result, error } = JSON.parse(/^data: ?(.*)$/m.exec(text)?.[1] ?? text);
  const said = result?.content?.[0]?.text;
  // 결과를 글자로만 주는 도구도 있어요.
  const found = result?.structuredContent ?? (said?.startsWith('{') ? JSON.parse(said) : undefined);
  if (!found || result.isError) throw new Error(error?.message ?? said ?? `${name} 결과가 비어 있어요`);
  return found;
}

/** 하나씩 차례로 물어요. 잠깐 답을 못 주는 때가 있어서 실패한 것은 끝에 한 번 더 물어요. */
export async function askAll<J, R>(jobs: J[], ask: (job: J) => Promise<R>) {
  const found: R[] = [];
  const run = async (list: J[]) => {
    const failed: J[] = [];
    let bad = 0;
    for (const job of list) {
      try { found.push(await ask(job)); bad = 0; } catch (e) {
        // 스무 번 이어서 실패하면 사이트 쪽 문제로 보고 멈춰요. 그러면 지난번에 모은 표가 그대로 남아요.
        if (e instanceof BlockedByRobots || ++bad === 20) throw e;
        failed.push(job);
      }
    }
    return failed;
  };
  const failed = await run(jobs);
  return { found, failed: await run(failed).catch(() => failed) };
}
