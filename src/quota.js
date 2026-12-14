import { fetchLiveRateLimits } from './rate-limit-client.js';

export function publicQuota(data) {
  if (!data || data.limitId !== 'codex') return null;
  const windows = [data.primary, data.secondary]
    .filter(w => w && Number.isFinite(w.remainingPercent))
    .map(({ windowMinutes, remainingPercent, resetsAt }) => ({
      minutes: windowMinutes, remaining: remainingPercent, reset: resetsAt,
    }));
  return windows.length ? { windows, updated: Date.parse(data.updatedAt) } : null;
}

export class QuotaStore {
  constructor(read = fetchLiveRateLimits, clock = Date.now) {
    this.read = read;
    this.clock = clock;
    this.lastAttempt = -Infinity;
    this.value = null;
    this.failed = false;
  }

  snapshot() {
    return {
      windows: this.value?.windows ?? [],
      updated: this.value?.updated ?? null,
      failed: this.failed,
      pending: !!this.pending,
    };
  }

  async get(force = false) {
    const age = this.clock() - this.lastAttempt;
    if (!this.pending && (age < 0 || age >= (force ? 5000 : 60000))) {
      this.lastAttempt = this.clock();
      this.pending = Promise.resolve().then(() => this.read({ timeoutMs: 12000 }))
        .then(publicQuota).catch(() => null).then(next => {
          this.failed = !next;
          if (next) this.value = next;
        }).finally(() => { this.pending = null; });
    }
    await this.pending;
    return this.snapshot();
  }
}
