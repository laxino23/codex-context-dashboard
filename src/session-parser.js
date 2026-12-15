import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DEFAULT_SESSIONS_DIR = path.join(os.homedir(), '.codex', 'sessions');
const DEFAULT_MODELS_CACHE_PATH = path.join(os.homedir(), '.codex', 'models_cache.json');
const MAX_RECENT_FILES = 100;
const LIVE_WINDOW_MS = 45_000;

function normalizeModelKey(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

let cachedModelsMtime = 0;
let cachedModelsPath = '';
let cachedModelsMap = new Map();

/**
 * Load model metadata (slug, displayName, contextWindow) from models_cache.json.
 * @param {string} [cachePath]
 * @returns {Map<string, { slug: string, displayName: string, contextWindow: number }>}
 */
export function loadModelContextMap(cachePath = DEFAULT_MODELS_CACHE_PATH) {
  try {
    const stat = fs.statSync(cachePath);
    if (cachePath === cachedModelsPath && stat.mtimeMs === cachedModelsMtime && cachedModelsMap.size > 0) {
      return cachedModelsMap;
    }
    const raw = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
    const models = Array.isArray(raw?.models) ? raw.models : Array.isArray(raw) ? raw : [];
    const map = new Map();
    for (const m of models) {
      if (!m || typeof m !== 'object') continue;
      const ctxWin = Number(m.context_window ?? 0);
      if (!Number.isFinite(ctxWin) || ctxWin <= 0) continue;
      const entry = {
        slug: m.slug || m.display_name || '',
        displayName: m.display_name || m.slug || '',
        contextWindow: ctxWin,
      };
      if (m.slug) map.set(normalizeModelKey(m.slug), entry);
      if (m.display_name) map.set(normalizeModelKey(m.display_name), entry);
    }
    cachedModelsPath = cachePath;
    cachedModelsMtime = stat.mtimeMs;
    cachedModelsMap = map;
    return map;
  } catch {
    return new Map();
  }
}

/**
 * Lookup model display name & context window from a model map.
 * @param {string | null | undefined} modelName
 * @param {Map<string, { slug: string, displayName: string, contextWindow: number }>} [modelMap]
 */
export function lookupModelInfo(modelName, modelMap = loadModelContextMap()) {
  if (!modelName) return null;
  const key = normalizeModelKey(modelName);
  if (!key) return null;
  return modelMap.get(key) || null;
}

/**
 * Format a rate-limit window duration in minutes into a compact label.
 * @param {number | null | undefined} windowMinutes
 * @returns {string}
 */
export function formatWindowLabel(windowMinutes) {
  if (typeof windowMinutes !== 'number' || !Number.isFinite(windowMinutes) || windowMinutes <= 0) {
    return 'Quota';
  }
  if (windowMinutes >= 1440) {
    const days = Math.round(windowMinutes / 1440);
    return `${days}d`;
  }
  if (windowMinutes >= 60) {
    const hours = Math.round(windowMinutes / 60);
    return `${hours}h`;
  }
  return `${Math.round(windowMinutes)}m`;
}

function normalizeRateWindow(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const usedPercent = raw.used_percent ?? raw.usedPercent;
  if (!Number.isFinite(usedPercent)) return null;
  const clampedUsed = Number.isFinite(usedPercent) ? Math.max(0, Math.min(100, usedPercent)) : 0;
  const rawMinutes = raw.window_minutes ?? raw.windowDurationMins;
  const windowMinutes = typeof rawMinutes === 'number' ? rawMinutes : null;
  const rawResets = raw.resets_at ?? raw.resetsAt;
  const resetsAt = typeof rawResets === 'number' ? rawResets : null;
  return {
    label: formatWindowLabel(windowMinutes),
    windowMinutes,
    usedPercent: Number(clampedUsed.toFixed(1)),
    remainingPercent: Number((100 - clampedUsed).toFixed(1)),
    resetsAt,
  };
}

/**
 * Normalize a raw rate_limits object from JSONL or app-server.
 * @param {object | null | undefined} raw
 * @param {string | null | undefined} timestampIso
 * @param {'session' | 'app-server'} source
 */
export function normalizeRateLimits(raw, timestampIso = null, source = 'session') {
  if (!raw || typeof raw !== 'object') return null;
  const primary = normalizeRateWindow(raw.primary);
  const secondary = normalizeRateWindow(raw.secondary);
  if (!primary && !secondary) return null;
  return {
    limitId: raw.limit_id ?? raw.limitId ?? 'codex',
    limitName: raw.limit_name ?? raw.limitName ?? null,
    planType: raw.plan_type ?? raw.planType ?? null,
    primary,
    secondary,
    credits: raw.credits ?? null,
    resetCreditsAvailable: raw.resetCreditsAvailable ?? null,
    rateLimitReachedType: raw.rate_limit_reached_type ?? raw.rateLimitReachedType ?? null,
    spendControlReached: raw.spend_control_reached ?? raw.spendControlReached ?? null,
    updatedAt: timestampIso || new Date().toISOString(),
    source,
  };
}

function parseTimestampMs(iso) {
  if (!iso || typeof iso !== 'string') return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

function collectJsonlFiles(rootDir, limit = MAX_RECENT_FILES) {
  const results = [];
  if (!fs.existsSync(rootDir)) return results;

  const stack = [rootDir];
  while (stack.length > 0) {
    const dir = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        stack.push(fullPath);
      } else if (entry.isFile() && entry.name.endsWith('.jsonl')) {
        try {
          const stat = fs.statSync(fullPath);
          results.push({ path: fullPath, mtimeMs: stat.mtimeMs, size: stat.size });
        } catch {
          // Ignore transient files
        }
      }
    }
  }
  results.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return results.slice(0, limit);
}

