import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { buildPulseBundle } from '../src/pulse-bundle.js';
import { displayModel, buildUsageOverview, mapQuotaGroups, AgyMetricsAdapter } from '../src/agy-adapter.js';
import { readFileSync } from 'node:fs';

test('installed AGY renderer provides four cards, matched reports, and never submits a command', () => {
  const code = buildPulseBundle('preview', {});
  assert.doesNotThrow(() => new Function('return ' + code));
  for (const name of ['speed','cache','quota','context']) assert.ok(code.includes('id="' + name + '-card"'));
  assert.match(code,/surface.reports\(composer,turns/);
  assert.doesNotMatch(code,/sendBtn\.click\(|new KeyboardEvent\('keydown',\{key:'Enter'/);
  assert.match(code,/data-local-conversation-user-anchor/);
  const preview = readFileSync(new URL('../src/preview.html',import.meta.url),'utf8').replace('/*WIDGET*/',()=>code);
  const scripts = [...preview.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length,2);
  for (const script of scripts) assert.doesNotThrow(()=>new Function(script[1]));
});

test('one reported Codex window stays weekly in upstream quota presentation', () => {
  const language = createRequire(import.meta.url)('../vendor/agy-1.0.33/i18n.cjs')('zh-CN');
  const groups = mapQuotaGroups({limitId:'codex', primary:{windowMinutes:10080, remainingPercent:73}});
  assert.deepEqual(language.quotaWindows(groups[0]),['weekly']);
  assert.equal(language.quotaGroupLabel(groups[0]),'Codex');
});

test('a cross-day session is counted per request day exactly once', () => {
  const model = {inputTokens:50,cachedTokens:20,outputTokens:10,totalTokens:60,requests:1};
  const result = buildUsageOverview([{modelDays:{'2026-12-13':{a:model},'2026-12-14':{a:model}},perModel:{a:model}}]);
  assert.equal(result.days.length,2);
  assert.equal(result.totalTokens,120);
  assert.equal(result.days[0].models.a.uncached,30);
});

test('avoid mismatched reports on a fresh or unrelated conversation', () => {
  const adapter = new AgyMetricsAdapter({monitor:{scan:()=>[{threadId:'different',completedTurns:[{id:'wrong'}]}]}});
  const current=adapter.buildMetrics({conversationId:'active',domTelemetry:{}});
  assert.deepEqual(current.speed.turns,[]);
  assert.equal(adapter.buildMetrics({domTelemetry:{}}).speed,null);
  assert.equal(displayModel('gpt-6.3-astra (high)'),'GPT-6.3 Astra (High)');
});
