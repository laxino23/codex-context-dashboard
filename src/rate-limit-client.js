import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { normalizeRateLimits } from './session-parser.js';

const BUNDLED_CODEX_BIN = '/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex';

function resolveCodexBinary() {
  if (fs.existsSync(BUNDLED_CODEX_BIN)) {
    return BUNDLED_CODEX_BIN;
  }
  return 'codex';
}

/**
 * Fetch live account rate limits via `codex app-server --listen stdio://`.
 * Return null on error or timeout. The UI marks retained data as stale.
 * @param {{ timeoutMs?: number, bin?: string }} [options]
 * @returns {Promise<object | null>}
 */
export function fetchLiveRateLimits(options = {}) {
  const timeoutMs = options.timeoutMs ?? 4000;
  const bin = options.bin || resolveCodexBinary();

  return new Promise((resolve) => {
    let settled = false;
    let child = null;
    let buffer = '';

    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (child && !child.killed) {
        try {
          child.kill('SIGTERM');
        } catch {
          // Ignore kill error
        }
      }
      resolve(value);
    };

    const timer = setTimeout(() => finish(null), timeoutMs);

    try {
      child = spawn(bin, ['app-server', '--listen', 'stdio://'], {
        stdio: ['pipe', 'pipe', 'ignore'],
      });
    } catch {
      finish(null);
      return;
    }

    child.stdin.on('error', () => finish(null));
    child.on('error', () => finish(null));
    child.on('exit', () => finish(null));

    child.stdout.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        if (!line.trim()) continue;
        let msg;
        try {
          msg = JSON.parse(line);
        } catch {
          continue;
        }

        if (msg.id === 1 && msg.result) {
          try {
            child.stdin.write(
              JSON.stringify({ jsonrpc: '2.0', method: 'initialized', params: {} }) + '\n'
            );
            child.stdin.write(
              JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'account/rateLimits/read', params: {} }) + '\n'
            );
          } catch {
            finish(null);
          }
          continue;
        }

        if (msg.id === 2) {
          const rawLimits = msg.result?.rateLimitsByLimitId?.codex || msg.result?.rateLimits || null;
          if (!rawLimits) {
            finish(null);
            return;
          }
          const normalized = normalizeRateLimits(
            {
              ...rawLimits,
              resetCreditsAvailable: msg.result?.rateLimitResetCredits?.availableCount ?? null,
            },
            new Date().toISOString(),
            'app-server'
          );
          finish(normalized);
          return;
        }
      }
    });

    try {
      child.stdin.write(
        JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            clientInfo: { name: 'codex-context-dashboard', version: '0.1.0' },
            capabilities: {},
          },
        }) + '\n'
      );
    } catch {
      finish(null);
    }
  });
}