function readSession(filePath, expected) {
  const fd = fs.openSync(filePath, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.uid !== process.getuid()) throw Error('Invalid session file');
    if (expected && (stat.mtimeMs!==expected.mtimeMs || stat.size!==expected.size)) throw Error('Session changed');
    return fs.readFileSync(fd,'utf8');
  } finally { fs.closeSync(fd); }
}

// Only a click may dereference the line. Never cache reply text in usage metrics.
export function readFinalReply(entry) {
  const {filePath,finalReply}=entry.parsed;
  if (!finalReply) return null;
  const row=JSON.parse(readSession(filePath,entry).split(/\r?\n/)[finalReply.line]);
  const p=row.payload;
  if (row.type!=='event_msg' || p?.type!=='task_complete' || p.turn_id!==finalReply.turn || p.error) return null;
  return p.last_agent_message;
}

/**
 * Parse a single Codex JSONL session file into structured metrics.
 * @param {string} filePath
 * @param {{ mtimeMs?: number, size?: number }} [fileStat]
 */
export function parseSessionFile(filePath, fileStat = {}) {
  const rawText = readSession(filePath);
  const lines = rawText.split(/\r?\n/);

  const state = {
    filePath,
    mtimeMs: fileStat.mtimeMs ?? 0,
    size: fileStat.size ?? rawText.length,
    threadId: null,
    cwd: null,
    originator: null,
    cliVersion: null,
    modelProvider: null,
    model: null,
    effort: null,
    modelContextWindow: 0,
    lastTokenUsage: null,
    totalTokenUsage: null,
    compactionCount: 0,
    lastCompactedAt: null,
    rateLimits: null,
    rateLimitsTs: 0,
    lastEventTs: 0,
    activeTurnStartMs: 0,
    activeTurnId: null,
    activeTurnUsage: null,
    activeTurnModel: null,
    activeTurnStartTotalOutput: 0,
    activeTurnLatestOutput: 0,
    activeTurnHasRecord: false,
    activeTurnStartStreamMs: 0,
    recentTurnSamples: [],
    lastComplete: null,
    lastTurnOutputTokens: 0,
    lastTurnTps: null,
    isGenerating: false,
    liveTps: null,
    turnCount: 0,
    stepCount: 0,
    stepBreakdown: { tool: 0, planner: 0, user: 0, compaction: 0, other: 0 },
    modelSwitchCount: 0,
    perModel: Object.create(null),
    speedSamples: [],
    ttftSamples: [],
    totalDurationMs: 0,
    activeGenMs: 0,
    contextHistory: [],
    completedTurns: [],
    requestCount: 0,
    modelDays: {},
    requestRows: [],
    currentRequests: 0,
  };

  for (const [index,line] of lines.entries()) {
    if (!line) continue;
    // Skip unrelated rows before parsing. Attachment payloads and messages are never returned.
    if (!line.includes('"token_usage_record"') && !line.includes('"event_msg"') &&
        !line.includes('"turn_context"') && !line.includes('"session_meta"') && !line.includes('"response_item"')) continue;
    let record;
    try {
      record = JSON.parse(line);
    } catch {
      continue;
    }

    const tsMs = parseTimestampMs(record.timestamp);
    if (tsMs > state.lastEventTs) state.lastEventTs = tsMs;

    const topType = record.type;
    const payload = record.payload && typeof record.payload === 'object' ? record.payload : null;
    const payloadType = payload?.type;

    if (topType === 'session_meta' && payload) {
      state.threadId = payload.id || state.threadId;
      state.cwd = payload.cwd || state.cwd;
      state.originator = payload.originator || state.originator;
      state.cliVersion = payload.cli_version || state.cliVersion;
      state.modelProvider = payload.model_provider || state.modelProvider;
      continue;
    }

    // A previous turn may finish writing telemetry after the next one starts.
    const wrongTurn = payload?.turn_id && state.activeTurnId && payload.turn_id !== state.activeTurnId;
    if (wrongTurn && (topType === 'turn_context' || (topType === 'event_msg' && payloadType === 'token_count'))) continue;

    if (topType === 'turn_context' && payload) {
      if (payload.turn_id && payload.turn_id === state.activeTurnId && payload.model) {
        state.activeTurnModel = payload.effort ? `${payload.model} (${payload.effort})` : payload.model;
      }
      const nextModel = payload.model || state.model;
      const nextEffort = payload.effort || (state.model === nextModel ? state.effort : null);
      if (state.model && nextModel && nextModel !== state.model) {
        state.modelSwitchCount += 1;
      }
      state.model = nextModel;
      state.effort = nextEffort;
      state.cwd = payload.cwd || state.cwd;
      continue;
    }

    if (topType === 'response_item' && payload) {
      state.stepCount += 1;
      if (payloadType === 'compaction') {
        state.compactionCount += 1;
        state.stepBreakdown.compaction += 1;
        state.lastCompactedAt = record.timestamp || state.lastCompactedAt;
      } else if (payloadType === 'custom_tool_call' || payloadType === 'custom_tool_call_output') {
        state.stepBreakdown.tool += 1;
      } else if (payloadType === 'message' && payload.role === 'user') {
        state.stepBreakdown.user += 1;
      } else if (payloadType === 'message' || payloadType === 'reasoning') {
        state.stepBreakdown.planner += 1;
      } else {
        state.stepBreakdown.other += 1;
      }
      continue;
    }

    if (topType === 'token_usage_record' && payload) {
      state.requestCount += 1;
      if (!wrongTurn && state.isGenerating) state.currentRequests += 1;
      const u = payload.usage;
      if (u && typeof u === 'object' && state.model && tsMs > 0 &&
          [u.input_tokens,u.output_tokens,u.cached_input_tokens,u.total_tokens].every(v => v == null || (Number.isSafeInteger(v) && v >= 0)) &&
          (u.input_tokens != null || u.output_tokens != null || u.total_tokens != null)) {
        const mKey = state.effort ? `${state.model} (${state.effort})` : state.model;
        if (!state.perModel[mKey]) {
          state.perModel[mKey] = { model: mKey, totalTokens: 0, inputTokens: 0, cachedTokens: 0, outputTokens: 0, requests: 0 };
        }
        const entry = state.perModel[mKey];
        const date = new Date(tsMs + 8 * 3600 * 1000).toISOString().slice(0,10);
        const day = state.modelDays[date] ??= Object.create(null);
        const item = day[mKey] ??= { inputTokens:0, cachedTokens:0, outputTokens:0, totalTokens:0, requests:0 };
        item.inputTokens += u.input_tokens || 0;
        item.cachedTokens += u.cached_input_tokens || 0;
        item.outputTokens += u.output_tokens || 0;
        const total = u.total_tokens ?? ((u.input_tokens ?? 0) + (u.output_tokens ?? 0));
        item.totalTokens += total;
        // Only the model, timestamp and numeric usage belong in request rows.
        state.requestRows.push({at:tsMs,model:mKey,input:u.input_tokens ?? null,
          cached:u.cached_input_tokens ?? null,output:u.output_tokens ?? null,total});
        item.requests++;
        entry.requests += 1;
        entry.inputTokens += Number(u.input_tokens ?? 0);
        entry.cachedTokens += Number(u.cached_input_tokens ?? 0);
        entry.outputTokens += Number(u.output_tokens ?? 0);
        entry.totalTokens += Number(u.total_tokens ?? (Number(u.input_tokens ?? 0) + Number(u.output_tokens ?? 0)));
      }
      if (wrongTurn || !state.isGenerating) continue;
      // A turn total is cumulative. Only sum per-request fields when no total is supplied for that field.
      const accumulated = state.activeTurnUsage ??= {};
      for (const field of ['input_tokens','output_tokens','cached_input_tokens','reasoning_output_tokens']) {
        const total = payload.turn_token_usage?.[field], delta = u?.[field];
        if (Number.isSafeInteger(total) && total >= 0) accumulated[field] = total;
        else if (Number.isSafeInteger(delta) && delta >= 0) accumulated[field] = (accumulated[field] || 0) + delta;
      }
      const turnOut = accumulated.output_tokens;
      if (Number.isFinite(turnOut) && turnOut >= 0) {
        if (!state.activeTurnHasRecord) {
          state.recentTurnSamples = [];
        }
        state.activeTurnHasRecord = true;
        state.activeTurnLatestOutput = turnOut;
        if (tsMs > 0) {
          state.recentTurnSamples.push({ tsMs, outputTokens: turnOut });
          if (state.recentTurnSamples.length > 8) state.recentTurnSamples.shift();
        }
      }
      continue;
    }

    if (topType !== 'event_msg' || !payload) continue;

    if (['task_started','turn_aborted','thread_rolled_back','user_message'].includes(payloadType)) state.finalReply=null;
    if (payloadType === 'task_started') {
      state.turnCount += 1;
      state.currentRequests = 0;
      state.activeTurnId = payload.turn_id || null;
      state.activeTurnUsage = null;
      state.activeTurnModel = null;
      state.activeTurnStartMs = tsMs || Date.now();
      state.activeTurnStartTotalOutput = Number(state.totalTokenUsage?.output_tokens ?? 0);
      state.activeTurnLatestOutput = 0;
      state.activeTurnHasRecord = false;
      state.activeTurnStartStreamMs = tsMs || 0;
      state.recentTurnSamples = [];
      if (typeof payload.model_context_window === 'number' && payload.model_context_window > 0) {
        state.modelContextWindow = payload.model_context_window;
      }
      state.isGenerating = true;
      continue;
    }

    if (payloadType === 'token_count') {
      const info = payload.info;
      if (info && typeof info === 'object') {
        if (typeof info.model_context_window === 'number' && info.model_context_window > 0) {
          state.modelContextWindow = info.model_context_window;
        }
        if (info.last_token_usage) {
          state.lastTokenUsage = info.last_token_usage;
          const ptTokens = Number(info.last_token_usage.total_tokens ?? info.last_token_usage.input_tokens ?? 0);
          if (ptTokens > 0) {
            state.contextHistory.push({ inputTokens: ptTokens });
            if (state.contextHistory.length > 24) state.contextHistory.shift();
          }
        }
        if (info.total_token_usage) {
          state.totalTokenUsage = info.total_token_usage;
          if (state.isGenerating && state.activeTurnStartMs > 0 && !state.activeTurnHasRecord) {
            const deltaOut = Number(info.total_token_usage.output_tokens ?? 0) - state.activeTurnStartTotalOutput;
            if (deltaOut > state.activeTurnLatestOutput) {
              state.activeTurnLatestOutput = deltaOut;
            }
            if (tsMs > 0 && deltaOut >= 0) {
              state.recentTurnSamples.push({ tsMs, outputTokens: deltaOut });
              if (state.recentTurnSamples.length > 8) state.recentTurnSamples.shift();
            }
          }
        }
      }
      if (payload.rate_limits) {
        const normalized = normalizeRateLimits(payload.rate_limits, record.timestamp, 'session');
        if (normalized && tsMs >= state.rateLimitsTs) {
          state.rateLimits = normalized;
          state.rateLimitsTs = tsMs;
        }
      }
      continue;
    }

    if (['task_complete','turn_aborted'].includes(payloadType) &&
        payload.turn_id && payload.turn_id !== state.activeTurnId) continue;
    if (payloadType === 'turn_aborted') {
      state.isGenerating = false;
      state.activeTurnId = null;
      state.activeTurnUsage = null;
      continue;
    }
    if (payloadType === 'task_complete') {
      state.finalReply = payload.turn_id && !payload.error && typeof payload.last_agent_message==='string' &&
        payload.last_agent_message.trim() ? {turn:payload.turn_id,line:index} : null;
      state.isGenerating = false;
      const durationMs = typeof payload.duration_ms === 'number' ? payload.duration_ms : null;
      const ttftMs = typeof payload.time_to_first_token_ms === 'number' ? payload.time_to_first_token_ms : null;
      const turnOut = state.activeTurnLatestOutput > 0
        ? state.activeTurnLatestOutput
        : Math.max(0, Number(state.totalTokenUsage?.output_tokens ?? 0) - state.activeTurnStartTotalOutput);
      const fallbackOut = turnOut;

      let genMs = 0;
      if (durationMs && ttftMs && durationMs > ttftMs) {
        genMs = durationMs - ttftMs;
      } else if (durationMs && durationMs > 0) {
        genMs = durationMs;
      } else if (tsMs > 0 && state.activeTurnStartMs > 0 && tsMs > state.activeTurnStartMs) {
        genMs = tsMs - state.activeTurnStartMs;
      }

      state.lastTurnOutputTokens = fallbackOut;
      state.lastComplete = {
        completedAt: payload.completed_at || record.timestamp || null,
        durationMs,
        ttftMs,
      };
      const tps = genMs >= 100 && fallbackOut > 0
        ? Number((fallbackOut / (genMs / 1000)).toFixed(1))
        : null;
      state.lastTurnTps = tps;
      if (!payload.error && state.activeTurnId && state.activeTurnUsage?.output_tokens > 0 && durationMs > 0) {
        state.totalDurationMs += durationMs;
        state.activeGenMs += genMs;
      }
      if (ttftMs && ttftMs > 0) state.ttftSamples.push(ttftMs / 1000);
      if (tps) {
        state.speedSamples.push(tps);
        if (state.speedSamples.length > 24) state.speedSamples.shift();
      }
      const usage = state.activeTurnUsage;
      const value = (key) => Number.isSafeInteger(usage?.[key]) && usage[key] >= 0 ? usage[key] : null;
      const input = value('input_tokens');
      const cached = value('cached_input_tokens');
      const output = value('output_tokens');
      const id = payload.turn_id || state.activeTurnId;
      if (id && state.activeTurnId === id && !payload.error) {
        state.completedTurns.push({
          id,
          model: state.activeTurnModel || state.model,
          durationSeconds: durationMs > 0 ? durationMs / 1000 : null,
          completedAt: record.timestamp,
          requests: state.currentRequests,
          turnIndex: state.turnCount,
          uncachedTokens: input !== null && cached !== null ? Math.max(0, input - cached) : null,
          thinkingTokens: value('reasoning_output_tokens'),
          responseTokens: output !== null ? output - (value('reasoning_output_tokens') || 0) : null,
          inputTokens: input,
          cachedTokens: cached,
          outputTokens: output,
          hitRate: input > 0 && cached !== null && cached <= input ? cached / input : null,
          tps: output > 0 && ttftMs >= 0 && ttftMs !== null && durationMs > ttftMs
            ? output / ((durationMs - ttftMs) / 1000)
            : null,
        });
      }
      state.activeTurnId = null;
      state.activeTurnUsage = null;
      state.activeTurnModel = null;
    }
  }

  return finalizeSessionMetrics(state);
}

