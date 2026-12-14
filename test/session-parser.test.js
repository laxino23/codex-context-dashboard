import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { formatWindowLabel, loadModelContextMap, lookupModelInfo, normalizeRateLimits, SessionMonitor } from '../src/session-parser.js';

test('formatWindowLabel formats minutes, hours, and days cleanly', () => {
  assert.equal(formatWindowLabel(300), '5h');
  assert.equal(formatWindowLabel(10080), '7d');
  assert.equal(formatWindowLabel(45), '45m');
  assert.equal(formatWindowLabel(null), 'Quota');
});

test('normalizeRateLimits handles both snake_case and camelCase payloads', () => {
  const snake = normalizeRateLimits({
    limit_id: 'codex',
    plan_type: 'prolite',
    primary: { used_percent: 25, window_minutes: 300, resets_at: 1800000000 },
    secondary: { used_percent: 97, window_minutes: 10080, resets_at: 1800500000 },
  });
  assert.equal(snake.primary.label, '5h');
  assert.equal(snake.primary.remainingPercent, 75);
  assert.equal(snake.secondary.label, '7d');
  assert.equal(snake.secondary.remainingPercent, 3);

  const camel = normalizeRateLimits(
    {
      limitId: 'codex',
      planType: 'prolite',
      primary: { usedPercent: 8, windowDurationMins: 10080, resetsAt: 1796482682 },
      secondary: null,
      resetCreditsAvailable: 2,
    },
    '2026-11-29T00:00:00.000Z',
    'app-server'
  );
  assert.equal(camel.primary.label, '7d');
  assert.equal(camel.primary.remainingPercent, 92);
  assert.equal(camel.secondary, null);
  assert.equal(camel.resetCreditsAvailable, 2);
  assert.equal(camel.source, 'app-server');
});

