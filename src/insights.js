import { createHmac, randomBytes } from 'node:crypto';
import { displayModel } from './agy-adapter.js';

const secret = randomBytes(32);
const day = 86400000;
const dateKey = ms => new Date(ms + 8 * 3600000).toISOString().slice(0,10);
const count = value => Number.isSafeInteger(value) && value >= 0 ? value : 0;
const label = name => displayModel(String(name).slice(0,100));
const empty = () => ({total:0, input:0, cached:0, output:0, requests:0});
function add(target, source) {
  for (const key of ['total','input','cached','output','requests']) target[key] += count(source[key]);
}
function page(items, index) {
  const pages = Math.max(1,Math.ceil(items.length / 10));
  const current = Math.min(count(index),pages - 1);
  return {current,pages,count:items.length,rows:items.slice(current * 10,current * 10 + 10)};
}

// Session aliases last only for this service process. Never send thread IDs or paths.
function alias(session) {
  return createHmac('sha256',secret).update(session.filePath).digest('hex').slice(0,10);
}

export function checkHealth({cdp,quota,monitor,thread,matched}, now = Date.now()) {
  const age = time => time > 0 ? Math.floor((now - time) / 1000) : null;
  const syncAge = age(quota.updated);
  const indexAge = age(monitor.indexTime);
  const expired = quota.windows.some(w => w.reset > 0 && w.reset * 1000 <= now);
  return {
    service:true, connected:!!cdp?.connected, mounted:!!cdp?.mounted,
    syncAge,indexAge,
    quota:quota.failed ? 'failed' : !quota.windows.length ? (quota.pending ? 'pending' : 'missing') :
      syncAge == null || syncAge < 0 || syncAge > 125 || expired ? 'stale' : 'ok',
    logs:!monitor.readable ? 'missing' : monitor.skippedFiles ? 'partial' :
      indexAge == null || indexAge < 0 || indexAge > 45 ? 'stale' : 'ok',
    match:thread ? (matched ? 'ok' : 'missing') : 'idle',
  };
}

// Only compute details for visible sections. Totals are independent of pagination.
export function buildInsights(sessions, query, state, now = Date.now()) {
  const sections = new Set(Array.isArray(query.sections) ? query.sections.slice(0,5) : []);
  const today = dateKey(now);
  const since = query.range === 'today' ? today : query.range === 'week' ? dateKey(now-6*day) :
    query.range === 'month' ? today.slice(0,7)+'-01' : '';
  const within = key => key >= since && key <= today;
  const start = since ? Date.parse(since+'T00:00:00+08:00') : 0;
  const end = Date.parse(today+'T00:00:00+08:00')+day;
  const result = {seq:count(query.seq), health:checkHealth({...state,
    matched:sessions.some(s => s.threadId === state.thread)},now)};
  if (!['overview','sessions','requests','models'].some(key => sections.has(key))) return result;
  const totals = empty(), models = new Map(), trend = new Map(), chats = [], requests = [];
  let fallback = 0;
  const selected = query.session == null ? null : String(query.session);
  for (const s of sessions) {
    const summary = empty();
    let latest = 0;
    const hasRows = !!s.requestRows?.length;
    const rollup = s.context?.totalUsage;
    function include(date, name, data) {
      add(summary,data);
      if (sections.has('models')) {
        if (!models.has(name)) models.set(name,empty());
        add(models.get(name),data);
      }
      if (sections.has('overview')) trend.set(date,(trend.get(date) || 0) + count(data.total));
    }
    for (const [date,group] of Object.entries(s.modelDays || {})) {
      if (!within(date)) continue;
      for (const [name,m] of Object.entries(group)) {
        include(date,name,{total:m.totalTokens,input:m.inputTokens,cached:m.cachedTokens,
          output:m.outputTokens,requests:m.requests});
      }
    }
    if (!hasRows && s.model && rollup?.totalTokens > 0 && within(s.dateKey)) {
      const name = s.effort ? s.model+' ('+s.effort+')' : s.model;
      include(s.dateKey,name,{total:rollup.totalTokens,input:rollup.inputTokens,
        cached:rollup.cachedInputTokens,output:rollup.outputTokens});
      fallback++;
    }
    if (!summary.total && !summary.requests) continue;
    add(totals,summary);
    const id = alias(s);
    const current = !!state.thread && s.threadId === state.thread;
    const details = sections.has('requests') && (selected === null || id === selected);
    if (hasRows && (details || sections.has('sessions'))) {
      for (let i = s.requestRows.length - 1; i >= 0; i--) {
        const row = s.requestRows[i];
        if (row.at < start || row.at >= end) continue;
        latest = Math.max(latest,row.at);
        if (!details) break;
        requests.push({id,current,row});
      }
    }
    chats.push({id,current,at:latest || s.lastEventTs,rollup:!hasRows,...summary});
  }
  result.summary = {...totals,chats:chats.length,fallback};
  if (sections.has('overview')) {
    result.trend = Array.from({length:7},(_,i) => {
      const date = dateKey(now-(6-i)*day);
      return {date,total:trend.get(date) || 0};
    }).filter(row => within(row.date));
    result.windows = state.quota.windows.map(({minutes,remaining,reset}) => ({minutes,remaining,reset}));
  }
  if (sections.has('sessions')) {
    chats.sort((a,b) => Number(b.current)-Number(a.current) || b.at-a.at);
    result.sessions = page(chats,query.sessionsPage);
  }
  if (sections.has('requests')) {
    requests.sort((a,b)=>b.row.at-a.row.at);
    result.requests = page(requests,query.requestsPage);
    result.requests.rows = result.requests.rows.map(({id,current,row}) => ({
      id,current,at:row.at,model:label(row.model),input:row.input,cached:row.cached,output:row.output,total:row.total,
    }));
  }
  if (sections.has('models')) {
    const list = [...models].map(([name,stats]) => ({model:label(name),...stats})).sort((a,b)=>b.total-a.total);
    result.models = page(list,query.modelsPage);
  }
  return result;
}
