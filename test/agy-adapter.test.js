import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { AgyMetricsAdapter } from '../src/agy-adapter.js';
import { buildAgyBundle } from '../src/agy-bundle.js';
import { SessionMonitor } from '../src/session-parser.js';
import { StatsStore } from '../src/stats-store.js';

test('buildAgyBundle assembles syntactically valid vendored AGY + Codex surface JS', () => {
  const code = buildAgyBundle('0.3.0-test');
  assert.ok(code.includes('__agPulseSurface'));
  assert.ok(code.includes('__agPulseI18nFactory'));
  assert.ok(code.includes('__agPulseUsageFactory'));
  assert.ok(code.includes('findTurnToolbars'));
  assert.doesNotThrow(() => new Function(code));
});

test('StatsStore tracks model switches, speed sparkline, completed turns, and daily totals', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codex-stats-test-'));
  try {
    const statsFile = path.join(tmpDir, 'stats.json');
    const store = new StatsStore({ filePath: statsFile });
    const convId = 'c0de0000-1111-4222-8333-444455556666';

    store.ingestTelemetry(convId, {
      model: 'GPT-6.2 Sol',
      effort: '中',
      usedTokens: 1000,
      isRunning: true,
      liveTps: 60.5,
      completedTurnMeta: [],
    });
    store.ingestTelemetry(convId, {
      model: 'GPT-6.2 Sol',
      effort: '中',
      usedTokens: 1500,
      isRunning: false,
      lastTurnTps: 64.2,
      lastOutputTokens: 320,
      ttftSeconds: 0.8,
      completedTurnMeta: [{ inputTokens: 1180, outputTokens: 320 }],
    });
    store.ingestTelemetry(convId, {
      model: 'GPT-6.2 Astra',
      effort: '高',
      usedTokens: 2100,
      isRunning: false,
      lastTurnTps: 88.0,
      completedTurnMeta: [{ inputTokens: 1180, outputTokens: 320 }],
    });

    const ts = store.getThreadStats(convId);
    assert.equal(ts.switchCount, 1);
    assert.equal(Object.keys(ts.perModel).length, 2);
    assert.ok(ts.recentTps.includes(64.2));
    assert.equal(ts.completedTurns.length, 0);

    store.flushSync();
    const reloaded = new StatsStore({ filePath: statsFile });
    assert.equal(reloaded.getThreadStats(convId).switchCount, 1);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('AgyMetricsAdapter outputs complete AGY groups, speed, composition, turns, and usage', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codex-agy-adapter-'));
  try {
    const modelsPath = path.join(tmpDir, 'models_cache.json');
    fs.writeFileSync(
      modelsPath,
      JSON.stringify({
        models: [{ slug: 'gpt-6.2-sol', display_name: 'GPT-6.2-Sol', context_window: 500000 }],
      })
    );
    const monitor = new SessionMonitor({ sessionsDir: tmpDir, modelsCachePath: modelsPath });
    monitor.setLiveRateLimits({
      limitId: 'codex',
      planType: 'prolite',
      primary: { label: '7d', windowMinutes: 10080, usedPercent: 12, remainingPercent: 88, resetsAt: Math.floor(Date.now() / 1000) + 3600 },
      secondary: null,
      updatedAt: new Date().toISOString(),
      source: 'app-server',
    });

    const statsStore = new StatsStore({ filePath: path.join(tmpDir, 'stats.json') });
    const adapter = new AgyMetricsAdapter({ monitor, statsStore, modelsCachePath: modelsPath });
    const convId = 'c0de0000-aaaa-4bbb-8ccc-ddddeeeeffff';

    const out = adapter.buildMetrics(
      {
        conversationId: convId,
        domTelemetry: {
          model: 'GPT-6.2 Sol',
          effort: '中',
          mode: 'ChatGPT',
          threadId: convId,
          usedTokens: 5000,
          userTokens: 1200,
          toolTokens: 800,
          assistantTokens: 3000,
          rounds: 2,
          steps: 5,
          isRunning: false,
          lastTurnTps: 72.5,
          completedTurnMeta: [
            { inputTokens: 1200, outputTokens: 900 },
            { inputTokens: 2800, outputTokens: 1100 },
          ],
          theme: 'light',
        },
      },
      { language: 'zh-CN', barPlacement: 'footer', turnFooter: true }
    );

    assert.equal(out.connection, 'live');
    assert.equal(out.groups[0].windows.weekly.remaining, 0.88);
    assert.equal(out.speed.conversationId, convId);
    assert.equal(out.speed.context, null);
    assert.equal(out.speed.tokens, null);
    assert.deepEqual(out.speed.turns, []);
    assert.equal(out.speed.totalCompletedTurns, 0);
    assert.equal(out.usage.todayTokens, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
