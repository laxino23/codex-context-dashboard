// Only stable identifiers are passed from host component props to the service.
export function installDesktop(version, factories, setMarkup, initialPrefs) {
  window.__codexQuota?.dispose();
  window.__agPulseDispose?.();
  const valid = value => typeof value === 'string' && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value);
  function currentFiber(el) {
    let fiber = el?.[Object.keys(el || {}).find(key => key.startsWith('__reactFiber'))];
    // A reused React host node may point to the prior render after switching tabs.
    let top = fiber;
    while (top?.return) top = top.return;
    if (fiber?.alternate && top?.stateNode?.current === top?.alternate) fiber = fiber.alternate;
    return fiber;
  }
  function editorView(editor) {
    // The ProseMirror node can be a plain DOM child of the React host.
    let fiber;
    for (let el=editor; el && !fiber; el=el.parentElement) fiber=currentFiber(el);
    for (let depth=0; fiber && depth<55; depth++,fiber=fiber.return) {
      const view=fiber.memoizedProps?.composerController?.view;
      if (view?.dom===editor && typeof view.dispatch==='function') return view;
    }
  }
  function identity(el) {
    // A Dot room can expose a UUID shaped like a local thread. Keep its
    // draft identity private to this renderer, including during navigation.
    const dot = el?.closest('[data-dot-composer]');
    if (dot) return {thread:'dot:'+dot.dataset.dotComposer,projectId:null,turn:null};
    let fiber=currentFiber(el);
    let thread, turn, project, hostId;
    for (let depth = 0; fiber && depth < 55; depth++, fiber = fiber.return) {
      const props = fiber.memoizedProps;
      if (!props) continue;
      if (!thread) thread = [props.conversationId, props.threadId].find(valid);
      if (!thread) {
        hostId ??= props.executionTargetHostId;
        project ??= props.selectedProject;
      }
      if (!turn && valid(props.turnId)) turn = props.turnId;
      if (thread && turn) break;
    }
    const key = el?.closest('[data-turn-key]')?.dataset.turnKey?.split(':turn:')[1];
    const projectId = !thread && hostId === 'local' && project?.type === 'local' && valid(project.projectId)
      ? project.projectId : null;
    return { thread, projectId, turn: turn || (valid(key) ? key : null) };
  }
  const style = document.createElement('style');
  style.id = 'codex-pulse-layout';
  style.textContent = factories.pickerCss + `
    /* The floating summary shifts both columns by half its reserved width.
       Spend the empty right margin first, preserving native clearance on narrow panes. */
    [data-codex-composer-reference-drop-target]:has([data-summary-panel-variant])
      .thread-scroll-container:has(.thread-composer-column [data-composer-leading-controls]) > [class*="shiftWithTranscript-"] {
      --codex-shift:var(--thread-content-x,0px);
      --codex-column:var(--thread-content-responsive-max-width,var(--thread-content-max-width));
      translate:clamp(var(--codex-shift),calc((100% - var(--codex-column)) / 2 + 2 * var(--codex-shift) - 12px),0px)!important;
    }
    [data-codex-pulse-row] > [data-composer-leading-controls] > :has([data-composer-navigation-target=permissions]) {order:3!important;flex:0 0 auto!important}
    [data-codex-pulse-row] [data-codex-model-wrapper] {order:1!important;flex:0 0 auto!important}
    [data-codex-pulse-row] [class*="FooterActions"] {order:4!important;margin-inline-start:0!important}
    [data-codex-pulse-row] > [data-ag-pulse-bar] {order:2!important;flex:1 1 0!important;align-items:center;justify-content:center;min-width:0!important;max-width:none!important;position:relative;z-index:2}
    [data-codex-question-row] {display:flex;flex:none;flex-wrap:wrap;align-items:center;column-gap:8px;min-width:0;padding-bottom:4px}
    [data-codex-question-row] > :first-child {flex:1 1 310px;min-width:0}
    [data-codex-question-row] > :first-child:is(:empty,:has(> [data-empty])) {display:none}
    [data-codex-question-row] > [data-ag-pulse-bar] {flex-basis:360px!important}
    [data-codex-dot-row] {display:flex;align-items:center;gap:6px;min-width:0;padding-bottom:5px}
    [data-codex-dot-row] > :first-child {flex:1 1 0;min-width:0;order:3}
    [data-codex-dot-row] > [data-ag-pulse-bar] {flex:0 0 min(174px,48%)!important;justify-content:flex-start!important}
    [data-codex-pulse-row][data-narrow] [data-codex-model-wrapper] {flex:0 1 auto!important;max-width:28%}
    [data-codex-pulse-row][data-narrow] [data-composer-navigation-target=reasoning] {max-width:100%;overflow:hidden}
    [data-codex-report] {width:100%; min-width:0}
    [data-codex-report] .ag-pulse-turn-footer {color:var(--color-text-secondary,#737982);font-size:11px;line-height:1.6;padding:8px 0 2px}
    [data-codex-report] .ag-pulse-turn-footer-text {white-space:normal;overflow:visible;overflow-wrap:anywhere}
    [data-codex-report] button {visibility:hidden}
    [data-codex-report]:hover button {visibility:visible}
    /* The home rail normally overlaps the rounded editor by 20px. Keep its
       native scroll area, selectors and menus, with one shared toolbar row. */
    [data-composer-placement=home] [data-composer-rail-placement=above][data-composer-rail]:has([data-codex-quick]) {
      margin:0 4px 5px!important;padding:0!important;background:transparent!important;border:0!important;box-shadow:none!important
    }
    [data-composer-placement=home] [data-composer-utility-rail]:has([data-codex-quick]) {
      padding:0 3px!important;background:transparent!important;border-radius:0!important;container:codex-home / inline-size
    }
    [data-composer-placement=home] [data-composer-footer-responsive]:has(> [data-codex-quick]) {
      padding:2px!important;gap:6px;align-items:center;border-radius:15px;
      --tools-ink:#586175;--tools-bg:#f4f5f7;color:var(--tools-ink);background:var(--tools-bg)
    }
    [data-composer-placement=home] [data-composer-footer-responsive]:has(> [data-codex-quick][data-theme=dark]) {
      --tools-ink:#c0c6d2;--tools-bg:#292b30
    }
    [data-composer-placement=home] [data-composer-footer-responsive]:has(> [data-codex-quick][data-style=classic]) {
      border-radius:5px;--tools-radius:4px
    }
    [data-composer-placement=home] [data-composer-utility-bar-scroll-area]:has(~ [data-codex-quick]) {
      flex:0 1 auto;max-width:calc(100% - 350px);margin:0
    }
    [data-composer-placement=home] [data-composer-utility-bar-scroll-area]:has(~ [data-codex-quick]) > div {gap:2px}
    [data-composer-placement=home] [data-composer-utility-bar-scroll-area]:has(~ [data-codex-quick]) button {
      height:26px;min-height:0;color:var(--tools-ink);font-size:12px;font-weight:550;border-radius:var(--tools-radius,99px)
    }
    [data-composer-placement=home] [data-composer-utility-bar-scroll-area]:has(~ [data-codex-quick]) button[aria-haspopup]:is(:hover,[aria-expanded=true]) {
      background:color-mix(in srgb,var(--tools-ink) 14%,transparent)!important;
      box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--tools-ink) 46%,transparent)
    }
    [data-composer-placement=home] [data-composer-utility-bar-scroll-area]:has(~ [data-codex-quick]) button :is(svg,[data-tooltip-overflow-target]) {
      color:var(--tools-ink);font-size:12px
    }
    [data-composer-placement=home] [data-composer-utility-bar-scroll-area]:has(~ [data-codex-quick]) svg {width:14px;height:14px}
    [data-composer-placement=home] [data-composer-utility-bar-scroll-area] button [data-codex-caption] {font-size:0!important}
    [data-composer-placement=home] [data-codex-caption]::after {content:attr(data-codex-caption);font-size:12px}
    @container codex-home (max-width:640px) {
      [data-composer-placement=home] [data-composer-footer-responsive]:has(> [data-codex-quick]) {flex-wrap:wrap;row-gap:0}
      [data-composer-placement=home] [data-composer-utility-bar-scroll-area]:has(~ [data-codex-quick]) {flex-basis:100%;max-width:100%}
    }
  `;
  document.head.append(style);
  const css = `
    :host {--pulse-accent:#b38008!important;--pulse-quota-accent:var(--pulse-accent)!important;--pulse-ring:var(--pulse-accent)!important;--pulse-emphasis:var(--pulse-accent)!important}
    :host([data-pulse-theme=dark]) {--pulse-accent:#e8b931!important}
    :host([data-pulse-theme=dark][data-codex-theme=light]) .bar,
    :host([data-pulse-theme=light][data-codex-theme=dark]) .bar {background:var(--pulse-background)!important}
    :host .bar{flex:none!important;width:max-content!important;max-width:none!important;white-space:nowrap}
    :host([data-codex-dot]) .bar > :not([data-card=quota]) {display:none!important}
    :host([data-codex-dot]) #quota-text::before {content:"Codex";font-weight:600;margin-right:2px}
    :host([data-codex-dot].icons-only) .bar [data-card=quota] {flex-basis:auto;width:auto;gap:3px}
    :host([data-codex-dot].icons-only) .bar [data-card=quota]::before {content:"Codex";font-size:11px}
    :host([data-codex-density=snug]) .bar{padding-inline:2px!important}
    :host([data-codex-density=snug]) .bar .chip{padding-inline:3px!important;gap:3px!important;font-size:10.8px!important}
    :host([data-codex-density=snug]) .bar .chip::after{margin-inline:2px!important}
    .card,.turn-popover,.comp-drilldown-popover,.language-guide,.waterline-tip {
      border:1.5px solid transparent!important;border-radius:13px!important;
      background:linear-gradient(var(--codex-panel),var(--codex-panel)) padding-box,
        linear-gradient(135deg,color-mix(in srgb,var(--pulse-accent),white 24%),var(--pulse-accent) 55%,color-mix(in srgb,var(--pulse-accent),white 38%)) border-box!important;
      box-shadow:0 6px 24px #0002,0 0 12px color-mix(in srgb,var(--pulse-accent) 13%,transparent)!important;
      --codex-panel:#fffefa;
    }
    :host([data-pulse-theme=dark]) :is(.card,.turn-popover,.comp-drilldown-popover,.language-guide,.waterline-tip){--codex-panel:#201f1d}
    .composition-seg-cached{background:#28cca2;fill:#28cca2}.composition-seg-fresh{background:#8a8af2;fill:#8a8af2}
    .composition-seg-generated{background:#ee9140;fill:#ee9140}
    .quota-reset-row{flex-wrap:wrap;row-gap:4px}
    :host([lang=en]) .quota-reset-row .composition-toggle-btn{padding-inline:4px;font-size:10px}
    .trend-line{--pulse-emphasis:var(--pulse-accent)}
    .bar [data-window=weekly] #quota-text,.bar #quota-text [data-window=weekly] {color:var(--pulse-bar-weekly,var(--pulse-bar-quota,inherit))}
    .bar [data-card=quota] .quota-ring [data-ring-arc=weekly][data-arc-level=ok],
    .bar [data-card=quota][data-window=weekly] .quota-ring [data-ring-arc=single][data-arc-level=ok] {
      stroke:var(--pulse-bar-weekly,var(--pulse-bar-quota,var(--pulse-quota-accent)))
    }
    .settings-cols,.settings-section {align-content:start;align-items:start}
    .settings-cols .settings-section+.settings-section {padding-top:0;border:0}
    .settings-body,.settings-section,.bar-customize-list,.bar-color-list,.settings-kv-list {grid-template-columns:minmax(0,1fr)}
    .settings-kv,.bar-color-row {flex-wrap:wrap}
    .quick-settings .bar-color-label {flex:1}
    .quick-settings .bar-color-row:has([aria-checked=false]) .bar-color-label {color:var(--pulse-muted)}
    .settings-body {container:codex-settings / inline-size;text-align:left}
    .settings-kv .language-options {max-width:100%;flex-wrap:wrap}
    @container codex-settings (max-width:420px) {
      .settings-cols {grid-template-columns:1fr}
      .quick-settings .bar-color-ctrls {order:3;flex-basis:100%}
    }
    [data-setting-key="barPlacement"],[data-setting-key="quotaMount"],[data-setting-key="liveSessions"],
    [data-setting-key="accountSwitcher"],[data-setting-key="quotaFetch"],.settings-kv:has(#host-i18n-label),
    .bar-migrate-note,.language-guide{display:none!important}
  `;
  function theme() {
    const root = document.documentElement;
    return root.dataset.theme || (root.classList.contains('dark') || getComputedStyle(root).colorScheme === 'dark' ? 'dark' : 'light');
  }
  function mark(el, key, value) {
    if (el && el.getAttribute(key) !== value) el.setAttribute(key, value);
  }
  const auxiliaryRows = new Map();
  function findComposers() {
    const results = [];
    for (const box of document.querySelectorAll('[class*="ComposerLayoutRoot"]')) {
      if (box.clientWidth < 120 || box.closest('[hidden],[inert],[data-composer-appearance="discussion"]')) continue;
      const editor = box.querySelector('.ProseMirror,[contenteditable=true],textarea');
      if (!editor || !editor.getClientRects().length) continue;
      const dot = !!box.closest('[data-dot-composer]');
      // Both grids share their native footer with the editor. Mount above it.
      if (dot || box.parentElement.matches('[data-question-open],.composer-question-open')) {
        let toolsRow = auxiliaryRows.get(box);
        if (!toolsRow) {
          toolsRow = document.createElement('div');
          toolsRow.dataset.codexPulseRow = '';
          toolsRow.append(document.createElement('div'));
          auxiliaryRows.set(box,toolsRow);
        }
        toolsRow.toggleAttribute('data-codex-dot-row',dot);
        toolsRow.toggleAttribute('data-codex-question-row',!dot);
        if (toolsRow.nextElementSibling !== box) box.before(toolsRow);
        const slot = toolsRow.firstElementChild;
        results.push({ box, row:toolsRow, branch:slot, quickSlot:slot, model:null, editor, dot, kind:'ide' });
        continue;
      }
      const branch = box.querySelector('[data-composer-leading-controls]');
      const trailing = box.querySelector('[data-composer-trailing-controls]');
      if (!branch || !trailing) continue;
      const row = branch.parentElement;
      if (row !== trailing.parentElement) continue;
      if (getComputedStyle(row).display !== 'flex') continue;
      const model = trailing.querySelector('[data-selected-reasoning-effort],[data-composer-navigation-target=reasoning]');
      let wrap = model;
      for (let el = model; el && el !== row; el = el.parentElement) {
        if (getComputedStyle(el).display !== 'contents') wrap = el;
      }
      if (wrap && !wrap.contains(trailing.querySelector('[data-dictation-button]'))) mark(wrap, 'data-codex-model-wrapper', '');
      mark(row, 'data-codex-pulse-row', '');
      row.toggleAttribute('data-narrow', row.clientWidth < 470);
      results.push({ box, row, branch, model, editor, kind:'ide' });
    }
    // Move both bars in the same layout pass, before removing the old row.
    if (auxiliaryRows.has(results[0]?.box)) quick.place(results[0]);
    for (const [box,row] of auxiliaryRows) {
      if (results.some(found=>found.row===row)) continue;
      row.remove();
      auxiliaryRows.delete(box);
    }
    return results;
  }
  function conversationId(found) {
    return identity(found?.box).thread || found?.box?.dataset.previewId || null;
  }
  function fit(found, node, minimal) {
    const root = node.shadowRoot;
    if (!root?.querySelector('.bar')) return;
    if (!root.getElementById('codex-theme')) {
      const s = document.createElement('style');
      s.id = 'codex-theme';
      s.textContent = css;
      root.append(s);
    }
    mark(node, 'data-codex-theme', theme());
    node.toggleAttribute('data-codex-dot',!!found.dot);
    if (found.dot) minimal=false;
    const width = node.clientWidth;
    const bar = root.querySelector('.bar');
    const snug = width < 485;
    mark(node,'data-codex-density', snug ? 'snug' : 'full');
    node.classList.toggle('minimal', minimal);
    node.classList.remove('minimal-empty','minimal-icon');
    // Measure once per width or text change. Never scale popovers or native controls.
    const key = [width, bar.textContent, minimal, found.dot, node.dataset.visualStyle, node.dataset.cacheChipMode,
      ...Array.from(bar.querySelectorAll('.chip:not([hidden])'),chip=>chip.dataset.card)].join('|');
    if (node._codexSize !== key) {
      node._codexSize = key;
      node.classList.remove('icons-only');
      bar.style.zoom = '1';
      const full = bar.scrollWidth;
      const icons = minimal || width < full * .82;
      node.classList.toggle('icons-only', icons);
      if (icons) node.classList.toggle('minimal', minimal);
      const natural = Math.max(1, bar.scrollWidth);
      bar.style.zoom = String(Math.max(.72, Math.min(1, (width - 2) / natural)));
      mark(node,'data-density', icons ? 'icons' : 'full');
      const blocked = natural * .72 > width;
      mark(node,'data-layout', blocked ? 'blocked' : 'ready');
      node.inert = blocked;
    }
  }
  function reports(found, turns, write) {
    const thread = conversationId(found);
    const byId = new Map(turns.map(t => [t.id,t]));
    const alive = new Set(), seen = new Set();
    for (const row of document.querySelectorAll('.turn-action-controls,[class*="actionRow-"]')) {
      if (row.closest('[data-local-conversation-user-anchor],[data-message-author-role=user]')) continue;
      const ids = identity(row);
      if (!thread || (ids.thread || row.dataset.previewThread) !== thread) continue;
      const turn = byId.get(ids.turn || row.dataset.previewTurn);
      if (!turn || seen.has(turn.id) || !row.closest('[data-local-conversation-final-assistant=true],[data-message-author-role=assistant]')) continue;
      seen.add(turn.id);
      let slot = row.previousElementSibling;
      if (!slot?.hasAttribute('data-codex-report')) {
        slot = document.createElement('div');
        slot.dataset.codexReport = '';
        row.before(slot);
      }
      alive.add(slot);
      write(slot, turn);
    }
    for (const el of document.querySelectorAll('[data-codex-report]')) if (!alive.has(el)) el.remove();
  }
  const surface = { setMarkup, findComposers, conversationId, fit, reports, nativeReserve:()=>0, usageHostLabel:'Codex',
    conversationState: found => ({id:conversationId(found),status:conversationId(found)?'active':'new'}) };
  let choice = initialPrefs.language || 'auto';
  const resolve = () => factories.resolveLanguage(choice, document.documentElement.lang, navigator.language);
  let snapshot, refresh = false, prefs = {...initialPrefs, language:resolve()}, changes = {};
  surface.quickSettings = factories.quickSettings;
  surface.quickPreferences = () => ({quickOrder:prefs.quickOrder || factories.quickIds, quickHidden:prefs.quickHidden || []});
  surface.saveQuick = patch => host.setPreferences(patch);
  surface.resetQuick = () => surface.saveQuick({quickOrder:factories.quickIds, quickHidden:[]});
  surface.followsHost = () => choice === 'auto';
  surface.chooseLanguage = (code, choose) => {
    choice = code;
    return choose(resolve());
  };
  const host = {
    getMetrics: async (input={}) => {
      if (input.quotaRefresh || input.force) refresh = true;
      const same = input.conversationId && input.conversationId === snapshot?.speed?.conversationId;
      const {local,insights,...metrics}=snapshot || {};
      return factories.localizeMetrics({...metrics, enabled:true, connection:'live', theme:theme(),
        preferences:prefs, speed:same ? snapshot.speed : null}, prefs.language);
    },
    getPreferences: async () => prefs,
    setPreferences: async patch => {
      if (patch.language && patch.language !== resolve()) {
        choice = patch.language;
        patch = {...patch, language:resolve()};
      }
      prefs = { ...prefs, ...patch, revision:prefs.revision + 1 };
      Object.assign(changes,patch);
      if (patch.quickOrder || patch.quickHidden) quick.syncTools();
      if (patch.language) {
        // The upstream picker accepts concrete languages only. Persist the actual choice.
        changes.language = choice;
        quick.syncLanguage();
        surface.metricsReady?.();
      }
      return prefs;
    },
    // Leave command submission to the user and never replace an existing draft.
    compactChat: async () => {
      const found = findComposers()[0];
      if (found?.dot) return {ok:false};
      const editor = found?.editor;
      if (editor && editor === document.activeElement && !editor.textContent.trim() && !editor.querySelector('img,[data-attachment]')) {
        document.execCommand('insertText',false,'/compact');
      }
      return {ok:false};
    },
    report: () => {},
  };
  const event = e => {
    if (e.source === window && e.origin === location.origin && e.data?.type === 'mcp-notification' &&
      ['account/rateLimits/updated','turn/completed'].includes(e.data.method)) refresh = true;
  };
  const quick=factories.quickTools({editorView,promptEditor:factories.promptEditor,promptIssue:factories.promptIssue,homeMenus:factories.homeMenus,insightsPanel:factories.insightsPanel, prefs, getTools:surface.quickPreferences,
    save:host.setPreferences, version, repoMenu:factories.repoMenu,markup:setMarkup,commands:factories.commands,css:factories.quickCss,conversationId,identity,getLanguage:()=>prefs.language});
  let missingRow, misses=0, retryAfter=0;
  function stripReady(row) {
    const strip=row?.querySelector(':scope > [data-ag-pulse-bar]');
    return !!strip?.shadowRoot?.querySelector('.bar');
  }
  function status() {
    const language = resolve();
    if (surface.followsHost() && language !== prefs.language) {
      prefs = {...prefs, language, revision:prefs.revision + 1};
      window.__agPulseOnPreferences?.(prefs);
      surface.metricsReady?.();
    }
    const found = findComposers()[0];
    const row=found?.row;
    if (missingRow!==row) { missingRow=row; misses=0; }
    if (!row || stripReady(row) || document.hidden) misses=0;
    else if (++misses>=3 && Date.now()>=retryAfter) {
      // Give normal reflows time to settle. Only rebuild the affected strip.
      retryAfter=Date.now()+30000;
      misses=0;
      surface.repairStrip?.(row);
    }
    const mounted=stripReady(row);
    if (found) found.projectId=identity(found.box).projectId;
    const side=quick.mount(found,theme(),snapshot?.local,mounted);
    const canReload = mounted && quick.canReload() &&
      !row.querySelector('[data-ag-pulse-bar]')?.shadowRoot?.querySelector('#pulse-settings-dialog[data-open]');
    const thread = found?.dot ? null : conversationId(found);
    const result = { canReload, updateNotice:quick.updateNotice(canReload), insights:quick.query(), language:prefs.language.startsWith('zh')?'zh-CN':'en', action:quick.takeAction(), ...quick.nextPackets(mounted), optimize:quick.optimizer.packet(mounted), side, parked:mounted ? quick.parked() : [], version, mounted, thread, projectId:found?.projectId, refresh, changes };
    refresh = false;
    changes = {};
    return result;
  }
  function dispose() {
    window.removeEventListener('message',event);
    window.__agPulseDispose?.();
    quick.dispose();
    for (const row of auxiliaryRows.values()) row.remove();
    auxiliaryRows.clear();
    style.remove();
    for (const el of document.querySelectorAll('[data-codex-report]')) el.remove();
    for (const el of document.querySelectorAll('[data-codex-pulse-row]')) {
      el.removeAttribute('data-codex-pulse-row');
      el.removeAttribute('data-narrow');
    }
    for (const el of document.querySelectorAll('[data-codex-model-wrapper]')) el.removeAttribute('data-codex-model-wrapper');
    for (const key of ['__agPulseSurface','agPulseHost','__codexQuota','__agPulseI18nFactory','__agPulseThemeFactory','__agPulseUsageFactory']) delete window[key];
  }
  window.__agPulseSurface = surface;
  window.agPulseHost = host;
  window.__agPulseI18nFactory = factories.i18n;
  window.__agPulseThemeFactory = factories.theme;
  // The local logs do not provide a reliable account boundary.
  window.__agPulseUsageFactory = options => factories.usage({...options, onScope:null, guideDismissed:true});
  window.__codexQuota = { status, update(value) {
    const initial = !snapshot || snapshot.speed?.conversationId !== value.speed?.conversationId;
    const {optimization,...dashboard}=value;
    snapshot = dashboard;
    if (value.dashboardUpdate) quick.syncUpdate(value.dashboardUpdate.phase);
    quick.optimizer.receive(optimization);
    if (value.local) quick.syncNext(value.local);
    if (value.insights) quick.receive(value.insights);
    if (initial) surface.metricsReady?.();
  }, dispose };
  window.addEventListener('message',event);
  try { factories.install(); } catch (error) { dispose(); throw error; }
  return status();
}
