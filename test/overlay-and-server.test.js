import assert from 'node:assert/strict';
import test from 'node:test';
import { createOverlayBundle } from '../src/overlay-bundle.js';
import { PreviewServer } from '../src/preview-server.js';
import { fetchLiveRateLimits } from '../src/rate-limit-client.js';

test('createOverlayBundle generates syntactically valid JS with inline mount and click-outside dismissal', () => {
  const code = createOverlayBundle('0.2.1-test');
  assert.ok(code.includes('codex-context-dashboard-host'));
  assert.ok(code.includes('codex-dashboard-inline-host'));
  assert.ok(code.includes('transcriptContent'));
  assert.ok(code.includes('pointerdown'));
  assert.ok(code.includes('/compact'));
  assert.doesNotThrow(() => new Function(code));
});

test('PreviewServer serves live HTML and JSON metrics on ephemeral port', async () => {
  const bundleCode = createOverlayBundle('0.1.0-test');
  const mockState = {
    snapshot: {
      updatedAt: new Date().toISOString(),
      matchMode: 'latest',
      session: {
        model: 'gpt-5.6-terra',
        effort: 'medium',
        context: {
          usedTokens: 47421,
          windowTokens: 258400,
          usedPercent: 18.4,
          compactionCount: 1,
          lastUsage: { inputTokens: 46748, cachedInputTokens: 45824, uncachedInputTokens: 924, outputTokens: 673, reasoningOutputTokens: 71, cacheHitPercent: 98.0 },
          totalUsage: { inputTokens: 320246, cachedInputTokens: 281600, outputTokens: 1782, reasoningOutputTokens: 308, cacheHitPercent: 87.9 },
        },
        speed: { isGenerating: false, displayTps: 68.4, lastTurnTps: 68.4, lastDurationMs: 1200, lastTtftMs: 250 },
      },
      rateLimits: {
        planType: 'prolite',
        primary: { label: '7d', usedPercent: 8, remainingPercent: 92, resetsAt: Math.floor(Date.now() / 1000) + 7200 },
        secondary: null,
      },
    },
    cdp: { connected: false, port: 9222 },
  };

  let refreshed = false;
  const server = new PreviewServer({
    port: 0,
    access: {accepts: value => value === 'Bearer test'},
    getState: () => mockState,
    onRefresh: () => {
      refreshed = true;
    },
    getBundleCode: () => bundleCode,
  });

  const port = await server.start();
  try {
    const headers = {Authorization:'Bearer test'};
    const metricsRes = await fetch(`http://127.0.0.1:${port}/api/metrics`,{headers});
    assert.equal(metricsRes.status, 200);
    const metricsJson = await metricsRes.json();
    assert.equal(metricsJson.snapshot.session.context.usedPercent, 18.4);

    const refreshRes = await fetch(`http://127.0.0.1:${port}/api/refresh`, { method: 'POST',headers });
    assert.equal(refreshRes.status, 200);
    assert.equal(refreshed, true);

    const htmlRes = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.ok(html.includes('codex-context-dashboard-host'));
    assert.ok(html.includes('__CODEX_DASHBOARD_UPDATE__'));
  } finally {
    await server.stop();
  }
});

test('fetchLiveRateLimits resolves cleanly from local codex app-server or null on missing binary', async () => {
  const missing = await fetchLiveRateLimits({ bin: '/nonexistent/codex-bin', timeoutMs: 500 });
  assert.equal(missing, null);

  const live = await fetchLiveRateLimits({ timeoutMs: 4000 });
  if (live) {
    assert.equal(live.source, 'app-server');
    assert.ok(live.primary || live.secondary);
  }
});
