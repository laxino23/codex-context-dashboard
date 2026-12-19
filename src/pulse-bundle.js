import { dashboardWidget, dashboardLanguage } from './dashboard-brand.js';
import { resolveLanguage, localizeMetrics } from './locale.js';
import { readFileSync } from 'node:fs';
import { insightsPanel } from './insights-panel.js';
import { homeMenus } from './home-menus.js';
import { promptIssue } from './optimize-prompt.js';
import { promptEditor } from './prompt-editor.js';
import { quickTools } from './quick-tools.js';
import { repoMenu } from './repo-menu.js';
import { extraColors, quickIds, quickSettings } from './composer-settings.js';
import { commands } from './commands.js';
const pickerCss = readFileSync(new URL('home-menus.css',import.meta.url),'utf8');
const quickCss = ['quick-style.css','insights.css'].map(name => readFileSync(new URL(name,import.meta.url),'utf8')).join('\n');
import { createRequire } from 'node:module';
import { installDesktop } from './pulse-desktop.js';
import { setMarkup } from './pulse-markup.js';

const require = createRequire(import.meta.url);
const upstreamColors = require('../vendor/agy-1.0.34/theme.cjs')().BAR_COLOR_KEYS;
const upstream = name => require('../vendor/agy-1.0.34/' + name + '.cjs').toString();
function replace(source, marker, value) {
  const next = source.replace(marker, () => value);
  if (next === source) throw Error('AGY adapter marker missing: ' + marker);
  return next;
}

