// Codex Desktop / ChatGPT.app DOM adapter for the vendored AGY inline dashboard widget.
module.exports = function createCodexSurface() {
  const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const visible = (e) =>
    Boolean(
      e &&
      e.isConnected &&
      !e.closest('[hidden],[inert]') &&
      e.getClientRects().length > 0 &&
      getComputedStyle(e).visibility !== 'hidden'
    );

  // Reuse AGY's CSP/TrustedHTML-safe markup builder.
  function setMarkup(target, markup) {
    const tags = new Set(
      'style div span button strong section dl dt dd p i svg path circle ellipse rect g title header h1 h2 nav footer table thead tbody tr th td details summary'.split(' ')
    );
    const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };
    const decode = (s) =>
      s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (all, key) =>
        key[0] === '#'
          ? String.fromCodePoint(parseInt(key.slice(key[1]?.toLowerCase() === 'x' ? 2 : 1), key[1]?.toLowerCase() === 'x' ? 16 : 10))
          : entities[key] || all
      );
    const fragment = document.createDocumentFragment();
    const stack = [fragment];
    let offset = 0;
    const token = /<\/?([a-z][\w-]*)(\s[^<>]*?)?\s*\/?\s*>/gi;
    for (let match; (match = token.exec(markup)); ) {
      if (match.index > offset) {
        stack[stack.length - 1].append(document.createTextNode(decode(markup.slice(offset, match.index))));
      }
      const tag = match[1].toLowerCase();
      const closing = match[0][1] === '/';
      if (!tags.has(tag)) throw Error('Unsupported dashboard template element: ' + tag);
      if (closing) {
        if (stack.length === 1 || stack[stack.length - 1].localName !== tag) {
          throw Error('Unbalanced dashboard template');
        }
        stack.pop();
      } else {
        const parent = stack[stack.length - 1];
        const svg = tag === 'svg' || parent.namespaceURI === 'http://www.w3.org/2000/svg';
        const element = svg
          ? document.createElementNS('http://www.w3.org/2000/svg', tag)
          : document.createElement(tag);
        const attrs = match[2] || '';
        const attr = /([^\s=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s]+)))?/g;
        for (let a; (a = attr.exec(attrs)); ) {
          const name = a[1];
          if (name === '/' || /^on/i.test(name) || /^(src|href|srcdoc)$/i.test(name)) {
            throw Error('Unsupported dashboard template attribute');
          }
          element.setAttribute(name, decode(a[2] ?? a[3] ?? a[4] ?? ''));
        }
        parent.append(element);
        if (tag === 'style') {
          const end = markup.indexOf('</style>', token.lastIndex);
          if (end < 0) throw Error('Unclosed dashboard style');
          element.textContent = markup.slice(token.lastIndex, end);
          token.lastIndex = end + 8;
        } else if (!match[0].endsWith('/>')) {
          stack.push(element);
        }
      }
      offset = token.lastIndex;
    }
    if (stack.length !== 1) throw Error('Unclosed dashboard template');
    if (offset < markup.length) {
      fragment.append(document.createTextNode(decode(markup.slice(offset))));
    }
    target.replaceChildren(fragment);
  }

  function findModelTrigger(scope) {
    const root = scope || document;
    const btns = [...root.querySelectorAll('button[aria-label*="模型"], button[aria-label*="model" i], [data-testid="model-selector-trigger"]')];
    return btns.find((b) => visible(b) && b.getBoundingClientRect().width > 10) || null;
  }

  function findComposers() {
    const editors = [...document.querySelectorAll('.ProseMirror, [contenteditable="true"][role="textbox"], [contenteditable="true"][role="combobox"], textarea')].filter(
      (el) => visible(el) && el.getBoundingClientRect().width > 80 && !el.closest('[data-ag-pulse-bar]')
    );
    const pairs = [];
    for (const editor of editors) {
      const box = editor.closest('[class*="ComposerLayoutRoot"], form, .composer');
      if (!box || !visible(box)) continue;
      const footerRow = box.querySelector('[class*="ComposerLayoutFooter"], .actions') || editor.parentElement;
      if (!footerRow || !visible(footerRow)) continue;

      const model = findModelTrigger(box);
      if (!model || !footerRow.contains(model)) continue;
      const leading = footerRow.querySelector(':scope > [data-composer-leading-controls]');
      const trailing = footerRow.querySelector(':scope > [data-composer-trailing-controls]');
      const nativeRow = leading && trailing && (leading.contains(model) || trailing.contains(model));
      let branch = model;
      let row = model.parentElement;
      if (nativeRow) {
        // Mount the ribbon in the host grid, alongside its leading and trailing groups.
        row = footerRow;
        branch = leading;
        if (!model.hasAttribute('data-dashboard-model')) model.setAttribute('data-dashboard-model', '');
      } else {
        while (row && row !== footerRow && (row.children.length < 2 || !getComputedStyle(row).display.includes('flex'))) {
          branch = row;
          row = row.parentElement;
        }
      }
      if (!row) continue;
      pairs.push({ editor, model, row, branch, box, nativeRow, kind: 'ide' });
    }
    return pairs;
  }

  function findComposer(previous) {
    const pairs = findComposers();
    if (pairs.length === 1) return pairs[0];
    return pairs.find((p) => p.editor === document.activeElement) || pairs.find((p) => p.editor === previous?.editor) || pairs[0] || null;
  }

  function deterministicUuid(seedText) {
    let h1 = 0x811c9dc5;
    let h2 = 0x9e3779b9;
    for (let i = 0; i < seedText.length; i++) {
      const c = seedText.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
    }
    const hex1 = h1.toString(16).padStart(8, '0');
    const hex2 = h2.toString(16).padStart(8, '0');
    const hex3 = ((h1 ^ h2) >>> 0).toString(16).padStart(8, '0');
    const hex4 = (Math.imul(h1 + 17, h2 + 31) >>> 0).toString(16).padStart(8, '0');
    return `c0de0000-${hex1.slice(0, 4)}-4${hex1.slice(5, 8)}-8${hex2.slice(0, 3)}-${hex2.slice(3, 8)}${hex3.slice(0, 7)}`.toLowerCase().slice(0, 36);
  }

  function findVisibleTranscript() {
    const list = [...document.querySelectorAll('[class*="transcriptContent"]')].filter((el) => {
      const r = el.getBoundingClientRect();
      if (r.width <= 100 || r.height <= 20) return false;
      const scroller = el.closest('.thread-scroll-container, [class*="scrollContainer"]');
      if (scroller) {
        const sr = scroller.getBoundingClientRect();
        if (sr.width <= 100 || sr.height <= 40) return false;
      }
      return true;
    });
    if (list.length > 0) {
      list.sort((a, b) => b.getBoundingClientRect().height - a.getBoundingClientRect().height);
      return list[0];
    }
    const previewLog = document.getElementById('chat-log');
    if (previewLog && visible(previewLog)) return previewLog;
    return null;
  }

  function getThreadIdentity() {
    const uuidMatch = window.location.href.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    if (uuidMatch && GUID.test(uuidMatch[0])) {
      return { id: uuidMatch[0].toLowerCase(), status: 'active', title: null };
    }
    const currentPageBtn = [...document.querySelectorAll('button[aria-current="page"], a[aria-current="page"]')].find((el) => {
      const t = (el.textContent || '').trim();
      return t && !/^(首页|Home|New chat|新聊天)$/i.test(t);
    });
    const title = currentPageBtn ? currentPageBtn.textContent.trim().slice(0, 60) : null;
    const tc = findVisibleTranscript();
    const tcText = tc ? (tc.innerText || tc.textContent || '').trim() : '';
    if (!tcText && !title) {
      return { id: null, status: 'new', title: null };
    }
    const seed = title || tcText.replace(/\s+/g, ' ').slice(0, 100);
    return { id: deterministicUuid(seed), status: 'active', title };
  }

  function conversationState(composer) {
    if (!composer?.box?.isConnected) return { id: null, status: 'unavailable' };
    const ident = getThreadIdentity();
    return { id: ident.id, status: ident.status };
  }

  const conversationId = (composer) => conversationState(composer).id;

  function findTurnToolbars() {
    const tc = findVisibleTranscript();
    if (!tc) return [];
    const rows = [...tc.querySelectorAll('.turn-action-controls, [class*="actionRow-"], [data-testid="cascade-system-message-toolbar"]')].filter((el) => {
      if (el.closest('[class*="user-message"], [data-message-author-role="user"], [data-turn="user"]')) return false;
      const r = el.getBoundingClientRect();
      return r.width > 10 && r.height > 10;
    });
    return rows.filter((row) => !rows.some((other) => other !== row && other.contains(row)));
  }

  function turnIdForToolbar(row) {
    const turn = row.closest('[data-turn-key], [data-turn-id]');
    return turn?.getAttribute('data-turn-id') || turn?.getAttribute('data-turn-key') || null;
  }

  const layoutStyle = document.createElement('style');
  layoutStyle.textContent = `
    [class*="ComposerLayoutFooter"]:has(> [data-dashboard-ribbon][data-placement="inline"]) {
      display: grid !important;
      grid-template-columns: max-content minmax(0,1fr) !important;
      grid-template-rows: auto auto !important;
      align-items: center;
      column-gap: 6px !important;
      > [class*="AdaptiveFooterInput"] { grid-area: 1 / 1 / 2 / -1 !important; }
      > [data-composer-leading-controls] { grid-area: 2 / 1 !important; justify-self: start; }
      > [data-composer-trailing-controls] {
        grid-area: 2 / 2 !important; justify-self: stretch !important;
        display: flex !important; align-items: center; justify-content: flex-end !important;
        width: auto !important; min-width: 0;
      }
      > [data-composer-trailing-controls] :is(div,span):has([data-dashboard-model]) {
        display: flex; flex: 1 1 auto; align-items: center; justify-content: flex-end;
        min-width: 0; order: -1;
      }
      > [data-composer-trailing-controls] [data-dashboard-model] {
        flex: 0 1 auto; max-width: var(--dashboard-model-cap, none); overflow: hidden; margin-inline-end: auto; order: -1;
      }
      > [data-dashboard-ribbon] {
        grid-area: 2 / 1 / 3 / -1 !important; justify-self: center; align-self: center;
        width: max-content; margin: 0 !important; left: var(--dashboard-shift, 0px); z-index: 1;
      }
    }`;
  document.head.append(layoutStyle);

  function sizeRibbon(found, node, bar, minimal) {
    if (!found.nativeRow) return false;
    const bounds = found.row.getBoundingClientRect();
    const middle = (bounds.left + bounds.right) / 2;
    const trailing = found.row.querySelector(':scope > [data-composer-trailing-controls]');
    const actions = [...trailing.querySelectorAll('button,[role="button"]')].filter(el =>
      el !== found.model && !found.model.contains(el) && !el.contains(found.model) && visible(el));
    const right = Math.min(bounds.right, ...actions.map(el => el.getBoundingClientRect().left)) - 6;
    const setPixels = (element, key, number) => {
      const value = Math.floor(number) + 'px';
      if (element.style.getPropertyValue(key) !== value) element.style.setProperty(key, value);
    };
    const icons = bar.querySelectorAll('.chip:not([hidden])').length;
    const iconWidth = icons * 26 + (minimal ? 22 : 0);
    setPixels(found.row, '--dashboard-model-cap', Math.max(32, right - found.model.getBoundingClientRect().left - iconWidth - 8));
    const left = Math.max(found.branch.getBoundingClientRect().right, found.model.getBoundingClientRect().right) + 6;
    const room = Math.max(0, right - left);
    setPixels(node, '--pulse-native-room', room);

    // Probe the expanded contents on every resize, including a previously blocked host.
    node.classList.remove('native-no-room','minimal-icon','minimal-empty','compact-text','tight-text','snug-text','trim-hit','dense-text');
    node.classList.toggle('minimal', minimal);
    node.classList.toggle('icons-only', minimal);
    const centeredRoom = 2 * Math.min(middle - left, right - middle);
    const iconsOnly = minimal || centeredRoom < bar.scrollWidth - 1 || bar.scrollWidth > room + 1;
    node.classList.toggle('icons-only', iconsOnly);
    const halfWidth = Math.min(room, node.getBoundingClientRect().width) / 2;
    const center = Math.max(left + halfWidth, Math.min(middle, right - halfWidth));
    setPixels(node, '--dashboard-shift', center - middle);
    node.dataset.density = iconsOnly ? 'icons' : 'full';
    node.dataset.layout = 'ready';
    node.inert = false;
    return true;
  }

  function nativeReserve(found) {
    if (found?.nativeRow) return found.branch.getBoundingClientRect().width;
    if (!found?.model) return 124;
    const mRect = found.model.getBoundingClientRect();
    const w = mRect.width > 0 && mRect.width < 240 ? mRect.width : 112;
    return Math.ceil(w + 16);
  }

  function detectTheme() {
    const html = document.documentElement;
    const attrTheme = html.getAttribute('data-theme') || document.body.getAttribute('data-theme');
    if (attrTheme === 'light' || attrTheme === 'dark') return attrTheme;
    if (html.classList.contains('dark')) return 'dark';
    try {
      const bg = getComputedStyle(document.body).backgroundColor;
      const m = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
      if (m) {
        const lum = (0.299 * +m[1] + 0.587 * +m[2] + 0.114 * +m[3]) / 255;
        return lum > 0.55 ? 'light' : 'dark';
      }
    } catch {}
    return 'light';
  }

  // Consume the numeric notifications already delivered to this renderer.
  const threads = new Map();
  function onMessage(event) {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const message = event.data;
    if (message?.type !== 'mcp-notification') return;
    const {method, params} = message;
    if (!['thread/started','turn/started','thread/tokenUsage/updated','model/rerouted','turn/completed'].includes(method)) return;
    const id = params?.threadId || params?.thread?.id;
    if (!id) return;
    let thread = threads.get(id);
    if (!thread) {
      thread = { turns: new Map(), total: null, last: null };
      threads.set(id, thread);
      if (threads.size > 64) threads.delete(threads.keys().next().value);
    }
    const turnId = params.turnId || params.turn?.id;
    if (!turnId) return;
    let turn = thread.turns.get(turnId);
    if (!turn) {
      turn = {id: turnId, base: null};
      thread.turns.set(turnId, turn);
      if (thread.turns.size > 256) thread.turns.delete(thread.turns.keys().next().value);
    }
    if (method === 'turn/started' && !turn.started) {
      turn.started = performance.now();
      turn.base = thread.total;
      turn.model = params.turn?.model || null;
    } else if (method === 'model/rerouted') {
      turn.model = params.toModel;
    } else if (method === 'turn/completed') {
      turn.completed = params.turn?.status === 'completed';
      turn.end = performance.now();
    } else if (method === 'thread/tokenUsage/updated') {
      const usage = params.tokenUsage;
      if (!Number.isSafeInteger(usage?.total?.totalTokens)) return;
      const previous = thread.total;
      thread.total = usage.total;
      thread.last = usage.last;
      thread.capacity = usage.modelContextWindow;
      const now = performance.now();
      if (previous && thread.sampleAt != null && thread.lastTurn === turnId) {
        const dt = now - thread.sampleAt;
        const difference = usage.total.outputTokens - previous.outputTokens;
        if (dt >= 100 && difference > 0) {
          thread.rate = difference * 1000 / dt;
          thread.rateAt = now;
        }
      }
      if (!previous || previous.totalTokens !== usage.total.totalTokens) thread.sampleAt = now;
      if (thread.lastTurn !== turnId) thread.rate = null;
      thread.lastTurn = turnId;
      // Matching total and last proves this is the first metered request in the thread.
      const first = usage.total.totalTokens > 0 && ['inputTokens','outputTokens','cachedInputTokens','totalTokens'].every(k =>
        Number.isSafeInteger(usage.last?.[k]) && usage.last[k] === usage.total[k]);
      if (!turn.base && first) turn.base = { inputTokens: 0, outputTokens: 0, cachedInputTokens: 0 };
      if (turn.base) {
        for (const key of ['inputTokens','outputTokens','cachedInputTokens']) {
          const value = usage.total[key] - turn.base[key];
          turn[key] = Number.isSafeInteger(usage.total[key]) && Number.isSafeInteger(turn.base[key]) && value >= 0 ? value : null;
        }
      }
    }
  }
  window.addEventListener('message', onMessage);
  function readDomTelemetry() {
    const ident = getThreadIdentity();
    const keys = Array.from(findVisibleTranscript()?.querySelectorAll('[data-turn-key]') || [], el => el.getAttribute('data-turn-key'));
    const candidates = [...threads.values()].filter(t => keys.some(key => t.turns.has(key)));
    const thread = threads.get(ident.id) || (candidates.length === 1 ? candidates[0] : null);
    const completed = [...(thread?.turns.values() || [])].filter(t => t.completed).map(t => ({
      id:t.id, model:t.model, inputTokens:t.inputTokens, outputTokens:t.outputTokens,
      hitRate:t.inputTokens > 0 && Number.isSafeInteger(t.cachedInputTokens) && t.cachedInputTokens <= t.inputTokens ? t.cachedInputTokens/t.inputTokens : null,
      tps:t.outputTokens > 0 && t.end > t.started ? t.outputTokens*1000/(t.end-t.started) : null,
    }));
    return {threadId:ident.id, theme:detectTheme(), visibleTurnIds:keys,
      native:thread?.total ? {total:thread.total, last:thread.last, capacity:thread.capacity, turns:completed,
        rate:performance.now()-thread.rateAt < 5000 && !thread.turns.get(thread.lastTurn)?.end ? thread.rate : null} : null};
  }

  return {
    findComposer,
    findComposers,
    conversationId,
    conversationState,
    nativeReserve,
    sizeRibbon,
    setMarkup,
    findTurnToolbars,
    turnIdForToolbar,
    replyFooterBeforeToolbar: true,
    prependInline: false,
    dispose: () => {
      window.removeEventListener('message', onMessage);
      layoutStyle.remove();
      document.querySelectorAll('[data-dashboard-model]').forEach(el => el.removeAttribute('data-dashboard-model'));
    },
    readDomTelemetry,
    showEmpty: true,
    usageHostLabel: 'Codex Desktop',
  };
};