function computeLiveTps(state, nowMs) {
  if (!state.isGenerating) return null;
  const fresh = nowMs - (state.mtimeMs || state.lastEventTs) <= LIVE_WINDOW_MS;
  if (!fresh) return null;

  const samples = state.recentTurnSamples;
  if (samples.length >= 2) {
    const first = samples[0];
    const last = samples[samples.length - 1];
    const dt = (last.tsMs - first.tsMs) / 1000;
    const dTok = last.outputTokens - first.outputTokens;
    if (dt >= 0.25 && dTok > 0) {
      return Number((dTok / dt).toFixed(1));
    }
  }
  if (state.activeTurnStartMs > 0 && state.activeTurnLatestOutput > 0) {
    const dt = (Math.max(nowMs, state.lastEventTs) - state.activeTurnStartMs) / 1000;
    if (dt >= 0.3) {
      return Number((state.activeTurnLatestOutput / dt).toFixed(1));
    }
  }
  return null;
}

function buildTokenMetrics(usage) {
  const input = Number(usage?.input_tokens ?? 0);
  const cached = Number(usage?.cached_input_tokens ?? 0);
  const cacheWrite = Number(usage?.cache_write_input_tokens ?? 0);
  const output = Number(usage?.output_tokens ?? 0);
  const reasoning = Number(usage?.reasoning_output_tokens ?? 0);
  const total = Number(usage?.total_tokens ?? (input + output));
  const cacheHitPercent = input > 0 ? Number(((cached / input) * 100).toFixed(1)) : 0;
  return {
    inputTokens: input,
    cachedInputTokens: cached,
    uncachedInputTokens: Math.max(0, input - cached),
    cacheWriteInputTokens: cacheWrite,
    outputTokens: output,
    reasoningOutputTokens: reasoning,
    totalTokens: total,
    cacheHitPercent,
  };
}