export function buildPulseBundle(version, prefs) {
  let ui = dashboardWidget(upstream('inline-widget'));
  const hook = (marker, value) => { ui = replace(ui, marker, value); };
  // Only the native turn disclosure has a stable Codex equivalent. Keep
  // Pulse's opt-in, manual collapse tracking and modal guard.
  hook(/  const AUTO_EXPAND_SCAN_SELECTOR=[\s\S]*?(?=  const blockExpandVisible=)/, `
  const disclosure='main [data-turn-summary-slot="true"][data-turn-section="disclosure"] button[data-turn-disclosure-button]';
  const AUTO_EXPAND_SCAN_SELECTOR=disclosure+'[aria-expanded="false"]';
  let blockExpandObserver=null,blockExpandScanTimer=0,blockExpandClickListener=null;
  const blockExpandKind=el=>el?.matches(disclosure)&&!el.closest('[contenteditable],[data-message-author-role=user]')?'work':null;
`);
  hook(/  const blockExpandMutationRelevant=[\s\S]*?(?=  const rememberBlockExpandClick=)/, `
  const blockExpandMutationRelevant=record=>{
    const selector='[data-turn-disclosure-button],[aria-modal=true],[role=alertdialog]';
    const relevant=node=>node?.nodeType===1 && (node.matches(selector)||node.querySelector(selector));
    if(record.type==='attributes')return record.attributeName==='aria-modal'||record.target.matches(selector);
    return [...record.addedNodes,...record.removedNodes].some(relevant);
  };
`);
  hook(/    if\(autoExpandBlocks.enabled\)\{\s+const kindGroup=[\s\S]*?(?=    const languageButton=)/,'');
  hook('      void autoExpandKinds.choose([...language.DEFAULT_AUTO_EXPAND_KINDS]);','');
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
  // Dot has account limits, but no verified local session telemetry. Keep
  // the language picker and settings footer on the one available card.
  hook('if(isRemoteFallback())return new Set(', 'if(composer?.dot||isRemoteFallback())return new Set(');
  hook('barGithub.enabled,remoteFallback]);','barGithub.enabled,remoteFallback,composer?.dot]);');
  hook(/attribute\(chipEl,'title',tip\);attribute\(chipEl,'aria-label',tip\);/g,
    "const label=composer?.dot?'Codex · '+tip:tip;attribute(chipEl,'title',label);attribute(chipEl,'aria-label',label);");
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
    text('speed-times',speed?.latestDurationSeconds ? (language.language.startsWith('zh')?'上一轮耗时 ':'Last turn ') + seconds(speed.latestDurationSeconds) : '—');
    attribute($('speed-meta'),'title',(language.language.startsWith('zh')?'最近一轮的耗时 · 当前对话的回复和推理 Token 数':'Last completed turn duration · Reply and reasoning tokens for this chat'));
    attribute($('speed-hero'),'title',(language.language.startsWith('zh')?'按本地 Token 记录估算，包含工具等待时间':'Estimated from local token logs, including tool waits'));
    attribute($('session-speed-cell'),'title',(language.language.startsWith('zh')?'按已完成轮次估算，扣除首个 Token 的等待时间，包含等待工具的时间':'Estimated across completed turns, excluding time to the first token and including tool waits'));
    attribute($('speed-basis-tag'),'title',(language.language.startsWith('zh')?'含思考输出和工具等待时间':'Includes reasoning tokens and tool waits'));
    attribute($('context-compact-btn'),'title',(language.language.startsWith('zh')?'输入框为空且会话空闲时填入 /compact，由你确认发送':'Insert /compact in an empty, idle chat. Review before sending.'));
  `);
  // Extend the existing swatches and contrast correction without editing vendor files.
  const extendColors = source => replace(source, /const BAR_COLOR_KEYS\s*=\s*\[[^\]]+\];/,
    'const BAR_COLOR_KEYS=' + JSON.stringify([...upstreamColors, ...extraColors]) + ';');
  hook('const colorSlots=[', "const accentHex=getComputedStyle(node).getPropertyValue('--pulse-accent').trim();const colorSlots=[");
  hook("['quota','barColorQuota','#0284c7'],", "['quota','barColorQuota',accentHex],['weekly','barColorWeekly',colors.quota||accentHex],");
  hook("['cacheHit','barColorCacheHit','#315fc4']", "['cacheHit','barColorCacheHit',accentHex]");
  hook(`const cls=secondary?' class="quota-secondary"':'';`, `const cls=' data-window="'+w+'"'+(secondary?' class="quota-secondary"':'');`);
  hook("attribute(svgEl,'data-ring-mode',view.dual?'dual':'single');", `
    attribute(chipEl,'data-window',quotaDisplay.value==='both'&&view.dual?null:view.show);
    attribute(svgEl,'data-ring-mode',view.dual?'dual':'single');`);
  hook("attribute(chipEl,'data-quota-level','unknown');", "attribute(chipEl,'data-window',null);attribute(chipEl,'data-quota-level','unknown');");
  hook("const sig=JSON.stringify([language.language,order,", "const sig=JSON.stringify([surface.quickPreferences(),language.language,order,");
  hook('body.replaceChildren(secTheme,cols,note);', `
    const shortcuts = surface.quickSettings({mk,t,buildColorList,activeScheme,settings:surface.quickPreferences(),
      save:surface.saveQuick,refresh:renderSettingsModal});
    body.replaceChildren(secTheme,shortcuts,cols,note);`);
  hook('void barPrefs.reset();', `
    surface.resetQuick();
    void turnFooter.choose(true);
    void barPrefs.reset();
    renderSettingsModal();`);
  let language = replace(dashboardLanguage(upstream('i18n')),'本机 {host} · 全部流经统计','本机 {host} · 所有账号的未归档对话');
  language = extendColors(language);
  // Keep Codex terms and measurement descriptions separate from the upstream dictionaries.
  language = replace(language,'const t=(key,args={})=>',`
    Object.assign(dictionary['zh-CN'],{
      autoExpandBlocks:'自动展开工作耗时详情',
      session:'对话统计',panelSessionToken:'本次对话用量',panelCache:'本次对话用量与缓存',
      sessionAvg:'对话均速',latestSpeed:'最新速度',peakBasis:'近期估算输出速度的最高值，包含等待工具的时间。',
      peakSpeed:'峰值速度',e2eSpeed:'含等待的均速',e2eShort:'含等待',e2eBasis:'已完成轮次的总输出 Token 数除以总耗时，包含等待首个 Token 的时间。',
      ttftShort:'首字等待中位数',ttft:'首字等待时间中位数',ttftBasis:'等待首个 Token 的时间中位数为 {p50}',
      quotaDisplayBoth:'同时显示',quotaDisplayWeekly:'仅周额度',quotaRingUnknown:'剩余额度未知',
      quickHeading:'快捷工具栏',quick_git:'代码',quick_usage:'用量',quick_update:'更新',quick_next:'下一步',quick_optimize:'优化提示词',quick_prompts:'指令',
      barColorQuota:'额度圆环与数字',barColorWeekly:'周额度',barColorCacheHit:'缓存命中率',
      barColorContext:'上下文',cacheChipMode:'用量与缓存',cacheChipModeBoth:'总量和命中率',
      barContextChipMode:'上下文标签',barVisualStyle:'按钮样式',barVisualStylePill:'圆角',barVisualStyleClassic:'平铺',
      barVisualStyleSaveFailed:'无法保存按钮样式，请重试。',panelThemeHost:'跟随应用',settingsMode:'外观',modeAuto:'跟随应用',
      pulseSettingsSubtitle:'配色、外观和显示内容',settingsSectionTheme:'配色与外观',settingsSectionBar:'状态栏内容与顺序',
      turnFooter:'在回复下方显示统计',turnFooterCache:'缓存命中率',
      contextCompactBtnTitle:'将 /compact 填入输入框，确认后再发送'
    });
    Object.assign(dictionary.en,{
      autoExpandBlocks:'Auto-expand work details',
      session:'Chat statistics',panelSessionToken:'Chat tokens',panelCache:'Chat tokens and cache',
      sessionAvg:'Chat average',latestSpeed:'Latest speed',peakBasis:'Highest recent estimated output rate, including tool waits.',
      peakSpeed:'Peak speed',e2eSpeed:'Including wait time',e2eShort:'Including wait',e2eBasis:'Output tokens divided by total time for completed turns, including the wait for the first token.',
      ttftShort:'First token (median)',ttft:'Median time to first token',ttftBasis:'Median time to first token {p50}',
      quotaDisplayBoth:'Both',quotaDisplayWeekly:'Weekly only',quotaRingUnknown:'Remaining quota unknown',
      quickHeading:'Quick tools',quick_git:'Code',quick_usage:'Usage',quick_update:'Update',quick_next:'Next',quick_optimize:'Optimize prompt',quick_prompts:'Prompts',
      barColorQuota:'Quota ring and values',barColorWeekly:'Weekly quota',barColorCacheHit:'Cache hit rate',
      barColorContext:'Context',cacheChipMode:'Tokens & cache',cacheChipModeBoth:'Both',modeAuto:'Match app',
      barContextChipMode:'Context label',barVisualStyle:'Button style',barVisualStyleClassic:'Flat',
      barVisualStylePill:'Rounded',panelThemeHost:'Match app',settingsSectionTheme:'Colors and appearance',
      settingsSectionBar:'Status bar layout',settingsSectionGeneral:'Display and language',pulseSettingsSubtitle:'Colors, appearance and visible items',
      turnFooter:'Show stats below replies',turnFooterCache:'Cache hit rate',basisShortAll:'Output including reasoning',
      contextCompactBtnTitle:'Insert /compact for review before sending'
    });
    const t=(key,args={})=>`);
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
    caption.textContent=(surface.followsHost()?(language.startsWith('zh')?'自动 · ':'Auto · '):'')+languages.find(item=>item.code===language).name;`);
  language = replace(language,/item\.dataset\.language===language/g,'item.dataset.language===selectedCode()');
  // This renderer has no provider quota pools. Keep the actual per-model table.
  let usage = replace(upstream('usage-ui').replace("hostLabel='Antigravity'", "hostLabel='Codex'"),
    /    const pools=\{gemini:[\s\S]*?(?=    const modelEntries=Object.entries\(rangeTotals.models\);)/, '');
  usage = replace(usage,"patchText(val.children[1],'Token');\n      const title=full(total)+' Token';",`
      const tokenUnit=language.language==='en'?(total===1?'token':'tokens'):'Token';
      patchText(val.children[1],tokenUnit);
      const title=full(total)+' '+tokenUnit;`);
  const factories = '{promptIssue:'+promptIssue+',promptEditor:'+promptEditor+',homeMenus:'+homeMenus+',pickerCss:'+JSON.stringify(pickerCss)+',quickIds:' + JSON.stringify(quickIds) + ',quickSettings:' + quickSettings + ',insightsPanel:' + insightsPanel + ',resolveLanguage:' + resolveLanguage + ',localizeMetrics:' + localizeMetrics + ',repoMenu:' + repoMenu + ',quickTools:' + quickTools + ',commands:' + commands + ',quickCss:' + JSON.stringify(quickCss) + ',i18n:' + language + ',theme:' + extendColors(upstream('theme')) + ',usage:' + usage + ',install:' + ui + '}';
  return '(' + installDesktop + ')(' + JSON.stringify(version) + ',' + factories + ',' + setMarkup + ',' + JSON.stringify(prefs).replaceAll('<','\\u003c') + ')';
}
