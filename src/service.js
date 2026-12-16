import { pulseStatus } from './pulse-status.js';
import { buildInsights } from './insights.js';
import { randomUUID } from 'node:crypto';
import { restartReminder } from './recovery.js';
import { CdpClient } from './cdp-client.js';
import { PreviewServer } from './preview-server.js';
import { QuotaStore } from './quota.js';
import { buildPulseBundle } from './pulse-bundle.js';
import { PrefsStore } from './prefs-store.js';
import { SessionMonitor } from './session-parser.js';
import { AgyMetricsAdapter, mapQuotaGroups } from './agy-adapter.js';

import { repositoryLookup } from './repository.js';
import { activeDirectory, activeSession, projectDirectory, SideChats } from './local-tools.js';
import { PromptOptimizer } from './optimize-prompt.js';
import { NextPrompts } from './next-prompt.js';
import { readFileSync } from 'node:fs';
import { updater } from './updates.js';

export async function start(release) {
  const readRepo=repositoryLookup();
  const pkg = JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'));
  const version = release ? pkg.version+'+'+release.sha.slice(0,10) : pkg.version;
  const updates = release && updater(release, () => { void stop(); });
  const args = process.argv.slice(2);
  const portArg = (key, fallback) => args.includes(key) ? Number(args[args.indexOf(key) + 1]) : fallback;
  const store = new QuotaStore();
  const monitor = new SessionMonitor();
  const side = new SideChats(thread => activeDirectory(monitor,thread));
  const optimizer = new PromptOptimizer();
  const next = new NextPrompts(thread => activeSession(monitor,thread));
  const adapter = new AgyMetricsAdapter({monitor});
  const prefs = new PrefsStore();
  const preferences = () => ({...prefs.get(), usageScope:'local', barPlacement:'inline', quotaMount:'bar', liveSessions:false, barVisualStyleGuideDismissed:true});
  const getBundleCode = () => buildPulseBundle(version, preferences());
  let last, workspace;
  function clearWorkspace() {
    last = workspace = null;
  }
  const onRpc = (_type, status) => {
    if (status.changes && Object.keys(status.changes).length) prefs.set(status.changes);
    void store.get(status.refresh);
    const quota = store.snapshot();
    const input = { conversationId:status.thread || null, domTelemetry:{} };
    const metrics = adapter.buildMetrics(input,preferences());
    const limits = quota.windows.map(w => ({windowMinutes:w.minutes,remainingPercent:w.remaining,resetsAt:w.reset}));
    metrics.groups = limits.length ? mapQuotaGroups({limitId:'codex',primary:limits[0],secondary:limits[1]}) : [];
    if (quota.failed || (quota.updated && Date.now()-quota.updated>125000)) metrics.quotaError='上次同步已过期，请刷新';
    if (_type==='preview') return metrics;
    // Keep session and request lists out of both the preview and ordinary polling.
    const insights = status.insights ? buildInsights(adapter.sessions,status.insights,
      {cdp,monitor,quota,thread:status.thread}) : undefined;
    if (insights && status.insights.sections?.includes('health')) insights.pulse=pulseStatus();
    if (updates) {
      if (status.insights?.checkUpdate) void updates.request();
      metrics.dashboardUpdate = updates.info();
      if (insights) insights.update = metrics.dashboardUpdate;
    }
    const cwd=activeDirectory(monitor,status.thread);
    const chat=side.poll(status.thread,cwd,status.side,status.parked);
    const optimization=optimizer.poll(status);
    const draft=next.poll(status.thread,status.next,status.parkedNext);
    if (!status.thread) {
      clearWorkspace();
      const {projectId}=status;
      // Drafts may show a repository but never receive a branch or BTW scope.
      const local=projectId ? {thread:null,projectId,...readRepo(projectDirectory(projectId))} : undefined;
      return {...metrics,insights,local,optimization};
    }
    last = metrics;
    if (workspace?.thread!==status.thread || workspace?.cwd!==cwd) {
      workspace={thread:status.thread,cwd,scope:randomUUID()};
    }
    const {scope}=workspace;
    const action=status.action?.thread===status.thread && status.action.scope===scope ? status.action : null;
    const local={thread:status.thread,available:!!cwd,scope,...draft,...readRepo(cwd,action,status.language),...chat};
    return {...metrics,local,insights,optimization};
  };
  const previewOnly = args.includes('--preview-only');
  const cdp = previewOnly ? null : new CdpClient({
    port: portArg('--port', 9222), version, getBundleCode, onRpc, onRendered:updates?.tick, onMissingComposer:()=>{ clearWorkspace(); optimizer.close(); },
    onUnmount:()=>{ clearWorkspace(); side.close(); next.close(); optimizer.close(); },
    onStatusChange: s => console.log('[quota]',new Date().toISOString(),
      s.connected ? (s.mounted ? 'Mounted' : 'Waiting for composer') : s.lastError),
  });
  const server = args.includes('--no-preview') ? null : new PreviewServer({
    port: portArg('--preview-port', 43188),
    getBundleCode: () => buildPulseBundle(version, {language:'auto',revision:1,turnFooter:true,liveSessions:false,languageGuideDismissed:true}),
    onRead: () => { void store.get(); },
    getState: () => ({
      version, snapshot: store.snapshot(),
      cdp: { connected: !!cdp?.connected, mounted: !!cdp?.mounted, previewOnly },
    }),
    onRefresh: () => store.get(true),
    getPreview: () => {
      const metrics = cdp?.connected && cdp.mounted && last ? last : onRpc('preview',{});
      const {preferences, dashboardUpdate, ...publicMetrics} = metrics;
      const speed = metrics.speed;
      return {...publicMetrics, speed: speed ? {...speed, conversationId:'preview', turns:speed.turns.slice(-1).map(t=>({...t,id:'preview-turn'}))} : null};
    },
  });

  if (server) {
    const port=await server.start();
    console.log('[quota] Local preview on',port);
    if (previewOnly && process.stdout.isTTY) {
      console.log('Private 15-minute URL, do not share: http://127.0.0.1:'+port+'/#'+server.access.issue());
    }
  }
  cdp?.startReconnectLoop();
  // Only the installed login service may request a restart confirmation.
  if (cdp?.port === 9222 && process.env.XPC_SERVICE_NAME === 'com.codex.context-dashboard') {
    const check = restartReminder();
    setInterval(() => {
      void check(!cdp.connected && cdp.lastError === 'Waiting for local ChatGPT')
        .catch(() => console.warn('[quota] Restart reminder unavailable'));
    }, 12000).unref();
  }
  void store.get();
  async function stop() {
    next.close();
    optimizer.close();
    side.close();
    await Promise.all([cdp?.cleanup(), server?.stop()]);
    process.exit(0);
  }
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
}
