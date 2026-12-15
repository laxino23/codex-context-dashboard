import { dashboardWidget, dashboardLanguage } from './dashboard-brand.js';
import { resolveLanguage, localizeMetrics } from './locale.js';
import { readFileSync } from 'node:fs';
import { insightsPanel } from './insights-panel.js';
import { quickTools } from './quick-tools.js';
import { repoMenu } from './repo-menu.js';
import { commands } from './commands.js';
const quickCss = ['quick-style.css','insights.css'].map(name => readFileSync(new URL(name,import.meta.url),'utf8')).join('\n');
import { createRequire } from 'node:module';
import { installDesktop } from './pulse-desktop.js';
import { setMarkup } from './pulse-markup.js';

const require = createRequire(import.meta.url);
const upstream = name => require('../vendor/agy-1.0.33/' + name + '.cjs').toString();
function replace(source, marker, value) {
  const next = source.replace(marker, () => value);
  if (next === source) throw Error('AGY adapter marker missing: ' + marker);
  return next;
}

export function buildPulseBundle(version, prefs) {
  let ui = dashboardWidget(upstream('inline-widget'));
  const hook = (marker, value) => { ui = replace(ui, marker, value); };
  hook('const instances=[];', `const instances=[];
    surface.metricsReady=()=>{for(const instance of instances)instance.refreshMetrics();};
    surface.repairStrip=row=>{
      if(disposed||instances.some(inst=>inst.usageDashboard?.isOpen))return;
      const index=instances.findIndex(inst=>inst.composer?.row===row);
      if(index>=0)instances.splice(index,1)[0].dispose();
      mount();
    };`);
  hook('    syncTurnFooters,clearTurnFooters,hideTurnPopover,','    refreshMetrics:refresh,syncTurnFooters,clearTurnFooters,hideTurnPopover,');
  hook("    for(const el of document.querySelectorAll('[data-ag-pulse-turn-footer]'))el.remove();",
    "    for(const el of document.querySelectorAll('[data-codex-report]'))el.remove();");
  hook('function fit(){', 'function fit(){if(composer && node && !parked) return surface.fit(composer,node,stripMode.mode==="minimal");');
  hook(/    const toolbars=Array.from\(document.querySelectorAll\('\[data-testid="cascade-system-message-toolbar"\]'\)\);[\s\S]*?(?=\n    if\(turnPopAnchor&&!turnPopAnchor.isConnected\))/, `
    surface.reports(composer,turns,(slot,turn)=>upsertTurnFooter(slot,formatTurnFooter(turn),turn));
`);
  hook('language.chooseQuotaGroup(groups,models,chosen)', 'groups[0]||null');
  hook("text('composition-source',isHost?sourceTag:[injection,sourceTag].filter(Boolean).join(' · '));", "text('composition-source',composition.caption || sourceTag);");
  hook("label:t(COMPOSITION_LABELS[segment.id]||'compositionTitle')", "label:segment.label||t(COMPOSITION_LABELS[segment.id]||'compositionTitle')");
  hook("exact:segment.id==='customization'", "exact:segment.exact===true||segment.id==='customization'");
  hook("const mode=barPlacement.placement;", "const mode='inline';");
  hook("Date.now()-lastFetch>(document.hidden?10000:2200)", "Date.now()-lastFetch>(document.hidden?5000:900)");
  hook("const readText=()=>(editor.textContent", "if(editor.closest('[data-preview-id]'))return;const readText=()=>(editor.textContent");
  // A Codex command is staged only. Do not ship AGY's send-button fallback.
  hook(/      let inserted=false;[\s\S]*?(?=    }finally\{compactDispatching=false;)/, '      return;\n');
  hook(/    text\('speed-times',[^\n]+\n    attribute\(\$\('speed-meta'\)[^\n]+/, `
    text('speed-times',speed?.latestDurationSeconds ? (language.language.startsWith('zh')?'本轮耗时 ':'This turn: ') + seconds(speed.latestDurationSeconds) : '—');
    attribute($('speed-meta'),'title',(language.language.startsWith('zh')?'最近完成轮次耗时 · 会话正文输出 / 思考输出':'Last completed turn · Response / reasoning tokens'));
    attribute($('speed-hero'),'title',(language.language.startsWith('zh')?'按本地 Token 记录估算，包含工具等待时间':'Estimated from local token logs, including tool waits'));
    attribute($('session-speed-cell'),'title',(language.language.startsWith('zh')?'已完成轮次输出 ÷ 扣除首字等待后的时长，包含工具等待':'Output divided by time after the first token, including tool waits'));
    attribute($('speed-basis-tag'),'title',(language.language.startsWith('zh')?'含思考输出和工具等待时间':'Includes reasoning tokens and tool waits'));
    attribute($('context-compact-btn'),'title',(language.language.startsWith('zh')?'输入框为空且会话空闲时填入 /compact，由你确认发送':'Insert /compact in an empty, idle chat. Review before sending.'));
  `);
  let language = replace(dashboardLanguage(upstream('i18n')),'本机 {host} · 全部流经统计','本机 {host} · 所有账号的未归档会话');
  language = replace(language,"quotaResetExact:'Exact time'","quotaResetExact:'Time'");
  language = replace(language,"quotaResetExactTz:'Exact + zone'","quotaResetExactTz:'Time + zone'");
  language = replace(language,'Local {host} · all local','Local {host} · Unarchived chats across accounts');
  language = replace(language,'const options=languages.map(({code,name})=>{',`
    const surface=window.__agPulseSurface;
    const selectedCode=()=>surface.followsHost()?'auto':language;
    const options=[{code:'auto',name:'Auto'},...languages].map(({code,name})=>{`);
  language = replace(language,'close();void choose(code);','close();void surface.chooseLanguage(code,choose);');
  language = replace(language,'caption.textContent=languages.find(item=>item.code===language).name;',`
    options[0].item.firstElementChild.textContent=language.startsWith('zh')?'跟随 ChatGPT':'Follow ChatGPT';
    caption.textContent=(surface.followsHost()?'Auto · ':'')+languages.find(item=>item.code===language).name;`);
  language = replace(language,/item\.dataset\.language===language/g,'item.dataset.language===selectedCode()');
  // This renderer has no provider quota pools. Keep the actual per-model table.
  const usage = replace(upstream('usage-ui').replace("hostLabel='Antigravity'", "hostLabel='Codex'"),
    /    const pools=\{gemini:[\s\S]*?(?=    const modelEntries=Object.entries\(rangeTotals.models\);)/, '');
  const factories = '{insightsPanel:' + insightsPanel + ',resolveLanguage:' + resolveLanguage + ',localizeMetrics:' + localizeMetrics + ',repoMenu:' + repoMenu + ',quickTools:' + quickTools + ',commands:' + commands + ',quickCss:' + JSON.stringify(quickCss) + ',i18n:' + language + ',theme:' + upstream('theme') + ',usage:' + usage + ',install:' + ui + '}';
  return '(' + installDesktop + ')(' + JSON.stringify(version) + ',' + factories + ',' + setMarkup + ',' + JSON.stringify(prefs).replaceAll('<','\\u003c') + ')';
}
