import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { allowed, politeFetch } from '../server/fetch.ts';
import { askAll, callTool } from '../server/mcp.ts';

test('robots.txt 규칙', () => {
  const t = 'User-agent: Yeti\nDisallow: /\n\nUser-agent: *\nDisallow: /api/\nAllow: /api/open\nDisallow: /*.do$';
  assert.equal(allowed(t, '/flights'), true);
  assert.equal(allowed(t, '/api/x'), false);
  assert.equal(allowed(t, '/api/open/1'), true);
  assert.equal(allowed(t, '/a/b.do'), false);
  assert.equal(allowed(t, '/a/b.do?x=1'), true);
  assert.equal(allowed(t, '/flights', 'Yeti/1'), false);
  assert.equal(allowed('User-agent: *\nDisallow: /', '/x'), false);
  assert.equal(allowed('', '/x'), true);
});

test('검색 도구: 자주 물었다고 하면 쉬었다 묻고, 이벤트로 온 답도 읽고, 실패하면 한 번 더 묻는다', async () => {
  let n = 0;
  const site = createServer((req, res) => {
    if (req.url === '/robots.txt') return void res.writeHead(404).end();
    if (++n === 1) return void res.writeHead(429, { 'retry-after': '1' }).end();
    const result = n === 3 ? { isError: true, content: [{ text: '잠깐 쉬어요' }] } : { structuredContent: { n } };
    res.end(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: 1, result })}\n\n`);
  }).listen(0);
  const url = `http://localhost:${(site.address() as AddressInfo).port}/mcp`;
  try {
    const { found, failed } = await askAll(['a', 'b'], () => callTool<{ n: number }>(url, 'find', {}, 0));
    assert.deepEqual([found, failed], [[{ n: 2 }, { n: 4 }], []]);
  } finally { site.close(); }
});

test('연결이 한 번 끊기면 다시 묻고, 계속 끊기면 실패로 알린다', async () => {
  let n = 0;
  const site = createServer((req, res) => {
    if (req.url === '/robots.txt') return void res.writeHead(404).end();
    if (req.url === '/down' || ++n === 1) return void req.socket.destroy();
    res.end('ok');
  }).listen(0);
  const at = (path: string) => politeFetch(`http://localhost:${(site.address() as AddressInfo).port}${path}`, { method: 'POST', body: '{}' }, 0);
  try {
    assert.equal(await (await at('/list')).text(), 'ok');
    await assert.rejects(at('/down'));
  } finally { site.close(); }
});
