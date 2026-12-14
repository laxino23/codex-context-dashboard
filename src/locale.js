// Keep the stored preference distinct from the language rendered by the widget.
export function resolveLanguage(choice, host, fallback) {
  if (choice && choice !== 'auto') return choice;
  const locale = (host || fallback || 'en').trim();
  return /^zh(?:[-_]|$)/i.test(locale) ? 'zh-CN' : 'en';
}

// Localize the renderer copy only. A preview and a chat may use different languages.
export function localizeMetrics(metrics, language) {
  if (language.startsWith('zh')) return metrics;
  const result = {...metrics};
  const composition = metrics.speed?.contextComposition;
  if (composition?.source === 'codex') {
    const names = {cached:'Cached', fresh:'New input', generated:'Output', remaining:'Remaining'};
    result.speed = {...metrics.speed, contextComposition:{
      ...composition, caption:'Latest request · By token type',
      segments:composition.segments.map(s => ({...s, label:names[s.id] || s.label})),
    }};
  }
  if (metrics.quotaError) result.quotaError = 'Quota data is out of date. Refresh to try again.';
  if (metrics.groups) result.groups = metrics.groups.map(group => {
    const windows = {...group.windows};
    for (const [key, name] of [['5h','5-hour'], ['weekly','weekly']]) {
      if (windows[key]?.available === false) {
        windows[key] = {...windows[key], reason:'No ' + name + ' quota returned for this account.'};
      }
    }
    return {...group, windows};
  });
  return result;
}