function finalizeSessionMetrics(state) {
  const nowMs = Date.now();
  const isFreshLive = Boolean(state.isGenerating && (nowMs - (state.mtimeMs || state.lastEventTs) <= LIVE_WINDOW_MS));
  const liveTps = isFreshLive ? computeLiveTps(state, nowMs) : null;

  const lastUsage = buildTokenMetrics(state.lastTokenUsage);
  const totalUsage = buildTokenMetrics(state.totalTokenUsage);
  const windowTokens = Number(state.modelContextWindow || 0);
  const contextUsedTokens = lastUsage.totalTokens > 0
    ? lastUsage.totalTokens
    : lastUsage.inputTokens + lastUsage.outputTokens;
  const contextPercent = windowTokens > 0
    ? Number(Math.min(100, (contextUsedTokens / windowTokens) * 100).toFixed(1))
    : 0;

  return {
    filePath: state.filePath,
    finalReply: state.finalReply ?? null,
    mtimeMs: state.mtimeMs,
    lastEventTs: state.lastEventTs,
    threadId: state.threadId,
    cwd: state.cwd,
    projectName: state.cwd ? path.basename(state.cwd) : null,
    originator: state.originator,
    cliVersion: state.cliVersion,
    modelProvider: state.modelProvider,
    model: state.model,
    effort: state.effort,
    context: {
      usedTokens: contextUsedTokens,
      windowTokens,
      usedPercent: contextPercent,
      lastUsage,
      totalUsage,
      compactionCount: state.compactionCount,
      lastCompactedAt: state.lastCompactedAt,
    },
    speed: {
      isGenerating: isFreshLive,
      liveTps,
      lastTurnTps: state.lastTurnTps,
      displayTps: liveTps ?? state.lastTurnTps,
      lastTurnOutputTokens: state.lastTurnOutputTokens,
      lastDurationMs: state.lastComplete?.durationMs ?? null,
      lastTtftMs: state.lastComplete?.ttftMs ?? null,
      lastCompletedAt: state.lastComplete?.completedAt ?? null,
    },
    rateLimits: state.rateLimits,
    rateLimitsTs: state.rateLimitsTs,
    turnCount: state.turnCount,
    stepCount: state.stepCount,
    stepBreakdown: state.stepBreakdown,
    modelSwitchCount: state.modelSwitchCount,
    perModel: state.perModel,
    modelDays: state.modelDays,
    requestRows: state.requestRows,
    speedSamples: state.speedSamples,
    ttftSamples: state.ttftSamples,
    totalDurationMs: state.totalDurationMs,
    activeGenMs: state.activeGenMs,
    contextHistory: state.contextHistory,
    completedTurns: state.completedTurns,
    requestCount: state.requestCount,
    dateKey: state.lastEventTs > 0
      ? new Date(state.lastEventTs + 8 * 3600 * 1000).toISOString().slice(0, 10)
      : new Date((state.mtimeMs || Date.now()) + 8 * 3600 * 1000).toISOString().slice(0, 10),
  };
}

