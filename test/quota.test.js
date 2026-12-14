import test from 'node:test';
import assert from 'node:assert/strict';
import { QuotaStore, publicQuota } from '../src/quota.js';
import { buildQuotaBundle } from '../src/quota-widget.js';
import { validTarget, ownedByChatGPT } from '../src/cdp-client.js';
import { PreviewServer } from '../src/preview-server.js';
import { normalizeRateLimits } from '../src/session-parser.js';

const sample = normalizeRateLimits({
  limitId: 'codex', primary: { windowDurationMins: 10080, usedPercent: 5, resetsAt: 1797767881 },
  credits: { balance: 'private' },
});
test('expose only actual Codex windows, remaining percentages and timestamps', () => {
  assert.deepEqual(publicQuota(sample), {
    windows: [{ minutes: 10080, remaining: 95, reset: 1797767881 }],
    updated: Date.parse(sample.updatedAt),
  });
  assert.equal(publicQuota({ ...sample, limitId: 'other' }), null);
  assert.equal(publicQuota(null), null);
  const two = normalizeRateLimits({ primary: { window_minutes: 300, used_percent: 100 }, secondary: { window_minutes: 10080, used_percent: 0 } });
  assert.deepEqual(publicQuota(two).windows.map(w => w.remaining), [0, 100]);
});

test('coalesce reads, bound manual refresh, mark stale on errors and recover', async () => {
  let clock = 0, calls = 0;
  const store = new QuotaStore(async () => {
    calls++;
    if (calls === 2) throw Error('offline');
    return sample;
  }, () => clock);
  await Promise.all([store.get(), store.get(true), store.get()]);
  clock += 4999;
  await store.get(true);
  assert.equal(calls, 1);
  clock++;
  const retained = await store.get(true);
  assert.equal(retained.failed, true);
  assert.equal(retained.windows[0].remaining, 95);
  clock += 59999;
  await store.get();
  assert.equal(calls, 2);
  clock++;
  assert.equal((await store.get()).failed, false);
  assert.equal(calls, 3);
});

test('only accept local application pages, excluding overlay and browser views', () => {
  const page = { type: 'page', url: 'app://-/index.html', webSocketDebuggerUrl: 'ws://127.0.0.1:9222/devtools/page/123' };
  assert.equal(validTarget(page, 9222), true);
  for (const url of ['app://-/index.html?initialRoute=%2Foverlay', 'https://chatgpt.com', 'about:blank', 'app://other/']) {
    assert.equal(validTarget({ ...page, url }, 9222), false);
  }
  assert.equal(validTarget(page, 9000), false);
});

test('runtime has no command submission, session reader or global footer styling', () => {
  const code = buildQuotaBundle('test');
  assert.doesNotThrow(() => new Function('return (' + code + ')'));
  assert.doesNotMatch(code, /\/compact|insertText|grid-template|innerHTML|readDomTelemetry/);
  assert.match(code, /__agPulseDispose/);
});

test('preview uses the same widget and rejects foreign origins, hosts and old RPC', async () => {
  const server = new PreviewServer({ port: 0, getState: () => ({}), getBundleCode: () => buildQuotaBundle('test') });
  const port = await server.start();
  try {
    assert.equal(await ownedByChatGPT(port), false);
    const base = 'http://127.0.0.1:' + port;
    assert.match(await (await fetch(base)).text(), /__codexQuota/);
    const crossSite = await fetch(base + '/api/refresh', {method: 'POST', headers:{Origin:'https://example.org'}});
    assert.equal(crossSite.status, 403);
    assert.equal((await fetch(base + '/api/rpc', {method:'POST'})).status, 404);
    assert.equal((await fetch(base.replace('127.0.0.1','localhost'))).status, 403);
  } finally { await server.stop(); }
});
