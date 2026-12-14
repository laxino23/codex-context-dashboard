// This function is shared verbatim by the desktop and the loopback preview.
function installQuota(version) {
  window.__codexQuota?.dispose();
  window.__CODEX_DASHBOARD_UNMOUNT__?.();
  window.__agPulseDispose?.();
  window.__agPulseSurface?.dispose?.();
  window.__agPulseRuntimeBridge?.dispose?.();
  document.querySelectorAll('#codex-context-dashboard-host,#codex-dashboard-inline-host,[data-ag-pulse-bar],#codex-quota').forEach(el => el.remove());

  const host = document.createElement('div');
  host.id = 'codex-quota';
  const root = host.attachShadow({ mode: 'open' });
  function make(parent, tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text) el.textContent = text;
    if (tag === 'button') el.type = 'button';
    parent.append(el);
    return el;
  }
  make(root, 'style', '', `
    :host {
      all:initial; display:flex; align-items:center; justify-content:center;
      font:12px/1.4 -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;
      font-variant-numeric:tabular-nums; -webkit-app-region:no-drag;
      --ink:#202724; --muted:#646d69; --accent:#078262; --sheet:#fff;
      --stroke:#dce4e1; --rail:#e7eeeb; --wash:#f1f7f4; --low:#ae6304; --bad:#bd443e;
      color:var(--ink); padding:2px 0 7px; flex:none;
    }
    :host([data-dark]) {
      --ink:#f1f5f3; --muted:#adb6b2; --accent:#64dbb0; --sheet:#252826;
      --stroke:#424a46; --rail:#404844; --wash:#303a35; --low:#ffbe68; --bad:#ff948b;
    }
    :host([data-inline]) {position:absolute; z-index:2; padding:0}
    * {box-sizing:border-box} button {font:inherit; border:0; background:none; cursor:pointer; color:inherit; padding:0}
    button:focus-visible {outline:2px solid var(--accent);outline-offset:2px}
    .pill,.item,.top,.row,.foot,.refresh {display:flex; align-items:center}
    .pill {gap:8px; height:26px; padding:0 9px; border-radius:15px; color:var(--ink);
      background:color-mix(in srgb,var(--wash) 68%,transparent); border:1px solid var(--stroke)}
    .pill:hover,.pill[aria-expanded=true],.refresh:hover {background:var(--wash);border-color:color-mix(in srgb,var(--accent) 45%,var(--stroke))}
    .item {gap:5px; white-space:nowrap}
    .item+.item {border-left:1px solid var(--stroke); padding-left:8px}
    .item b {font-size:12px; font-weight:600}
    .label,.foot,.time {color:var(--muted); font-size:11px}
    .ring {width:14px;height:14px; border-radius:50%;background:conic-gradient(var(--tone) var(--p),var(--rail) 0);
      mask:radial-gradient(circle,transparent 4.4px,#000 4.9px)}
    .card {position:fixed; inset:auto; margin:0; width:min(286px,calc(100vw - 20px)); max-height:calc(100vh - 20px); overflow:auto;
      padding:15px 16px 11px; border:1px solid var(--stroke); border-radius:16px;
      background:var(--sheet); color:var(--ink); box-shadow:0 10px 34px #0002,0 2px 6px #00000009}
    .top,.row,.foot {justify-content:space-between; gap:8px}
    .top strong {font-size:14px;letter-spacing:-.2px}
    .top span {color:var(--muted);font-size:11px}
    .section {margin:14px 0}
    .row b {font-size:18px; font-weight:600; letter-spacing:-.5px; color:var(--tone)}
    .row span {font-weight:500}
    .rail {height:5px; border-radius:4px; background:var(--rail); margin:6px 0 8px}
    .fill {height:100%; border-radius:4px; background:var(--tone); width:var(--p)}
    .foot {padding-top:9px; border-top:1px solid var(--stroke)}
    .refresh {gap:4px; border-radius:6px; padding:4px 6px; margin-right:-5px; color:var(--accent)}
    .refresh[aria-disabled=true] {opacity:.65;cursor:wait}
    .warn {color:var(--low)}
    .note {padding:12px 0;color:var(--muted)}
  `);
  const pill = make(root, 'button', 'pill');
  pill.setAttribute('aria-expanded', 'false');
  pill.setAttribute('aria-controls', 'quota-details');
  const card = make(root, 'section', 'card');
  card.popover = 'manual';
  card.id = 'quota-details';
  card.setAttribute('aria-label', 'Codex 额度详情');
  const top = make(card, 'div', 'top');
  make(top, 'strong', '', 'Codex 额度');
  make(top, 'span', '', '剩余比例');
  const content = make(card, 'div');
  const footer = make(card, 'div', 'foot');
  const sync = make(footer, 'span');
  const refresh = make(footer, 'button', 'refresh', '刷新');
  const abort = new AbortController();
  const on = (el, name, fn, capture = false) => el.addEventListener(name, fn, { capture, signal: abort.signal });
  let data, lastRender, pinned = false, hideTimer, requested = false, busy = 0, box;
  const opened = () => card.matches(':popover-open');
  const time = date => date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  function label(minutes) {
    if (!minutes) return '额度';
    if (minutes % 1440 === 0) return minutes / 1440 + ' 天';
    if (minutes % 60 === 0) return minutes / 60 + ' 小时';
    return minutes + ' 分钟';
  }
  function remaining(seconds) {
    if (seconds <= 0) return '等待更新';
    const d = Math.floor(seconds / 86400), h = Math.floor(seconds / 3600) % 24;
    const m = Math.floor(seconds / 60) % 60;
    return d ? d + ' 天 ' + h + ' 小时后' : h ? h + ' 小时 ' + m + ' 分钟后' : m ? m + ' 分钟后' : seconds + ' 秒后';
  }
  function render() {
    const now = Date.now();
    const list = data?.windows || [];
    const expired = list.some(w => w.reset && w.reset * 1000 <= now);
    const stale = data?.failed || expired || (data?.updated && now - data.updated > 125000);
    const loading = now < busy;
    const key = JSON.stringify([data, !!stale, loading, opened() && Math.floor(now / 1000)]);
    if (lastRender === key) return;
    lastRender = key;
    refresh.setAttribute('aria-disabled', String(loading));
    refresh.textContent = loading ? '刷新中…' : '刷新';
    const stamp = data?.updated ? time(new Date(data.updated)) : '';
    sync.textContent = stale ? (stamp ? '上次同步 ' + stamp + ' · 已过期' : '暂时无法同步') : stamp ? stamp + ' 已同步' : '正在同步…';
    sync.className = stale ? 'warn' : '';
    if (!list.length) {
      pill.removeAttribute("aria-label");
      pill.textContent = stale ? '额度 · 离线' : '额度 ···';
      content.replaceChildren();
      make(content, 'div', 'note', stale ? '未获取到 Codex 额度，请稍后刷新。' : '正在读取账户额度…');
      return;
    }
    pill.replaceChildren();
    content.replaceChildren();
    const labels = [];
    for (const w of list) {
      const pct = w.remaining + '%';
      const name = label(w.minutes);
      const tone = stale ? '--muted' : w.remaining <= 10 ? '--bad' : w.remaining <= 25 ? '--low' : '--accent';
      const row = make(pill, 'span', 'item');
      const section = make(content, 'div', 'section');
      for (const el of [row, section]) {
        el.style.setProperty('--tone', 'var(' + tone + ')');
        el.style.setProperty('--p', pct);
      }
      make(row, 'i', 'ring');
      make(row, 'span', 'label', name.replaceAll(' ', ''));
      make(row, 'b', '', pct);
      labels.push(name + '剩余 ' + pct);
      const heading = make(section, 'div', 'row');
      make(heading, 'span', '', name + (w.minutes ? '额度' : ''));
      make(heading, 'b', '', pct);
      make(make(section, 'div', 'rail'), 'div', 'fill');
      if (w.reset) {
        const date = new Date(w.reset * 1000);
        const detail = make(section, 'div', 'row time');
        make(detail, 'span', '', (date.getMonth()+1) + '月' + date.getDate() + '日 ' + time(date) + ' 重置');
        make(detail, 'span', '', remaining(Math.ceil((date.getTime() - now) / 1000)));
      }
    }
    if (stale) make(pill, 'span', 'warn', '过期');
    pill.setAttribute('aria-label', 'Codex ' + labels.join('，') + (stale ? '，已过期' : ''));
  }

  function position() {
    if (!opened()) return;
    const r = pill.getBoundingClientRect();
    card.style.left = Math.max(10, Math.min(innerWidth - card.offsetWidth - 10, r.left + (r.width - card.offsetWidth) / 2)) + 'px';
    const top = box.getBoundingClientRect().top;
    const anchor = top > card.offsetHeight + 18 && r.top - top < 145 ? top : r.top;
    const y = anchor - card.offsetHeight - 8;
    card.style.top = Math.max(10, y >= 10 ? y : Math.min(innerHeight - card.offsetHeight - 10, r.bottom + 8)) + 'px';
  }
  function show() {
    clearTimeout(hideTimer);
    if (!opened()) card.showPopover();
    pill.setAttribute('aria-expanded', 'true');
    render();
    position();
  }
  function close() {
    pinned = false;
    clearTimeout(hideTimer);
    if (opened()) card.hidePopover();
    pill.setAttribute('aria-expanded', 'false');
  }
  for (const el of [pill, card]) {
    on(el, 'pointerenter', e => { if (e.pointerType === 'mouse') show(); });
    on(el, 'pointerleave', () => { if (!pinned) hideTimer = setTimeout(close, 450); });
  }
  on(pill, 'click', () => {
    if (pinned) return close();
    pinned = true;
    show();
  });
  on(document, 'pointerdown', e => { if (!e.composedPath().includes(host)) close(); }, true);
  on(document, 'keydown', e => {
    if (e.key === 'Escape' && opened()) {
      e.stopPropagation();
      close();
      if (document.activeElement === host) pill.focus();
    }
  }, true);
  on(document, 'focusin', e => { if (opened() && !e.composedPath().includes(host)) close(); }, true);
  function request() {
    if (Date.now() < busy) return;
    requested = true;
    busy = Date.now() + 16000;
    render();
    if (window.__quotaPreview) void poll();
  }
  on(refresh, 'click', request);
  on(window, 'message', e => {
    if (e.source === window && e.origin === location.origin && e.data?.type === 'mcp-notification' &&
        ['account/rateLimits/updated', 'turn/completed'].includes(e.data.method)) requested = true;
  });
  function layout() {
    if (!box?.isConnected) return;
    const footer = box.querySelector('[class*="ComposerLayoutFooter"]');
    const left = footer?.querySelector('[data-composer-leading-controls]')?.getBoundingClientRect();
    const right = footer?.querySelector('[data-composer-trailing-controls]')?.getBoundingClientRect();
    const bounds = box.getBoundingClientRect();
    const width = pill.offsetWidth;
    const inline = !!(left?.width && right?.width && bounds.width && right.left - left.right >= width + 20 &&
        Math.abs(left.bottom - right.bottom) < 8 && getComputedStyle(box).position !== 'static' &&
        !footer.querySelector('[contenteditable=true],textarea'));
    host.toggleAttribute('data-inline', inline);
    if (inline) {
      const x = Math.max(left.right + 10, Math.min(right.left - width - 10, bounds.left + (bounds.width - width) / 2));
      host.style.left = (x - bounds.left - box.clientLeft) + 'px';
      host.style.top = (right.top + (right.height - pill.offsetHeight) / 2 - bounds.top - box.clientTop) + 'px';
    }
    position();
  }
  const resize = new ResizeObserver(layout);
  function mount() {
    const boxes = [...document.querySelectorAll('[class*="ComposerLayoutRoot"]')].filter(el =>
      el.getBoundingClientRect().width > 120 && !el.closest('[inert],[hidden],[data-composer-appearance="discussion"]') &&
      el.querySelector('[class*="ComposerLayoutFooter"]') && el.querySelector('[contenteditable=true],textarea,.ProseMirror'));
    const target = boxes.find(el => el.contains(document.activeElement)) || (boxes.includes(box) ? box : boxes[0]);
    if (target !== box || !host.isConnected) {
      close();
      resize.disconnect();
      host.remove();
      box = target;
      if (box) {
        box.append(host);
        for (const el of [box, pill, ...box.querySelectorAll('[class*="ComposerLayoutFooter"],[data-composer-leading-controls],[data-composer-trailing-controls]')]) resize.observe(el);
      }
    }
    const html = document.documentElement;
    const theme = html.dataset.theme || document.body.dataset.theme;
    const dark = theme === 'dark' || (!theme && (html.classList.contains('dark') || getComputedStyle(html).colorScheme === 'dark' ||
      (!html.classList.contains('light') && matchMedia('(prefers-color-scheme:dark)').matches)));
    host.toggleAttribute('data-dark', dark);
    render();
    layout();
  }
  function status() {
    const refresh = requested;
    requested = false;
    return { version, mounted: host.isConnected, refresh };
  }
  function update(value) {
    data = value;
    busy = 0;
    render();
    layout();
  }
  async function poll() {
    try { update(await window.__quotaPreview(status().refresh)); }
    catch { update({ ...data, failed: true }); }
  }
  const loop = setInterval(mount, 1000);
  const preview = window.__quotaPreview ? setInterval(poll, 5000) : null;
  function dispose() {
    close();
    abort.abort();
    clearInterval(loop);
    clearInterval(preview);
    resize.disconnect();
    host.remove();
    delete window.__codexQuota;
  }
  window.__codexQuota = { status, update, dispose };
  mount();
  if (window.__quotaPreview) void poll();
  return status();
}

export function buildQuotaBundle(version) {
  return '(' + installQuota.toString() + ')(' + JSON.stringify(version) + ')';
}
