import { readFileSync } from 'node:fs';
import { quickTools } from './quick-tools.js';
import { repoMenu } from './repo-menu.js';
import { commands } from './commands.js';
const quickCss=readFileSync(new URL('./quick-style.css',import.meta.url),'utf8');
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
  let ui = upstream('inline-widget');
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
    text('speed-times',speed?.latestDurationSeconds ? '本轮耗时 ' + seconds(speed.latestDurationSeconds) : '—');
    attribute($('speed-meta'),'title','最近完成轮次耗时 · 会话正文输出 / 思考输出');
    attribute($('speed-hero'),'title','按本地 Token 记录估算，包含工具等待时间');
    attribute($('session-speed-cell'),'title','已完成轮次输出 ÷ 扣除首字等待后的时长，包含工具等待');
    attribute($('speed-basis-tag'),'title','含思考输出和工具等待时间');
    attribute($('context-compact-btn'),'title','输入框为空且会话空闲时填入 /compact，由你确认发送');
  `);
  const language = replace(upstream('i18n'),'本机 {host} · 全部流经统计','本机 {host} · 所有账号的未归档会话');
  const factories = '{repoMenu:' + repoMenu + ',quickTools:' + quickTools + ',commands:' + commands + ',quickCss:' + JSON.stringify(quickCss) + ',i18n:' + language + ',theme:' + upstream('theme') + ',usage:' + upstream('usage-ui') + ',install:' + ui + '}';
  return '(' + installDesktop + ')(' + JSON.stringify(version) + ',' + factories + ',' + setMarkup + ',' + JSON.stringify(prefs).replaceAll('<','\\u003c') + ')';
}
