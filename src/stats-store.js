import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DEFAULT_STATS_PATH = path.join(os.homedir(), '.codex', 'codex-dashboard-stats.json');

function localDateKey(ts = Date.now()) {
  const d = new Date(ts + 8 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}

function emptyStore() {
  return {
    version: 1,
    byDate: {},
    threads: {},
  };
}

/**
 * Persistent store for model switches, speed sparkline history, context trend,
 * completed reply footers, and daily/monthly online usage aggregation.
 */
export class StatsStore {
  /**
   * @param {{ filePath?: string }} [options]
   */
  constructor(options = {}) {
    this.filePath = options.filePath || DEFAULT_STATS_PATH;
    this.data = this.load();
    this.dirty = false;
    this.saveTimer = null;
  }

  load() {
    try {
      if (!fs.existsSync(this.filePath)) return emptyStore();
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
      if (!parsed || typeof parsed !== 'object') return emptyStore();
      return {
        version: 1,
        byDate: parsed.byDate && typeof parsed.byDate === 'object' ? parsed.byDate : {},
        threads: parsed.threads && typeof parsed.threads === 'object' ? parsed.threads : {},
      };
    } catch {
      return emptyStore();
    }
  }

  scheduleSave() {
    this.dirty = true;
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.flushSync();
    }, 4000);
  }

  flushSync() {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (!this.dirty) return;
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(this.filePath, JSON.stringify(this.data, null, 2));
      this.dirty = false;
    } catch {
      // Ignore write error
    }
  }

  ensureThread(threadId) {
    if (!this.data.threads[threadId]) {
      this.data.threads[threadId] = {
        currentModel: null,
        switchCount: 0,
        perModel: {},
        lastUsedTokens: 0,
        lastRunning: false,
        recentTps: [],
        peakTps: null,
        ttftSamples: [],
        contextHistory: [],
        completedTurns: [],
      };
    }
    return this.data.threads[threadId];
  }

  ensureDateModel(dateKey, modelName) {
    if (!this.data.byDate[dateKey]) {
      this.data.byDate[dateKey] = { models: {} };
    }
    if (!this.data.byDate[dateKey].models[modelName]) {
      this.data.byDate[dateKey].models[modelName] = {
        total: 0,
        requests: 0,
        uncached: 0,
        cacheRead: 0,
        cacheWrite: 0,
        output: 0,
      };
    }
    return this.data.byDate[dateKey].models[modelName];
  }

  /**
   * Record live DOM telemetry for an online / ChatGPT Work conversation.
   * @param {string | null} threadId
   * @param {object | null} telemetry
   */
  ingestTelemetry(threadId, telemetry) {
    if (!threadId || !telemetry || typeof telemetry !== 'object') return;
    const t = this.ensureThread(threadId);
    const modelLabel = telemetry.model
      ? telemetry.effort
        ? `${telemetry.model} (${telemetry.effort})`
        : telemetry.model
      : null;

    let changed = false;
    if (modelLabel) {
      if (t.currentModel && t.currentModel !== modelLabel) {
        t.switchCount += 1;
        changed = true;
      }
      if (t.currentModel !== modelLabel) {
        t.currentModel = modelLabel;
        changed = true;
      }
      if (!t.perModel[modelLabel]) {
        t.perModel[modelLabel] = {
          model: modelLabel,
          totalTokens: 0,
          inputTokens: 0,
          outputTokens: 0,
          cachedTokens: 0,
          requests: 0,
        };
        changed = true;
      }
    }

    const usedTokens = Math.max(0, Math.round(Number(telemetry.usedTokens || 0)));
    const deltaTokens = usedTokens > t.lastUsedTokens ? usedTokens - t.lastUsedTokens : 0;
    if (usedTokens > 0 && usedTokens !== t.lastUsedTokens) {
      t.lastUsedTokens = usedTokens;
      const lastPoint = t.contextHistory[t.contextHistory.length - 1];
      if (!lastPoint || Math.abs(lastPoint.inputTokens - usedTokens) >= 40) {
        t.contextHistory.push({ inputTokens: usedTokens, ts: Date.now() });
        if (t.contextHistory.length > 24) t.contextHistory.shift();
      }
      changed = true;
    }

    if (deltaTokens > 0 && modelLabel) {
      const m = t.perModel[modelLabel];
      m.totalTokens += deltaTokens;
      m.inputTokens += deltaTokens;
      const dateEntry = this.ensureDateModel(localDateKey(), modelLabel);
      dateEntry.total += deltaTokens;
      dateEntry.uncached += deltaTokens;
      changed = true;
    }

    const activeTps = telemetry.isRunning ? telemetry.liveTps : telemetry.lastTurnTps;
    if (typeof activeTps === 'number' && Number.isFinite(activeTps) && activeTps > 0) {
      const lastTps = t.recentTps[t.recentTps.length - 1];
      if (lastTps !== activeTps) {
        t.recentTps.push(activeTps);
        if (t.recentTps.length > 24) t.recentTps.shift();
        changed = true;
      }
      if (!t.peakTps || activeTps > t.peakTps) {
        t.peakTps = activeTps;
        changed = true;
      }
    }

    if (telemetry.isRunning && !t.lastRunning && modelLabel) {
      t.perModel[modelLabel].requests += 1;
      this.ensureDateModel(localDateKey(), modelLabel).requests += 1;
      changed = true;
    }

    if (!telemetry.isRunning && t.lastRunning) {
      if (typeof telemetry.ttftSeconds === 'number' && telemetry.ttftSeconds > 0) {
        t.ttftSamples.push(telemetry.ttftSeconds);
        if (t.ttftSamples.length > 24) t.ttftSamples.shift();
      }
      const outTok = Math.max(0, Math.round(Number(telemetry.lastOutputTokens || 0)));
      if (modelLabel && outTok > 0) {
        t.perModel[modelLabel].outputTokens += outTok;
        this.ensureDateModel(localDateKey(), modelLabel).output += outTok;
      }
      changed = true;
    }

    t.lastRunning = Boolean(telemetry.isRunning);

    if (changed) {
      this.scheduleSave();
    }
  }

  getThreadStats(threadId) {
    if (!threadId) return null;
    return this.data.threads[threadId] || null;
  }

  getDailyModelsMap() {
    return this.data.byDate || {};
  }
}