test('SessionMonitor parses synthetic session math, compaction, live & completed tok/s, and thread matching', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codex-dash-test-'));
  try {
    const threadA = '11111111-1111-1111-1111-111111111111';
    const threadB = '22222222-2222-2222-2222-222222222222';
    const now = Date.now();
    const t0 = new Date(now - 4000).toISOString();
    const t1 = new Date(now - 3000).toISOString();
    const t2 = new Date(now - 1000).toISOString();

    const linesA = [
      { timestamp: '2026-11-29T00:00:00.000Z', type: 'session_meta', payload: { id: threadA, cwd: '/tmp/proj-a' } },
      { timestamp: '2026-11-29T00:00:01.000Z', type: 'turn_context', payload: { model: 'gpt-5.6-terra', effort: 'medium' } },
      { timestamp: '2026-11-29T00:00:02.000Z', type: 'response_item', payload: { type: 'compaction' } },
      { timestamp: '2026-11-29T00:00:03.000Z', type: 'event_msg', payload: { type: 'task_started', turn_id: 'turn-a', model_context_window: 200000 } },
      {
        timestamp: '2026-11-29T00:00:04.000Z',
        type: 'token_usage_record',
        payload: { turn_id: 'turn-a', turn_token_usage: { input_tokens: 50000, cached_input_tokens: 40000, output_tokens: 500, reasoning_output_tokens: 100 } },
      },
      {
        timestamp: '2026-11-29T00:00:05.000Z',
        type: 'event_msg',
        payload: {
          type: 'token_count',
          info: {
            model_context_window: 200000,
            last_token_usage: { input_tokens: 50000, cached_input_tokens: 40000, output_tokens: 500, reasoning_output_tokens: 100, total_tokens: 50500 },
            total_token_usage: { input_tokens: 100000, cached_input_tokens: 80000, output_tokens: 1200, reasoning_output_tokens: 200, total_tokens: 101200 },
          },
          rate_limits: {
            limit_id: 'codex',
            plan_type: 'prolite',
            primary: { used_percent: 20, window_minutes: 300, resets_at: 1800000000 },
            secondary: { used_percent: 50, window_minutes: 10080, resets_at: 1800500000 },
          },
        },
      },
      {
        timestamp: '2026-11-29T00:00:06.000Z',
        type: 'event_msg',
        payload: { type: 'task_complete', duration_ms: 2500, time_to_first_token_ms: 500 },
      },
    ];

    const linesB = [
      { timestamp: t0, type: 'session_meta', payload: { id: threadB, cwd: '/tmp/proj-b' } },
      { timestamp: t0, type: 'turn_context', payload: { model: 'gpt-5.6-terra', effort: 'high' } },
      { timestamp: t0, type: 'event_msg', payload: { type: 'task_started', model_context_window: 258400 } },
      { timestamp: t1, type: 'token_usage_record', payload: { turn_token_usage: { output_tokens: 100 } } },
      { timestamp: t2, type: 'token_usage_record', payload: { turn_token_usage: { output_tokens: 300 } } },
    ];

    fs.writeFileSync(path.join(tmpDir, 'a.jsonl'), linesA.map((l) => JSON.stringify(l)).join('\n') + '\n');
    fs.writeFileSync(path.join(tmpDir, 'b.jsonl'), linesB.map((l) => JSON.stringify(l)).join('\n') + '\n');

    const monitor = new SessionMonitor({ sessionsDir: tmpDir });
    const snapA = monitor.getSnapshot(threadA);
    assert.equal(snapA.matchMode, 'thread');
    assert.equal(snapA.session.context.usedTokens, 50500);
    assert.equal(snapA.session.context.windowTokens, 200000);
    assert.equal(snapA.session.context.usedPercent, 25.3);
    assert.equal(snapA.session.context.lastUsage.cacheHitPercent, 80);
    assert.equal(snapA.session.context.compactionCount, 1);
    assert.equal(snapA.session.speed.isGenerating, false);
    assert.equal(snapA.session.speed.lastTurnTps, 250);
    assert.deepEqual(monitor.scan().find(session => session.threadId === threadA).completedTurns, [
      { id: 'turn-a', model: 'gpt-5.6-terra', durationSeconds: 2.5, completedAt: '2026-11-29T00:00:06.000Z', requests: 1, turnIndex: 1, uncachedTokens: 10000, thinkingTokens: 100, responseTokens: 400, inputTokens: 50000, cachedTokens: 40000, outputTokens: 500, hitRate: 0.8, tps: 250 },
    ]);
    assert.equal(snapA.rateLimits.primary.remainingPercent, 80);
    assert.equal(snapA.rateLimits.secondary.remainingPercent, 50);

    const snapB = monitor.getSnapshot(threadB);
    assert.equal(snapB.matchMode, 'thread');
    assert.equal(snapB.session.speed.isGenerating, true);
    assert.equal(snapB.session.speed.liveTps, 100);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('SessionMonitor smoke test against real local ~/.codex/sessions', () => {
  const realDir = path.join(os.homedir(), '.codex', 'sessions');
  if (!fs.existsSync(realDir)) return;
  const monitor = new SessionMonitor({ sessionsDir: realDir });
  const snap = monitor.getSnapshot();
  assert.ok(snap.sessionCount > 0);
  assert.ok(snap.session);
  assert.equal(typeof snap.session.context.usedPercent, 'number');
  assert.ok(snap.rateLimits);
});

test('SessionMonitor uses uiContext + models_cache.json for ChatGPT mode without leaking stale JSONL model', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codex-ui-ctx-'));
  try {
    const modelsPath = path.join(tmpDir, 'models_cache.json');
    fs.writeFileSync(
      modelsPath,
      JSON.stringify({
        models: [
          { slug: 'gpt-6.2-sol', display_name: 'GPT-6.2-Sol', context_window: 500000 },
          { slug: 'gpt-5.6-terra', display_name: 'GPT-5.6-Terra', context_window: 272000 },
        ],
      })
    );
    const stalePath = path.join(tmpDir, 'stale.jsonl');
    fs.writeFileSync(
      stalePath,
      [
        JSON.stringify({ timestamp: '2026-11-27T00:00:00Z', type: 'session_meta', payload: { id: 'old-1', cwd: '/tmp/old' } }),
        JSON.stringify({ timestamp: '2026-11-27T00:00:01Z', type: 'turn_context', payload: { model: 'gpt-5.6-terra', effort: 'low' } }),
        JSON.stringify({
          timestamp: '2026-11-27T00:00:02Z',
          type: 'event_msg',
          payload: { type: 'token_count', info: { model_context_window: 258400, last_token_usage: { input_tokens: 47000, total_tokens: 47421 } } },
        }),
      ].join('\n')
    );

    const modelMap = loadModelContextMap(modelsPath);
    const info = lookupModelInfo('GPT-6.2 Sol', modelMap);
    assert.equal(info?.contextWindow, 500000);

    const monitor = new SessionMonitor({ sessionsDir: tmpDir, modelsCachePath: modelsPath });
    const snap = monitor.getSnapshot(null, {
      model: 'GPT-6.2 Sol',
      effort: '中',
      mode: 'ChatGPT',
      domContextTokens: 12500,
      domIsGenerating: false,
      domTps: 54.2,
    });

    assert.equal(snap.matchMode, 'live-ui');
    assert.equal(snap.session.dataSource, 'dom-estimate');
    assert.equal(snap.session.model, 'GPT-6.2 Sol');
    assert.equal(snap.session.effort, '中');
    assert.equal(snap.session.context.windowTokens, 500000);
    assert.equal(snap.session.context.usedTokens, 12500);
    assert.equal(snap.session.context.usedPercent, 2.5);
    assert.equal(snap.session.speed.displayTps, 54.2);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