/**
 * Incrementally monitors Codex JSONL session logs and exposes snapshots.
 */
export class SessionMonitor {
  /**
   * @param {{ sessionsDir?: string }} [options]
   */
  constructor(options = {}) {
    this.sessionsDir = options.sessionsDir || DEFAULT_SESSIONS_DIR;
    this.modelsCachePath = options.modelsCachePath || DEFAULT_MODELS_CACHE_PATH;
    this.cache = new Map();
    this.liveRateLimitsOverride = null;
  }

  /**
   * Store fresh rate limits fetched from `codex app-server`.
   * @param {object | null} rateLimits
   */
  setLiveRateLimits(rateLimits) {
    if (rateLimits) {
      this.liveRateLimitsOverride = rateLimits;
    }
  }

  scan(thread) {
    // Desktop usage totals include older and cross-midnight sessions. Only stat
    // the active file between index sweeps, including threads outside the last 100.
    const desktop = thread !== undefined;
    if (desktop && (!this.files || Date.now() - this.indexTime > 30000 || this.thread !== thread)) {
      try {
        fs.accessSync(this.sessionsDir,fs.constants.R_OK | fs.constants.X_OK);
        this.readable = fs.statSync(this.sessionsDir).isDirectory();
      } catch { this.readable = false; }
      this.files = collectJsonlFiles(this.sessionsDir, Infinity);
      this.indexTime = Date.now();
      this.thread = thread;
    }
    const files = desktop ? this.files : collectJsonlFiles(this.sessionsDir);
    if (thread) {
      const active = files.find(file=>file.path.endsWith('-' + thread + '.jsonl'));
      if (active) {
        let stat;
        try { stat = fs.lstatSync(active.path, {throwIfNoEntry:false}); }
        catch { /* The active log became unreadable. Evict any previous snapshot. */ }
        if (stat?.isFile()) Object.assign(active,{mtimeMs:stat.mtimeMs,size:stat.size});
        else {
          this.cache.delete(active.path);
          files.splice(files.indexOf(active),1);
        }
      } else this.indexTime = Math.min(this.indexTime,Date.now()-25000);
    }
    const activePaths = new Set();
    const sessions = [];

    for (const file of files) {
      activePaths.add(file.path);
      const cached = this.cache.get(file.path);
      if (cached && cached.mtimeMs === file.mtimeMs && cached.size === file.size) {
        const {speed} = cached.parsed;
        if (speed.isGenerating && Date.now() - file.mtimeMs > LIVE_WINDOW_MS) {
          cached.parsed = {...cached.parsed, speed:{...speed,isGenerating:false,liveTps:null,displayTps:speed.lastTurnTps}};
        }
        sessions.push(cached.parsed);
        continue;
      }
      try {
        const parsed = parseSessionFile(file.path, file);
        this.cache.set(file.path, { mtimeMs: file.mtimeMs, size: file.size, parsed });
        sessions.push(parsed);
      } catch {
        this.cache.delete(file.path);
      }
    }

    for (const key of this.cache.keys()) {
      if (!activePaths.has(key)) {
        this.cache.delete(key);
      }
    }

    this.skippedFiles = files.length - sessions.length;
    sessions.sort((a, b) => (b.mtimeMs || b.lastEventTs) - (a.mtimeMs || a.lastEventTs));
    return sessions;
  }

