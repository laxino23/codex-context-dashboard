function localDateKey(ts = Date.now()) {
  return new Date(ts + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

export function displayModel(value) {
  if (!value) return null;
  return value.replace(/^gpt-([\d.]+)-([a-z0-9-]+)/i, (_, version, name) =>
    'GPT-' + version + ' ' + name.split('-').map(part => part[0].toUpperCase() + part.slice(1)).join(' ')
  ).replace(/\(([a-z])([a-z]*)\)$/, (_, first, rest) => '(' + first.toUpperCase() + rest + ')');
}

function median(arr) {
  const nums = arr.filter((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0).sort((a, b) => a - b);
  if (!nums.length) return null;
  const mid = Math.floor(nums.length / 2);
  return nums.length % 2 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
}

function mapRateWindow(w) {
  if (!w) return null;
  const expired = Boolean(w.resetsAt && w.resetsAt * 1000 <= Date.now());
  const rem = !expired && typeof w.remainingPercent === 'number' ? Math.max(0, Math.min(1, w.remainingPercent / 100)) : null;
  const resetAt = w.resetsAt ? new Date(w.resetsAt * 1000).toISOString() : null;
  return {
    available: rem !== null,
    remaining: rem,
    resetAt,
    expired,
    disabled: false,
  };
}

export function mapQuotaGroups(rateLimits) {
  if (!rateLimits) return [];
  const windows = {
    '5h': { available: false, reason: '账户未返回 5h 窗口' },
    weekly: { available: false, reason: '账户未返回周窗口' },
  };
  for (const w of [rateLimits.primary, rateLimits.secondary].filter(Boolean)) {
    const mins = Number(w.windowMinutes || 0);
    if (mins === 300) {
      windows['5h'] = mapRateWindow(w);
    } else if (mins === 10080) {
      windows.weekly = mapRateWindow(w);
    }
  }
  return [
    {
      id: rateLimits.limitId || 'codex',
      name: 'Codex',
      description: rateLimits.planType ? String(rateLimits.planType).toUpperCase() : '',
      windows,
    },
  ];
}

export function buildUsageOverview(sessions, statsStore) {
  const byDate = new Map();
  const addModelDay = (dateKey, modelName, vals) => {
    if (!dateKey || !modelName) return;
    if (!byDate.has(dateKey)) byDate.set(dateKey, new Map());
    const dayMap = byDate.get(dateKey);
    if (!dayMap.has(modelName)) {
      dayMap.set(modelName, { total: 0, requests: 0, uncached: 0, cacheRead: 0, cacheWrite: 0, output: 0 });
    }
    const target = dayMap.get(modelName);
    target.total += Number(vals.total || 0);
    target.requests += Number(vals.requests || 0);
    target.uncached += Number(vals.uncached || 0);
    target.cacheRead += Number(vals.cacheRead || 0);
    target.cacheWrite += Number(vals.cacheWrite || 0);
    target.output += Number(vals.output || 0);
  };

  for (const s of sessions) {
    if (s.modelDays && Object.keys(s.modelDays).length) {
      for (const [dk, models] of Object.entries(s.modelDays)) {
        for (const [name, item] of Object.entries(models)) {
          addModelDay(dk, name, { total:item.totalTokens, requests:item.requests, uncached:Math.max(0,item.inputTokens-item.cachedTokens), cacheRead:item.cachedTokens, output:item.outputTokens });
        }
      }
      continue;
    }
    const dk = s.dateKey;
    const perModel = s.perModel && Object.keys(s.perModel).length ? s.perModel : null;
    if (perModel) {
      for (const [mName, m] of Object.entries(perModel)) {
        addModelDay(dk, mName, {
          total: m.totalTokens,
          requests: m.requests,
          uncached: Math.max(0, m.inputTokens - m.cachedTokens),
          cacheRead: m.cachedTokens,
          cacheWrite: 0,
          output: m.outputTokens,
        });
      }
    } else if (s.model && s.context?.totalUsage?.totalTokens > 0) {
      const mName = s.effort ? `${s.model} (${s.effort})` : s.model;
      const tu = s.context.totalUsage;
      addModelDay(dk, mName, {
        total: tu.totalTokens,
        requests: s.requestCount || 1,
        uncached: tu.uncachedInputTokens,
        cacheRead: tu.cachedInputTokens,
        cacheWrite: tu.cacheWriteInputTokens,
        output: tu.outputTokens,
      });
    }
  }

  const onlineDays = statsStore ? statsStore.getDailyModelsMap() : {};
  for (const [dk, entry] of Object.entries(onlineDays)) {
    for (const [mName, vals] of Object.entries(entry?.models || {})) {
      addModelDay(dk, mName, vals);
    }
  }

  const today = localDateKey();
  const monthPrefix = today.slice(0, 7);
  const weekCutoff = new Date(Date.now() + 8 * 3600 * 1000 - 6 * 86400 * 1000).toISOString().slice(0, 10);

  let todayTokens = 0;
  let weekTokens = 0;
  let monthTokens = 0;
  let totalTokens = 0;
  const allModels = new Set();
  const days = [];

  for (const [date, modelMap] of [...byDate.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const modelsObj = {};
    let daySum = 0;
    for (const [mName, stats] of modelMap.entries()) {
      allModels.add(mName);
      Object.defineProperty(modelsObj,mName,{value:stats,enumerable:true});
      daySum += stats.total;
    }
    days.push({ date, models: modelsObj });
    totalTokens += daySum;
    if (date === today) todayTokens += daySum;
    if (date >= weekCutoff) weekTokens += daySum;
    if (date.startsWith(monthPrefix)) monthTokens += daySum;
  }

  return {
    scope: 'local',
    todayTokens,
    weekTokens,
    monthTokens,
    totalTokens,
    days,
    models: [...allModels],
    quotaWindows: {},
  };
}

/**
 * Adapter translating Codex Monitor + StatsStore + live DOM telemetry into AGY's exact getMetrics schema.
 */
export class AgyMetricsAdapter {
  /**
   * @param {{ monitor: import('./session-parser.js').SessionMonitor, statsStore: import('./stats-store.js').StatsStore, modelsCachePath?: string }} options
   */
  constructor(options) {
    this.monitor = options.monitor;
  }

  buildMetrics(input = {}, preferences = {}) {
    const dom = input.domTelemetry && typeof input.domTelemetry === 'object' ? input.domTelemetry : null;
    const convId = input.conversationId || dom?.threadId || null;

    const sessions = this.monitor.scan(convId);
    this.sessions = sessions;


    let globalRateLimits = null;
    let globalRateLimitsTs = 0;
    for (const s of sessions) {
      if (s.rateLimits && s.rateLimitsTs >= globalRateLimitsTs) {
        globalRateLimits = s.rateLimits;
        globalRateLimitsTs = s.rateLimitsTs;
      }
    }
    if (this.monitor.liveRateLimitsOverride) {
      globalRateLimits = this.monitor.liveRateLimitsOverride;
    }

    // A recycled view can still contain action rows from a previous thread.
    const activeJsonl = convId ? sessions.find(s => s.threadId === convId) : null;

    let speed = null;
    if (activeJsonl) {
      const modelDisp = displayModel(activeJsonl.model + (activeJsonl.effort ? ' (' + activeJsonl.effort + ')' : ''));
      const maxTokens = activeJsonl.context.windowTokens;
      const usedTokens = activeJsonl.context.usedTokens;
      const tu = activeJsonl.context.totalUsage;
      const activeSec = activeJsonl.activeGenMs > 0 ? activeJsonl.activeGenMs / 1000 : 0;
      const totalSec = activeJsonl.totalDurationMs > 0 ? activeJsonl.totalDurationMs / 1000 : 0;
      const modelBreakdown = Object.values(activeJsonl.perModel || {});
      const ratio = maxTokens > 0 ? usedTokens / maxTokens : null;

      const last = activeJsonl.context.lastUsage;
      const segments = [
        ['cached','缓存输入',last.cachedInputTokens],
        ['fresh','新增输入',last.uncachedInputTokens],
        ['generated','输出',last.outputTokens],
        ['remaining','剩余',Math.max(0, maxTokens-usedTokens)],
      ].filter(([, , n])=>n>0).map(([id,label,tokens])=>({id,label,tokens,exact:true,fraction:tokens/maxTokens}));
      const finished = activeJsonl.completedTurns.filter(t => t.durationSeconds && t.outputTokens != null);
      const finishedOutput = finished.reduce((n,t)=>n+t.outputTokens,0);
      const rates = [...activeJsonl.speedSamples];
      if (activeJsonl.speed.liveTps) rates.push(activeJsonl.speed.liveTps);
      speed = {
        contextComposition: maxTokens && usedTokens ? {
          source:'codex', caption:'最近一次请求 · 按 Token 类型', segments,
          usedTokens, maxTokens, trend:{points:activeJsonl.contextHistory, totalRequests:activeJsonl.requestCount}
        } : null,
        transcriptStats: {status:'ready',compactionMarkers:activeJsonl.context.compactionCount},
        counts:{responseOutput:Math.max(0,tu.outputTokens-tu.reasoningOutputTokens),thinkingOutput:tu.reasoningOutputTokens},
        lastActiveAt:new Date(activeJsonl.lastEventTs).toISOString(),
        source: 'Codex local session log',
        rateBasis: 'all-output',
        status: activeJsonl.speed.isGenerating ? 'CASCADE_RUN_STATUS_RUNNING' : 'CASCADE_RUN_STATUS_IDLE',
        compactionState: 'idle',
        conversationId: convId || activeJsonl.threadId,
        steps: activeJsonl.stepCount || activeJsonl.turnCount,
        rounds: activeJsonl.turnCount,
        stepBreakdown: activeJsonl.stepBreakdown,
        requests: activeJsonl.requestCount || activeJsonl.turnCount,
        measuredRequests: activeJsonl.speedSamples?.length || 0,
        modelBreakdown,
        orchestrator: null,
        tokens: {
          inputTokens: tu.inputTokens,
          cachedTokens: tu.cachedInputTokens,
          uncachedTokens: tu.uncachedInputTokens,
          cacheWriteTokens: tu.cacheWriteInputTokens,
          outputTokens: tu.outputTokens,
          reasoningOutputTokens: tu.reasoningOutputTokens,
          totalTokens: tu.totalTokens,
          measuredRequests: activeJsonl.requestCount || activeJsonl.turnCount || 1,
          inputRequests: activeJsonl.requestCount || activeJsonl.turnCount || 1,
          outputRequests: activeJsonl.requestCount || activeJsonl.turnCount || 1,
          outputAvailable: true,
          complete: true,
        },
        cache: {
          inputTokens: tu.inputTokens,
          cachedTokens: tu.cachedInputTokens,
          uncachedTokens: tu.uncachedInputTokens,
          outputTokens: tu.outputTokens,
          totalTokens: tu.totalTokens,
          hitRate: tu.inputTokens > 0 ? tu.cachedInputTokens / tu.inputTokens : null,
          complete: true,
        },
        tps: activeSec > 0 && finishedOutput > 0 ? Number((finishedOutput / activeSec).toFixed(1)) : activeJsonl.speed.displayTps,
        latestTps: activeJsonl.speed.displayTps,
        e2eTps: totalSec > 0 && finishedOutput > 0 ? Number((finishedOutput / totalSec).toFixed(1)) : null,
        peakTps: rates.length ? Math.max(...rates) : activeJsonl.speed.displayTps,
        recentTps: rates,
        streamingSeconds: activeSec,
        modelSeconds: activeSec,
        toolSeconds: null,
        ttftSeconds: median(activeJsonl.ttftSamples),
        ttftMedianSeconds: median(activeJsonl.ttftSamples),
        latestTtftSeconds: activeJsonl.speed.lastTtftMs ? activeJsonl.speed.lastTtftMs / 1000 : null,
        latestOutputTokens: activeJsonl.speed.lastTurnOutputTokens,
        latestDurationSeconds: activeJsonl.speed.lastDurationMs ? activeJsonl.speed.lastDurationMs / 1000 : null,
        model: modelDisp,
        context: {
          usedTokens,
          maxTokens,
          remainingTokens: Math.max(0, maxTokens-usedTokens),
          usedFraction: ratio,
          remainingFraction: Math.max(0, 1 - ratio),
          ratio,
          estimated: false,
          model: modelDisp,
        },
        turns: activeJsonl.completedTurns.map(turn => ({...turn, model:displayModel(turn.model)})),
        totalCompletedTurns: (activeJsonl.completedTurns || []).length,
        complete: true,
      };
    } else if (dom && convId) {
      const usage = dom.native;
      const used = usage?.last?.totalTokens;
      const max = usage?.capacity;
      const fraction = max > 0 && Number.isSafeInteger(used) ? used / max : null;
      speed = {
        source: 'Codex desktop usage events', conversationId: convId,
        turns: usage?.turns || [], totalCompletedTurns: usage?.turns.length || 0,
        tokens: usage ? {...usage.total, measuredRequests: 1} : null,
        context: fraction === null ? null : {usedTokens:used,maxTokens:max,usedFraction:fraction,remainingFraction:Math.max(0,1-fraction)},
        latestTps: usage?.rate ?? null, tps: usage?.rate ?? null,
        complete: false,
      };
    }

    return {
      connection: 'live',
      enabled: true,
      theme: dom?.theme || 'light',
      preferences,
      groups: mapQuotaGroups(globalRateLimits),
      speed,
      usage: buildUsageOverview(sessions, null),
    };
  }
}
