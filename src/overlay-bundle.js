import { INLINE_BAR_CSS, PORTAL_CSS } from './overlay-styles.js';

/**
 * Generate the self-contained IIFE bundle injected into the ChatGPT/Codex Electron renderer.
 * Embeds a slim Shadow DOM status strip directly inside the composer card and keeps the
 * expandable detail popover in a body-mounted portal with click-outside dismissal.
 * @param {string} version
 * @returns {string}
 */
export function createOverlayBundle(version = '0.2.0') {
  return `(() => {
  const VERSION = ${JSON.stringify(version)};
  const PORTAL_HOST_ID = 'codex-context-dashboard-host';
  const INLINE_HOST_ID = 'codex-dashboard-inline-host';
  const INLINE_CSS = ${JSON.stringify(INLINE_BAR_CSS)};
  const PORTAL_CSS_TEXT = ${JSON.stringify(PORTAL_CSS)};

  if (window.__CODEX_DASHBOARD_VERSION__ === VERSION && document.getElementById(PORTAL_HOST_ID)) {
    return;
  }
  if (typeof window.__CODEX_DASHBOARD_UNMOUNT__ === 'function') {
    try { window.__CODEX_DASHBOARD_UNMOUNT__(); } catch {}
  }

  window.__CODEX_DASHBOARD_VERSION__ = VERSION;

  // 1) Portal host on document.body (for expandable popover & toast so composer overflow never clips them)
  const portalHost = document.createElement('div');
  portalHost.id = PORTAL_HOST_ID;
  portalHost.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483640;';
  const portalShadow = portalHost.attachShadow({ mode: 'open' });
  const portalStyle = document.createElement('style');
  portalStyle.textContent = PORTAL_CSS_TEXT;

  const portalRoot = document.createElement('div');
  portalRoot.className = 'cd-portal';
  portalRoot.setAttribute('data-theme', 'dark');
  portalRoot.innerHTML = \`
    <div class="cd-toast" id="cd-toast"></div>
    <div class="cd-popover" id="cd-popover">
      <div class="cd-head">
        <div class="cd-title-wrap">
          <span class="cd-dot" id="cd-pop-dot"></span>
          <span class="cd-model" id="cd-model">Codex</span>
          <span class="cd-badge" id="cd-effort">-</span>
          <span class="cd-badge" id="cd-match">实时同步</span>
        </div>
        <div class="cd-head-actions">
          <button class="cd-icon-btn" id="cd-refresh" title="刷新配额">↻</button>
          <button class="cd-icon-btn" id="cd-close" title="收起">✕</button>
        </div>
      </div>

      <div class="cd-section">
        <div class="cd-sec-row">
          <span class="cd-sec-title">上下文窗口</span>
          <span class="cd-sec-strong" id="cd-ctx-detail">0 / 0 (0%)</span>
        </div>
        <div class="cd-stack-bar" id="cd-stack-bar">
          <div class="cd-seg-cached" id="cd-seg-cached" style="width:0%"></div>
          <div class="cd-seg-uncached" id="cd-seg-uncached" style="width:0%"></div>
          <div class="cd-seg-output" id="cd-seg-output" style="width:0%"></div>
        </div>
        <div class="cd-legend" id="cd-legend-jsonl">
          <span><i class="cd-swatch" style="background:var(--cd-green)"></i>缓存 <b id="cd-lg-cached">0</b></span>
          <span><i class="cd-swatch" style="background:var(--cd-blue)"></i>新输入 <b id="cd-lg-uncached">0</b></span>
          <span><i class="cd-swatch" style="background:var(--cd-violet)"></i>输出 <b id="cd-lg-output">0</b></span>
        </div>
        <div class="cd-sec-row" id="cd-row-jsonl-meta" style="font-size:11px;color:var(--cd-muted)">
          <span>缓存命中率: <b id="cd-cache-hit" style="color:var(--cd-fg)">-</b></span>
          <span>已压缩: <b id="cd-compacts" style="color:var(--cd-fg)">0</b> 次</span>
        </div>
        <div id="cd-row-dom-note" style="display:none;font-size:11px;color:var(--cd-muted)">
          当前为桌面端在线对话，按当前模型窗口实时估算上下文占用。
        </div>
        <button class="cd-primary-btn" id="cd-compact-pop">⚡ 立即压缩上下文 (/compact)</button>
      </div>

      <div class="cd-section">
        <div class="cd-sec-row">
          <span class="cd-sec-title">生成速度与 Token 统计</span>
          <span class="cd-badge" id="cd-speed-state">空闲</span>
        </div>
        <div class="cd-kpi-grid">
          <div class="cd-kpi"><span class="cd-kpi-k">生成速度</span><span class="cd-kpi-v" id="cd-kpi-tps">-</span></div>
          <div class="cd-kpi"><span class="cd-kpi-k">首字延迟</span><span class="cd-kpi-v" id="cd-kpi-ttft">-</span></div>
          <div class="cd-kpi"><span class="cd-kpi-k">上轮耗时</span><span class="cd-kpi-v" id="cd-kpi-dur">-</span></div>
        </div>
        <div class="cd-sec-row" id="cd-row-tot-tokens" style="font-size:11px;color:var(--cd-muted)">
          <span>累计输入: <b id="cd-tot-in" style="color:var(--cd-fg)">0</b></span>
          <span>累计输出: <b id="cd-tot-out" style="color:var(--cd-fg)">0</b></span>
          <span>推理: <b id="cd-tot-reason" style="color:var(--cd-fg)">0</b></span>
        </div>
      </div>

      <div class="cd-section">
        <div class="cd-sec-row">
          <span class="cd-sec-title">账号配额用量</span>
          <span class="cd-badge" id="cd-plan">-</span>
        </div>
        <div id="cd-quota-rows" style="display:flex;flex-direction:column;gap:7px;"></div>
      </div>
    </div>
  \`;
  portalShadow.appendChild(portalStyle);
  portalShadow.appendChild(portalRoot);
  document.body.appendChild(portalHost);

  // 2) Inline Shadow DOM host (embedded directly inside ComposerLayoutRoot)
  const inlineHost = document.createElement('div');
  inlineHost.id = INLINE_HOST_ID;
  const inlineShadow = inlineHost.attachShadow({ mode: 'open' });
  const inlineStyle = document.createElement('style');
  inlineStyle.textContent = INLINE_CSS;

  const inlineBar = document.createElement('div');
  inlineBar.className = 'cd-bar';
  inlineBar.setAttribute('data-theme', 'dark');
  inlineBar.title = '点击展开/收起详细仪表盘';
  inlineBar.innerHTML = \`
    <div class="cd-group">
      <span class="cd-item">
        <span class="cd-dot" id="cd-in-ctx-dot"></span>
        <span class="cd-model-chip" id="cd-in-model">GPT-6.2 Sol</span>
      </span>
      <span class="cd-sep"></span>
      <span class="cd-item">
        <span>CTX</span>
        <span class="cd-mini-track"><span class="cd-mini-fill" id="cd-in-ctx-fill" style="width:0%"></span></span>
        <b id="cd-in-ctx">--</b>
      </span>
      <span class="cd-sep"></span>
      <span class="cd-item">
        <span class="cd-dot" id="cd-in-spd-dot"></span>
        <b id="cd-in-spd">-- tok/s</b>
      </span>
    </div>
    <div class="cd-group" style="flex-shrink:0;">
      <span class="cd-item"><span id="cd-in-q-lbl">额度</span> <b id="cd-in-q">--</b></span>
      <button class="cd-compact-btn" id="cd-in-compact" title="向当前对话发送 /compact 压缩上下文">压缩</button>
    </div>
  \`;
  inlineShadow.appendChild(inlineStyle);
  inlineShadow.appendChild(inlineBar);

  const $p = (id) => portalShadow.getElementById(id);
  const $i = (id) => inlineShadow.getElementById(id);

  let latestData = null;
  let popoverOpen = false;
  let mountedComposer = null;
  let savedBorderRadius = null;
  let lastUiContextKey = '';
  let lastUiSentTs = 0;

  let streamTrack = {
    threadKey: '',
    isStreaming: false,
    startMs: 0,
    lastTokens: 0,
    lastGrowthMs: 0,
    burstSamples: [],
    activeGenMs: 0,
    activeGenTokens: 0,
    lastSampleTs: 0,
    liveTps: null,
    lastTurnTps: null,
    lastDurationMs: null,
    phase: 'idle',
  };

  function sendAction(payload) {
    try {
      if (typeof window.__codexDashboardAction === 'function') {
        window.__codexDashboardAction(JSON.stringify(payload));
        return;
      }
      if (typeof window.__codexDashboardLocalAction === 'function') {
        window.__codexDashboardLocalAction(payload);
      }
    } catch {}
  }

  let toastTimer = null;
  function showToast(text) {
    const el = $p('cd-toast');
    if (!el) return;
    el.textContent = text;
    el.classList.add('show');
    updatePortalPosition();
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  function fmtTok(n) {
    const v = Number(n || 0);
    if (v >= 1_000_000) return (v / 1_000_000).toFixed(2) + 'M';
    if (v >= 1_000) return (v / 1_000).toFixed(1) + 'k';
    return String(Math.round(v));
  }

  function fmtDuration(ms) {
    if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return '-';
    if (ms < 1000) return Math.round(ms) + 'ms';
    return (ms / 1000).toFixed(1) + 's';
  }

  function fmtReset(resetsAt) {
    if (!resetsAt) return '';
    const diffSec = Math.max(0, Math.floor(resetsAt - Date.now() / 1000));
    const days = Math.floor(diffSec / 86400);
    const hours = Math.floor((diffSec % 86400) / 3600);
    const mins = Math.floor((diffSec % 3600) / 60);
    if (days > 0) return days + '天' + hours + '小时后重置';
    if (hours > 0) return hours + '小时' + mins + '分后重置';
    return mins + '分钟后重置';
  }

  function toneClass(pct, invertRemain = false) {
    if (invertRemain) {
      if (pct <= 10) return 'red';
      if (pct <= 25) return 'amber';
      return '';
    }
    if (pct >= 80) return 'red';
    if (pct >= 55) return 'amber';
    return '';
  }

  function detectTheme() {
    const html = document.documentElement;
    const attrTheme = html.getAttribute('data-theme') || document.body.getAttribute('data-theme');
    let theme = null;
    if (attrTheme === 'light' || attrTheme === 'dark') {
      theme = attrTheme;
    } else if (html.classList.contains('dark')) {
      theme = 'dark';
    } else {
      try {
        const bg = getComputedStyle(document.body).backgroundColor;
        const m = bg.match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/);
        if (m) {
          const lum = (0.299 * +m[1] + 0.587 * +m[2] + 0.114 * +m[3]) / 255;
          theme = lum > 0.55 ? 'light' : 'dark';
        }
      } catch {}
    }
    if (theme) {
      portalRoot.setAttribute('data-theme', theme);
      inlineBar.setAttribute('data-theme', theme);
    }
  }

  function isVisible(el) {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return r.width > 80 && r.height > 18 && r.bottom > 0 && r.top < window.innerHeight;
  }

  function findComposerInput() {
    const candidates = [
      ...document.querySelectorAll('textarea, [contenteditable="true"], [role="textbox"]')
    ].filter((el) => {
      if (portalHost.contains(el) || inlineHost.contains(el)) return false;
      if (el.disabled || el.getAttribute('aria-disabled') === 'true') return false;
      return isVisible(el);
    });
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom);
    return candidates[0];
  }

  function findComposerContainer(input) {
    if (!input) return null;
    const explicit = input.closest('[class*="ComposerLayoutRoot"]');
    if (explicit && isVisible(explicit)) return explicit;

    const inputRect = input.getBoundingClientRect();
    const maxBoxW = Math.min(window.innerWidth * 0.92, inputRect.width + 260);
    let best = null;
    let cur = input.parentElement;
    while (cur && cur !== document.body) {
      const r = cur.getBoundingClientRect();
      if (r.height > 340 || r.width > maxBoxW) {
        if (best) break;
      } else if (r.width >= 300 && r.height >= 40) {
        best = cur;
      }
      cur = cur.parentElement;
    }
    return best;
  }

  function restoreComposerRadius() {
    if (mountedComposer && savedBorderRadius !== null) {
      try {
        mountedComposer.style.borderRadius = savedBorderRadius;
      } catch {}
    }
    savedBorderRadius = null;
  }

  function syncInlineMount() {
    const input = findComposerInput();
    const container = findComposerContainer(input);
    if (container) {
      if (mountedComposer !== container) {
        restoreComposerRadius();
        mountedComposer = container;
        const br = getComputedStyle(container).borderRadius;
        if (br === '9999px' || parseFloat(br) > 30) {
          savedBorderRadius = container.style.borderRadius || '';
          container.style.borderRadius = '20px';
        }
        container.appendChild(inlineHost);
      } else if (!container.contains(inlineHost)) {
        container.appendChild(inlineHost);
      }
    } else if (inlineHost.parentElement !== document.body) {
      restoreComposerRadius();
      mountedComposer = null;
      inlineHost.style.cssText = 'position:fixed;right:18px;bottom:14px;width:min(560px,calc(100vw - 36px));border-radius:14px;overflow:hidden;border:1px solid rgba(128,128,140,0.2);z-index:2147483639;';
      document.body.appendChild(inlineHost);
    }
    if (container && inlineHost.style.cssText) {
      inlineHost.style.cssText = '';
    }
  }

  function updatePortalPosition() {
    const r = inlineHost.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      const right = Math.max(12, Math.min(window.innerWidth - 180, window.innerWidth - r.right));
      const bottom = Math.max(16, Math.min(window.innerHeight - 60, window.innerHeight - r.top + 8));
      portalRoot.style.right = right + 'px';
      portalRoot.style.bottom = bottom + 'px';
    } else {
      portalRoot.style.right = '18px';
      portalRoot.style.bottom = '64px';
    }
  }

  function setPopoverOpen(next) {
    popoverOpen = Boolean(next);
    if (popoverOpen) {
      updatePortalPosition();
    }
    $p('cd-popover').classList.toggle('open', popoverOpen);
  }

  function estimateTokensFromText(text) {
    if (!text) return 0;
    let cjk = 0;
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      if ((code >= 0x4e00 && code <= 0x9fff) || (code >= 0x3040 && code <= 0x30ff) || (code >= 0xac00 && code <= 0xd7af)) {
        cjk++;
      }
    }
    const other = text.length - cjk;
    return Math.round(cjk * 0.72 + other / 3.8);
  }

  function readModelAndEffort() {
    const btns = [...document.querySelectorAll('button[aria-label*="模型"], button[aria-label*="model" i]')];
    const btn = btns.find((b) => {
      if (portalHost.contains(b) || inlineHost.contains(b)) return false;
      const r = b.getBoundingClientRect();
      return r.width > 10 && r.height > 10;
    });
    if (!btn) return { model: null, effort: null };

    const texts = [];
    const walker = document.createTreeWalker(btn, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const t = (node.textContent || '').trim();
      if (!t) continue;
      const el = node.parentElement;
      if (!el) continue;
      if (el.classList?.contains('sr-only')) continue;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (r.width <= 2 || r.height <= 2 || cs.opacity === '0' || cs.visibility === 'hidden') continue;
      if (!texts.includes(t)) texts.push(t);
    }
    return {
      model: texts[0] || null,
      effort: texts[1] || null,
    };
  }

  function extractVisibleTranscriptText() {
    const compRoot = mountedComposer;
    const isForeign = (node) =>
      !node ||
      portalHost.contains(node) ||
      inlineHost.contains(node) ||
      (compRoot && compRoot.contains(node));

    const transcripts = [...document.querySelectorAll('[class*="transcriptContent"]')].filter((el) => {
      if (isForeign(el)) return false;
      const r = el.getBoundingClientRect();
      if (r.width <= 100 || r.height <= 20) return false;
      const scroller = el.closest('.thread-scroll-container, [class*="scrollContainer"]');
      if (scroller) {
        const sr = scroller.getBoundingClientRect();
        if (sr.width <= 100 || sr.height <= 40) return false;
      }
      return true;
    });
    if (transcripts.length > 0) {
      transcripts.sort((a, b) => b.getBoundingClientRect().height - a.getBoundingClientRect().height);
      const txt = (transcripts[0].innerText || transcripts[0].textContent || '').trim();
      if (txt) return txt;
    }

    const mainEl = document.querySelector('main') || document.body;
    const msgNodes = [...mainEl.querySelectorAll('[data-message-author-role], article, [data-testid*="conversation-turn"], #chat-log .msg')].filter((node) => {
      if (isForeign(node)) return false;
      const r = node.getBoundingClientRect();
      return r.width > 40 && r.height > 12;
    });
    if (msgNodes.length > 0) {
      return msgNodes
        .map((node) => (node.innerText || node.textContent || '').trim())
        .filter(Boolean)
        .join('\\n');
    }

    const walker = document.createTreeWalker(mainEl, NodeFilter.SHOW_TEXT);
    let textAcc = '';
    let n;
    while ((n = walker.nextNode())) {
      const p = n.parentElement;
      if (!p || isForeign(p)) continue;
      if (p.closest('form, nav, header, aside, button')) continue;
      const r = p.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      const t = (n.textContent || '').trim();
      if (t) textAcc += t + ' ';
    }
    return textAcc.trim();
  }

  function extractLiveUiContext() {
    const { model, effort } = readModelAndEffort();
    const modeBtn = document.querySelector('button[aria-label*="切换模式"], button[aria-label*="Switch mode" i]');
    const modeAria = modeBtn?.getAttribute('aria-label') || '';
    const modeMatch = modeAria.match(/[:：]\\s*([A-Za-z]+)/);
    const mode = modeMatch ? modeMatch[1] : (modeBtn?.textContent?.trim() || null);

    const uuidMatch = window.location.href.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    const threadId = uuidMatch ? uuidMatch[0].toLowerCase() : null;

    const currentPageBtn = [...document.querySelectorAll('button[aria-current="page"], a[aria-current="page"]')].find((el) => {
      const t = (el.textContent || '').trim();
      return t && !/^(首页|Home|New chat|新聊天)$/i.test(t);
    });
    const threadTitle = currentPageBtn ? currentPageBtn.textContent.trim().slice(0, 60) : null;

    const convText = extractVisibleTranscriptText();
    const convChars = convText.length;
    const convTokens = convChars > 0 ? estimateTokensFromText(convText) : 0;
    const textSig = convText ? convText.replace(/\\s+/g, ' ').slice(0, 80) : '';
    const threadKey = threadId || threadTitle || textSig || 'empty';

    const stopBtn = [...document.querySelectorAll('button[aria-label*="停止"], button[aria-label*="Stop" i], button[data-testid*="stop"]')].find((b) => {
      if (portalHost.contains(b) || inlineHost.contains(b)) return false;
      const r = b.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });

    const now = Date.now();
    if (streamTrack.threadKey !== threadKey) {
      streamTrack = {
        threadKey,
        isStreaming: false,
        startMs: 0,
        lastTokens: convTokens,
        lastGrowthMs: 0,
        burstSamples: [],
        activeGenMs: 0,
        activeGenTokens: 0,
        lastSampleTs: 0,
        liveTps: null,
        lastTurnTps: null,
        lastDurationMs: null,
        phase: 'idle',
      };
    }

    if (convTokens > streamTrack.lastTokens + 1) {
      const deltaTok = convTokens - streamTrack.lastTokens;
      if (streamTrack.isStreaming && streamTrack.lastSampleTs > 0) {
        const dt = now - streamTrack.lastSampleTs;
        if (dt > 0 && dt <= 2500) {
          streamTrack.activeGenMs += dt;
          streamTrack.activeGenTokens += deltaTok;
        }
      }
      streamTrack.lastSampleTs = now;
      streamTrack.lastGrowthMs = now;
      streamTrack.burstSamples.push({ tsMs: now, tokens: convTokens });
      streamTrack.burstSamples = streamTrack.burstSamples.filter((s) => now - s.tsMs <= 5000);
    }

    const currentlyStreaming = Boolean(stopBtn) || (streamTrack.isStreaming && now - streamTrack.lastGrowthMs < 1500);

    if (currentlyStreaming && !streamTrack.isStreaming) {
      streamTrack.isStreaming = true;
      streamTrack.startMs = now;
      streamTrack.lastSampleTs = now;
      streamTrack.activeGenMs = 0;
      streamTrack.activeGenTokens = 0;
      streamTrack.burstSamples = [{ tsMs: now, tokens: convTokens }];
      streamTrack.liveTps = null;
      streamTrack.phase = 'tool';
    } else if (currentlyStreaming && streamTrack.isStreaming) {
      streamTrack.burstSamples = streamTrack.burstSamples.filter((s) => now - s.tsMs <= 5000);
      if (streamTrack.burstSamples.length >= 2) {
        const first = streamTrack.burstSamples[0];
        const last = streamTrack.burstSamples[streamTrack.burstSamples.length - 1];
        const dt = (last.tsMs - first.tsMs) / 1000;
        const dTok = last.tokens - first.tokens;
        if (dt >= 0.35 && dTok > 0) {
          streamTrack.liveTps = Number((dTok / dt).toFixed(1));
        }
      }
      streamTrack.phase = now - streamTrack.lastGrowthMs < 2500 ? 'streaming' : 'tool';
    } else if (!currentlyStreaming && streamTrack.isStreaming) {
      const totalMs = now - streamTrack.startMs;
      if (streamTrack.activeGenMs >= 250 && streamTrack.activeGenTokens > 0) {
        streamTrack.lastTurnTps = Number((streamTrack.activeGenTokens / (streamTrack.activeGenMs / 1000)).toFixed(1));
      } else if (streamTrack.liveTps != null) {
        streamTrack.lastTurnTps = streamTrack.liveTps;
      }
      if (totalMs >= 250) {
        streamTrack.lastDurationMs = totalMs;
      }
      streamTrack.isStreaming = false;
      streamTrack.phase = 'idle';
    }
    streamTrack.lastTokens = convTokens;

    return {
      model,
      effort,
      mode,
      threadId,
      threadTitle,
      domContextTokens: convTokens,
      domChars: convChars,
      domIsGenerating: streamTrack.isStreaming,
      domPhase: streamTrack.phase,
      domTps: streamTrack.isStreaming ? streamTrack.liveTps : streamTrack.lastTurnTps,
      domLastDurationMs: streamTrack.lastDurationMs,
    };
  }

  async function triggerCompact() {
    const input = findComposerInput();
    if (!input) {
      try { await navigator.clipboard.writeText('/compact'); } catch {}
      showToast('未检测到输入框，已复制 /compact');
      return;
    }

    input.focus();
    if (input.tagName === 'TEXTAREA' || input.tagName === 'INPUT') {
      const proto = input.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) setter.call(input, '/compact');
      else input.value = '/compact';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    } else {
      const sel = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(input);
      sel?.removeAllRanges();
      sel?.addRange(range);
      let ok = false;
      try { ok = document.execCommand('insertText', false, '/compact'); } catch {}
      if (!ok) {
        input.textContent = '/compact';
        input.dispatchEvent(new InputEvent('input', { data: '/compact', inputType: 'insertText', bubbles: true }));
      }
    }

    setTimeout(() => {
      const scope = mountedComposer || input.closest('form') || document;
      const sendSelector = 'button[data-testid*="send"], button[aria-label*="Send" i], button[aria-label*="发送"], button[type="submit"]';
      let sendBtn = [...scope.querySelectorAll(sendSelector)].find((b) => !b.disabled && isVisible(b));
      if (!sendBtn && scope !== document) {
        sendBtn = [...(input.closest('form') || document).querySelectorAll(sendSelector)].find((b) => !b.disabled && isVisible(b));
      }

      if (sendBtn) {
        sendBtn.click();
        showToast('已发送 /compact');
      } else {
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
        input.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
        showToast('已触发 /compact');
      }
      setPopoverOpen(false);
    }, 80);
  }

  function renderQuotaRows(rl) {
    const container = $p('cd-quota-rows');
    if (!container) return;
    if (!rl || (!rl.primary && !rl.secondary)) {
      container.innerHTML = '<div style="color:var(--cd-muted);font-size:11px;">暂无配额数据（发送一条对话后自动同步）</div>';
      return;
    }
    const windows = [rl.primary, rl.secondary].filter(Boolean);
    container.innerHTML = windows.map((w) => {
      const tone = toneClass(w.remainingPercent, true);
      const resetText = fmtReset(w.resetsAt);
      const label = w.label + ' 窗口';
      return \`
        <div>
          <div class="cd-sec-row" style="font-size:11px;margin-bottom:4px;">
            <span style="color:var(--cd-fg);font-weight:600;">\${label}</span>
            <span style="color:var(--cd-muted);">剩余 <b style="color:var(--cd-fg)">\${w.remainingPercent}%</b> (已用 \${w.usedPercent}%)</span>
          </div>
          <div class="cd-quota-bar"><div class="cd-quota-fill \${tone}" style="width:\${w.remainingPercent}%"></div></div>
          \${resetText ? \`<div style="font-size:10px;color:var(--cd-dim);margin-top:3px;">\${resetText}</div>\` : ''}
        </div>
      \`;
    }).join('');
  }

  function render(snapshot) {
    latestData = snapshot;
    const s = snapshot?.session;
    const ctx = s?.context;
    const spd = s?.speed;
    const rl = snapshot?.rateLimits;
    const liveUi = extractLiveUiContext();

    const displayModel = liveUi.model || s?.model || 'Codex';
    const displayEffort = liveUi.effort || s?.effort || '-';
    const isDomEstimate = s?.dataSource === 'dom-estimate';

    const pct = ctx ? ctx.usedPercent : 0;
    const ctxTone = toneClass(pct, false);

    $i('cd-in-ctx-dot').className = 'cd-dot ' + ctxTone;
    $i('cd-in-model').textContent = displayEffort && displayEffort !== '-' ? displayModel + ' · ' + displayEffort : displayModel;

    const fillEl = $i('cd-in-ctx-fill');
    fillEl.className = 'cd-mini-fill ' + ctxTone;
    fillEl.style.width = (ctx && ctx.usedTokens > 0 ? Math.min(100, Math.max(3, pct)) : 0) + '%';
    $i('cd-in-ctx').textContent = ctx && ctx.windowTokens > 0
      ? pct + '% (' + fmtTok(ctx.usedTokens) + '/' + fmtTok(ctx.windowTokens) + ')'
      : '--';

    const tps = spd?.displayTps ?? liveUi.domTps;
    const isGen = Boolean(spd?.isGenerating || liveUi.domIsGenerating);
    const phase = spd?.phase || liveUi.domPhase;
    $i('cd-in-spd-dot').className = 'cd-dot ' + (isGen ? 'pulse' : '');
    if (tps != null) {
      $i('cd-in-spd').textContent = tps + ' tok/s';
    } else if (isGen) {
      $i('cd-in-spd').textContent = phase === 'tool' ? '执行中…' : '生成中…';
    } else {
      $i('cd-in-spd').textContent = '-- tok/s';
    }

    const primary = rl?.primary;
    const secondary = rl?.secondary;
    if (primary && secondary) {
      $i('cd-in-q-lbl').textContent = primary.label + '/' + secondary.label;
      $i('cd-in-q').textContent = '剩 ' + primary.remainingPercent + '% · ' + secondary.remainingPercent + '%';
    } else if (primary) {
      $i('cd-in-q-lbl').textContent = primary.label + ' 剩';
      $i('cd-in-q').textContent = primary.remainingPercent + '%';
    } else {
      $i('cd-in-q-lbl').textContent = '额度';
      $i('cd-in-q').textContent = '--';
    }

    $p('cd-pop-dot').className = 'cd-dot ' + (isGen ? 'pulse' : ctxTone);
    $p('cd-model').textContent = displayModel;
    $p('cd-effort').textContent = displayEffort;
    $p('cd-match').textContent = isDomEstimate ? '实时估算' : (snapshot?.matchMode === 'thread' ? '当前对话' : '本地会话');

    if (ctx) {
      $p('cd-ctx-detail').textContent = fmtTok(ctx.usedTokens) + ' / ' + fmtTok(ctx.windowTokens) + ' (' + ctx.usedPercent + '%)';
      const win = ctx.windowTokens || 1;
      const lu = ctx.lastUsage;
      if (isDomEstimate) {
        $p('cd-seg-cached').style.width = '0%';
        $p('cd-seg-uncached').style.width = Math.min(100, (ctx.usedTokens / win) * 100) + '%';
        $p('cd-seg-output').style.width = '0%';
        $p('cd-legend-jsonl').style.display = 'none';
        $p('cd-row-jsonl-meta').style.display = 'none';
        $p('cd-row-dom-note').style.display = 'block';
        $p('cd-row-tot-tokens').style.display = 'none';
      } else {
        $p('cd-seg-cached').style.width = Math.min(100, (lu.cachedInputTokens / win) * 100) + '%';
        $p('cd-seg-uncached').style.width = Math.min(100, (lu.uncachedInputTokens / win) * 100) + '%';
        $p('cd-seg-output').style.width = Math.min(100, (lu.outputTokens / win) * 100) + '%';
        $p('cd-lg-cached').textContent = fmtTok(lu.cachedInputTokens);
        $p('cd-lg-uncached').textContent = fmtTok(lu.uncachedInputTokens);
        $p('cd-lg-output').textContent = fmtTok(lu.outputTokens);
        $p('cd-cache-hit').textContent = lu.cacheHitPercent + '% (累计 ' + ctx.totalUsage.cacheHitPercent + '%)';
        $p('cd-compacts').textContent = String(ctx.compactionCount || 0);
        $p('cd-tot-in').textContent = fmtTok(ctx.totalUsage.inputTokens);
        $p('cd-tot-out').textContent = fmtTok(ctx.totalUsage.outputTokens);
        $p('cd-tot-reason').textContent = fmtTok(ctx.totalUsage.reasoningOutputTokens);
        $p('cd-legend-jsonl').style.display = 'flex';
        $p('cd-row-jsonl-meta').style.display = 'flex';
        $p('cd-row-dom-note').style.display = 'none';
        $p('cd-row-tot-tokens').style.display = 'flex';
      }
    }

    $p('cd-speed-state').textContent = isGen ? (phase === 'tool' ? '工具执行中' : '生成中') : '空闲';
    $p('cd-kpi-tps').textContent = tps != null ? tps + ' tok/s' : '-';
    $p('cd-kpi-ttft').textContent = fmtDuration(spd?.lastTtftMs);
    $p('cd-kpi-dur').textContent = fmtDuration(spd?.lastDurationMs ?? liveUi.domLastDurationMs);
    $p('cd-plan').textContent = rl?.planType ? String(rl.planType).toUpperCase() : 'CODEX';
    renderQuotaRows(rl);
  }

  function reportUiContext(force = false) {
    const ui = extractLiveUiContext();
    const key = JSON.stringify([
      ui.model,
      ui.effort,
      ui.mode,
      ui.threadId,
      ui.threadTitle,
      Math.round((ui.domContextTokens || 0) / 25),
      ui.domIsGenerating,
      ui.domPhase,
      ui.domTps,
    ]);
    const now = Date.now();
    if (force || key !== lastUiContextKey || (ui.domIsGenerating && now - lastUiSentTs >= 800)) {
      lastUiContextKey = key;
      lastUiSentTs = now;
      sendAction({ type: 'uiContext', ...ui });
      if (latestData) render(latestData);
    }
  }

  inlineBar.addEventListener('click', (e) => {
    const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
    if (path.includes($i('cd-in-compact'))) return;
    e.stopPropagation();
    setPopoverOpen(!popoverOpen);
  });

  $i('cd-in-compact').addEventListener('click', (e) => {
    e.stopPropagation();
    triggerCompact();
  });

  $p('cd-close').addEventListener('click', () => setPopoverOpen(false));
  $p('cd-refresh').addEventListener('click', () => {
    sendAction({ type: 'refresh' });
    showToast('正在刷新额度与会话数据...');
  });
  $p('cd-compact-pop').addEventListener('click', () => triggerCompact());

  const onOutsidePointer = (e) => {
    if (!popoverOpen) return;
    const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
    if (path.includes($p('cd-popover')) || path.includes(inlineBar) || path.includes(inlineHost)) {
      return;
    }
    setPopoverOpen(false);
  };
  const onKeyDown = (e) => {
    if (e.key === 'Escape' && popoverOpen) {
      setPopoverOpen(false);
    }
  };
  const onWindowBlur = () => {
    if (popoverOpen) setPopoverOpen(false);
  };
  const onResizeOrScroll = () => {
    syncInlineMount();
    if (popoverOpen) updatePortalPosition();
  };

  window.addEventListener('pointerdown', onOutsidePointer, true);
  document.addEventListener('mousedown', onOutsidePointer, true);
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('blur', onWindowBlur);
  window.addEventListener('resize', onResizeOrScroll);

  detectTheme();
  syncInlineMount();
  updatePortalPosition();
  reportUiContext(true);

  const timer = setInterval(() => {
    detectTheme();
    syncInlineMount();
    reportUiContext(false);
    if (popoverOpen) {
      updatePortalPosition();
      if (latestData) renderQuotaRows(latestData.rateLimits);
    }
  }, 500);

  window.__CODEX_DASHBOARD_UPDATE__ = (snapshot) => render(snapshot);
  window.__CODEX_DASHBOARD_UNMOUNT__ = () => {
    clearInterval(timer);
    window.removeEventListener('pointerdown', onOutsidePointer, true);
    document.removeEventListener('mousedown', onOutsidePointer, true);
    window.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('blur', onWindowBlur);
    window.removeEventListener('resize', onResizeOrScroll);
    restoreComposerRadius();
    inlineHost.remove();
    portalHost.remove();
    delete window.__CODEX_DASHBOARD_VERSION__;
    delete window.__CODEX_DASHBOARD_UPDATE__;
  };
})();`;
}