  /**
   * Build the dashboard payload for the active thread, live UI context, or latest session.
   * @param {string | null} [activeThreadId]
   * @param {object | null} [uiContext]
   */
  getSnapshot(activeThreadId = null, uiContext = null) {
    const sessions = this.scan();
    const modelMap = loadModelContextMap(this.modelsCachePath);
    const effectiveThreadId = activeThreadId || uiContext?.threadId || null;

    let matched = null;
    let matchMode = 'none';

    if (effectiveThreadId) {
      matched = sessions.find((s) => s.threadId === effectiveThreadId) || null;
      if (matched) matchMode = 'thread';
    }

    const uiMode = uiContext?.mode ? String(uiContext.mode).toLowerCase() : '';
    const isChatGptMode = uiMode.includes('chatgpt');

    if (!matched && !isChatGptMode && !uiContext?.model && sessions.length > 0) {
      matched = sessions.find((s) => s.context.windowTokens > 0 || s.context.usedTokens > 0) || sessions[0];
      matchMode = effectiveThreadId ? 'latest-fallback' : 'latest';
    }

    if (!matched && !isChatGptMode && uiContext?.model && sessions.length > 0) {
      const latest = sessions.find((s) => s.context.windowTokens > 0 || s.context.usedTokens > 0) || sessions[0];
      const latestModelKey = normalizeModelKey(latest?.model);
      const uiModelKey = normalizeModelKey(uiContext.model);
      if (latest && latestModelKey && uiModelKey && latestModelKey === uiModelKey) {
        matched = latest;
        matchMode = 'latest';
      }
    }

    let globalRateLimits = null;
    let globalRateLimitsTs = 0;
    for (const s of sessions) {
      if (s.rateLimits && s.rateLimitsTs >= globalRateLimitsTs) {
        globalRateLimits = s.rateLimits;
        globalRateLimitsTs = s.rateLimitsTs;
      }
    }

    let rateLimits = matched?.rateLimits || globalRateLimits;
    if (globalRateLimits && (!matched?.rateLimits || globalRateLimitsTs > matched.rateLimitsTs)) {
      rateLimits = globalRateLimits;
    }

    if (this.liveRateLimitsOverride) {
      const overrideTs = parseTimestampMs(this.liveRateLimitsOverride.updatedAt);
      if (!rateLimits || overrideTs >= globalRateLimitsTs) {
        rateLimits = this.liveRateLimitsOverride;
      }
    }

    let sessionPayload = null;
    if (matched) {
      const liveInfo = uiContext?.model ? lookupModelInfo(uiContext.model, modelMap) : null;
      const resolvedModel = uiContext?.model || matched.model;
      const resolvedEffort = uiContext?.effort || matched.effort;
      const resolvedWindow = liveInfo?.contextWindow || matched.context.windowTokens;
      const resolvedUsed = matched.context.usedTokens;
      const resolvedPct = resolvedWindow > 0
        ? Number(Math.min(100, (resolvedUsed / resolvedWindow) * 100).toFixed(1))
        : matched.context.usedPercent;

      sessionPayload = {
        threadId: matched.threadId,
        threadTitle: uiContext?.threadTitle || null,
        projectName: matched.projectName,
        cwd: matched.cwd,
        model: resolvedModel,
        effort: resolvedEffort,
        cliVersion: matched.cliVersion,
        dataSource: 'jsonl',
        context: {
          ...matched.context,
          windowTokens: resolvedWindow,
          usedPercent: resolvedPct,
        },
        speed: matched.speed,
      };
    } else if (uiContext && (uiContext.model || typeof uiContext.domContextTokens === 'number')) {
      const info = lookupModelInfo(uiContext.model, modelMap);
      const windowTokens = info?.contextWindow || 272000;
      const usedTokens = Math.max(0, Math.round(Number(uiContext.domContextTokens || 0)));
      const ratio = windowTokens > 0 ? Math.min(1, usedTokens / windowTokens) : 0;
      const usedPercent = ratio > 0
        ? Number((ratio * 100).toFixed(ratio < 0.01 ? 2 : 1))
        : 0;
      const domTps = typeof uiContext.domTps === 'number' && Number.isFinite(uiContext.domTps)
        ? uiContext.domTps
        : null;
      const domDur = typeof uiContext.domLastDurationMs === 'number' && Number.isFinite(uiContext.domLastDurationMs)
        ? uiContext.domLastDurationMs
        : null;

      matchMode = 'live-ui';
      sessionPayload = {
        threadId: effectiveThreadId,
        threadTitle: uiContext.threadTitle || null,
        projectName: null,
        cwd: null,
        model: uiContext.model || 'Codex',
        effort: uiContext.effort || null,
        cliVersion: null,
        dataSource: 'dom-estimate',
        context: {
          usedTokens,
          windowTokens,
          usedPercent,
          lastUsage: buildTokenMetrics({ input_tokens: usedTokens, total_tokens: usedTokens }),
          totalUsage: buildTokenMetrics({ input_tokens: usedTokens, total_tokens: usedTokens }),
          compactionCount: 0,
          lastCompactedAt: null,
        },
        speed: {
          isGenerating: Boolean(uiContext.domIsGenerating),
          phase: uiContext.domPhase || null,
          liveTps: uiContext.domIsGenerating ? domTps : null,
          lastTurnTps: !uiContext.domIsGenerating ? domTps : null,
          displayTps: domTps,
          lastTurnOutputTokens: 0,
          lastDurationMs: domDur,
          lastTtftMs: null,
          lastCompletedAt: null,
        },
      };
    }

    return {
      updatedAt: new Date().toISOString(),
      matchMode,
      activeThreadId: effectiveThreadId,
      sessionCount: sessions.length,
      session: sessionPayload,
      rateLimits,
    };
  }
}
