import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
export async function ownedByChatGPT(port) {
  const opts = { timeout: 2000 };
  try {
    const { stdout } = await run('/usr/sbin/lsof', ['-nP', '-Fpn', '-iTCP:' + port, '-sTCP:LISTEN'], opts);
    const fields = stdout.trim().split('\n');
    const listeners = fields.filter(row=>row.startsWith('n'));
    if (!listeners.length || listeners.some(row=>row !== 'n127.0.0.1:' + port)) return false;
    const ids = fields.filter(row=>/^p\d+$/.test(row)).map(row=>row.slice(1));
    if (!ids.length) return false;
    const rows = await run('/bin/ps', ['-p', ids.join(','), '-o', 'pid=,ppid=,comm='], opts);
    const entries = rows.stdout.trim().split('\n').map(line => line.trim().match(/^(\d+)\s+(\d+)\s+(.+)$/));
    const main = entries.find(row => row?.[3] === '/Applications/ChatGPT.app/Contents/MacOS/ChatGPT');
    // The signed desktop helper can inherit the parent's listening descriptor.
    return !!main && entries.length === ids.length && entries.every(row => row === main ||
      (row?.[2] === main[1] && row[3] === process.env.HOME + '/.codex/computer-use/Codex Computer Use.app/Contents/MacOS/SkyComputerUseService'));
  } catch { return false; }
}

export function validTarget(target, port) {
  if (target.type !== 'page') return false;
  try {
    const page = new URL(target.url);
    const ws = new URL(target.webSocketDebuggerUrl);
    return page.protocol === 'app:' && page.host === '-' && !page.username && !page.password &&
      ['/','/index.html'].includes(page.pathname) && !ws.username && !ws.password &&
      !/overlay|worker|avatar|devtools/i.test(decodeURIComponent(page.href)) &&
      ws.protocol === 'ws:' && ws.host === '127.0.0.1:' + port &&
      /^\/devtools\/page\/[a-z0-9-]+$/i.test(ws.pathname) && !ws.search && !ws.hash;
  } catch { return false; }
}

// The local renderer can submit a temporary side question. Never log renderer payloads.
export class CdpClient {
  constructor(options) {
    Object.assign(this, options);
    this.connected = this.mounted = this.stopped = false;
    this.pending = new Map();
    this.seq = 0;
  }

  async discoverTarget() {
    if (!await ownedByChatGPT(this.port)) throw Error('Waiting for local ChatGPT');
    const res = await fetch('http://127.0.0.1:' + this.port + '/json/list', {
      signal: AbortSignal.timeout(1800), redirect: 'error',
    });
    if (!res.ok) throw Error('Waiting for ChatGPT');
    const pages = (await res.json()).filter(t => validTarget(t, this.port));
    return pages.find(t => /index\.html|^app:\/\/-\/(?:$|\?)/.test(t.url)) ?? pages[0];
  }

  async connect() {
    const target = await this.discoverTarget();
    if (!target || this.stopped || !await ownedByChatGPT(this.port)) throw Error('Waiting for desktop page');
    const ws = this.ws = new WebSocket(target.webSocketDebuggerUrl);
    ws.addEventListener('error', () => {});
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Connection timed out')), 4000);
      ws.onopen = () => { clearTimeout(timer); resolve(); };
      ws.onerror = () => { clearTimeout(timer); reject(Error('Connection failed')); };
    });
    ws.onmessage = event => {
      if (ws !== this.ws) return;
      let msg;
      try { msg = JSON.parse(event.data); } catch { return; }
      if (!Number.isSafeInteger(msg?.id)) return;
      const request = this.pending.get(msg.id);
      if (!request) return;
      clearTimeout(request.timer);
      this.pending.delete(msg.id);
      if (msg.error || msg.result?.exceptionDetails) request.reject(Error('Renderer rejected dashboard'));
      else request.resolve(msg.result?.result?.value);
    };
    ws.onclose = () => { if (ws === this.ws) this.disconnect(); };
  }

  evaluate(code) {
    return new Promise((resolve, reject) => {
      if (this.ws?.readyState !== WebSocket.OPEN) return reject(Error('Socket closed'));
      const id = ++this.seq;
      const expression = 'location.protocol === "app:" && location.host === "-" && ["/","/index.html"].includes(location.pathname) && !/overlay|worker|avatar|devtools/i.test(decodeURIComponent(location.href)) && (' + code + ')';
      this.ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }));
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(Error('Renderer timeout'));
      }, 4000);
      this.pending.set(id, { resolve, reject, timer });
    });
  }

  disconnect() {
    if (this.mounted || this.connected) this.onUnmount?.();
    this.connected = this.mounted = false;
    const socket = this.ws;
    this.ws = null;
    socket?.close();
    for (const item of this.pending.values()) {
      clearTimeout(item.timer);
      item.reject(Error('Disconnected'));
    }
    this.pending.clear();
  }

  startReconnectLoop() {
    const tick = async () => {
      try {
        if (!this.ws) await this.connect();
        let status = await this.evaluate('window.__codexQuota?.status()');
        if (status?.version !== this.version) status = await this.evaluate(this.getBundleCode());
        if (status?.version !== this.version) throw Error('Widget unavailable');
        this.lastError = null;
        this.connected = true;
        this.mounted = status.mounted;
        if (!status.mounted) this.onMissingComposer?.();
        if (status.mounted) {
          const value = await this.onRpc('metrics', status);
          if (!this.stopped) {
            await this.evaluate('window.__codexQuota?.update(' + JSON.stringify(value) + ')');
            this.onRendered?.(status);
          }
        }
      } catch (error) {
        this.disconnect();
        this.lastError = error.message;
      }
      if (this.previous !== this.connected || this.previousMounted !== this.mounted || this.previousError !== this.lastError) {
        this.previousMounted = this.mounted;
        this.previous = this.connected;
        this.previousError = this.lastError;
        this.onStatusChange(this);
      }
      if (!this.stopped) this.timer = setTimeout(tick, this.connected ? 1000 : 3000);
    };
    void tick();
  }

  async cleanup() {
    this.stopped = true;
    clearTimeout(this.timer);
    if (this.connected) await this.evaluate('window.__codexQuota?.dispose()').catch(() => {});
    this.disconnect();
  }
}
