import { randomUUID } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';

const cli = '/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex';
const env = { HOME:process.env.HOME, PATH:'/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin', LANG:'en_US.UTF-8' };

function directory(cwd) {
  if (typeof cwd !== 'string' || !path.isAbsolute(cwd) || cwd === '/') return null;
  try {
    const canonical = fs.realpathSync(cwd);
    return canonical !== '/' && fs.statSync(canonical).isDirectory() ? canonical : null;
  } catch { return null; }
}

// Before the first send there is no rollout. Resolve only the ID, never a
// renderer-supplied path, sidebar label or previously visited checkout.
export function projectDirectory(id, db=path.join(env.HOME,'.codex','.codex-global-state.sqlite')) {
  if (typeof id !== 'string' || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) return null;
  try {
    const raw = execFileSync('/usr/bin/sqlite3', ['-init','/dev/null','-readonly',db,
      "SELECT value FROM settings WHERE scope='global' AND key='local-projects'"], {
      encoding:'utf8', timeout:750, stdio:['ignore','pipe','ignore'], env,
    });
    const project = JSON.parse(raw)[id];
    const roots = project?.rootPaths;
    return project?.id === id && Array.isArray(roots) && roots.length === 1 ? directory(roots[0]) : null;
  } catch { return null; }
}

export function activeSession(monitor,thread) {
  if (!thread) return null;
  for (const [file,entry] of monitor.cache) {
    const {parsed}=entry;
    if (parsed.threadId !== thread || !file.endsWith('-'+thread+'.jsonl')) continue;
    return entry;
  }
  return null;
}

export function activeDirectory(monitor,thread) {
  return directory(activeSession(monitor,thread)?.parsed.cwd);
}

// Keep prompts out of process arguments and session logs.
export function runReadOnly(prompt,{cwd,signal,launch=spawn,extra=[],timeout=180000}) {
  return new Promise((resolve,reject)=>{
    const args=['exec','--ephemeral','--skip-git-repo-check','--sandbox','read-only',
      '--ignore-user-config','--disable','apps','--disable','plugins','--disable','hooks',
      '-c','approval_policy="never"','-c','web_search="disabled"',...extra,'--json','-'];
    const child=launch(cli,args,{cwd,env,signal,timeout,stdio:['pipe','pipe','ignore']});
    let answer='',bytes=0,done=false;
    const lines=createInterface({input:child.stdout});
    child.stdout.on('data',chunk=>{ if ((bytes+=chunk.length)>4_000_000) child.kill(); });
    lines.on('line',line=>{
      try {
        const event=JSON.parse(line);
        if (event.type==='item.completed' && event.item?.type==='agent_message' && typeof event.item.text==='string')
          answer=event.item.text.slice(0,24000);
        if (event.type==='turn.completed') done=true;
      } catch { /* Non-JSON diagnostics never reach the panel. */ }
    });
    child.on('error',reject);
    child.on('close',code=>code===0 && done && answer ? resolve(answer) : reject(Error('Codex unavailable')));
    child.stdin.on('error',()=>{});
    child.stdin.end(prompt);
  });
}

export async function runDraft(prompt,signal,launch,model) {
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'dashboard-draft-'));
  try {
    return (await runReadOnly(prompt,{cwd,signal,launch,timeout:60000,extra:[
      ...(model ? ['--model',model] : []),
      '--disable','shell_tool','--disable','unified_exec','--disable','memories','--disable','multi_agent',
      '--disable','multi_agent_v2','--disable','computer_use',
      '-c','project_doc_max_bytes=0','-c','model_reasoning_effort="low"',
    ]})).trim();
  } finally {
    try { fs.rmdirSync(cwd); } catch { /* Only remove an empty directory. */ }
  }
}

export function askSide(cwd,history,question,signal,launch=spawn,language='zh-CN') {
  const english=language==='en';
  return runReadOnly([english ?
    'This is a temporary, read-only project chat. Do not change files, access external services or create tasks. Answer the latest question concisely in English.' :
    '这是独立的临时项目问答。只读，禁止修改文件、访问外部服务或创建任务。请简洁回答最新问题。',
    english ? 'Earlier questions and answers in this temporary panel (JSON):' : '本次临时侧聊的问答记录 (JSON)：',
    JSON.stringify(history),english ? 'Latest question:' : '最新问题：',question].join('\n'),{cwd,signal,launch});
}

export class SideSession {
  constructor(ask=askSide) { this.ask=ask; this.retired=new Set(); }
  close() {
    if (this.active) {
      this.retired.add(this.active.id);
      if (this.retired.size>128) this.retired.delete(this.retired.values().next().value);
    }
    this.active?.controller?.abort();
    this.active=null;
  }
  poll(thread,cwd,request) {
    if (!cwd || !thread || !/^[0-9a-f-]{36}$/i.test(request?.id || '')) { this.close(); return null; }
    const {id,seq,question}=request;
    if (this.retired.has(id)) return null;
    if (this.active?.id===id && (this.active.thread!==thread || this.active.cwd!==cwd)) {
      this.close();
      return null;
    }
    if (this.active?.id!==id) {
      this.close();
      this.active={thread,cwd,id,seq:0,history:[]};
    }
    const state=this.active;
    if (!state.controller && Number.isSafeInteger(seq) && seq>state.seq &&
        typeof question==='string' && question.trim() && question.length<=4000) {
      state.seq=seq;
      const controller=state.controller=new AbortController();
      state.reply={id,seq,pending:true};
      this.ask(cwd,state.history,question,controller.signal,undefined,request.language==='en'?'en':'zh-CN').then(answer=>{
        if (this.active!==state) return;
        state.history.push({question,answer});
        while (state.history.length>6 || (state.history.length>1 && JSON.stringify(state.history).length>32000)) state.history.shift();
        state.reply={id,seq,answer};
      }).catch(()=>{state.reply={id,seq,error:true};}).finally(()=>{state.controller=null;});
    }
    return state.reply || null;
  }
}

// One independent, in-memory CLI session per open BTW panel. Navigation does
// not retire it. A scope binds the renderer to the original thread and cwd.
export class SideChats {
  constructor(directoryFor, ask=askSide) {
    this.directoryFor=directoryFor;
    this.ask=ask;
    this.slots=new Map();
  }
  close() {
    for (const slot of this.slots.values()) slot.session.close();
    this.slots.clear();
  }
  poll(thread,cwd,request,parked=[]) {
    const hidden=new Map();
    if (Array.isArray(parked)) {
      for (const item of parked) if (item?.scope) hidden.set(item.scope,item);
    }
    for (const [owner,slot] of this.slots) {
      const saved=hidden.get(slot.scope);
      if (owner===thread && cwd===slot.cwd) continue;
      if (saved && !(owner===thread && cwd)) {
        // A trusted send may have happened just before the next UI poll.
        // Check its original directory again before starting a background job.
        if (!saved.question) continue;
        if (this.directoryFor(owner)===slot.cwd) {
          slot.session.poll(owner,slot.cwd,saved);
          continue;
        }
      }
      slot.session.close();
      this.slots.delete(owner);
    }
    if (!thread || !cwd) return {sideScope:null,reply:null};
    if (!this.slots.has(thread)) {
      this.slots.set(thread,{cwd,scope:randomUUID(),session:new SideSession(this.ask)});
    }
    const slot=this.slots.get(thread);
    const packet=request?.scope===slot.scope ? request : hidden.get(slot.scope);
    return {sideScope:slot.scope,reply:slot.session.poll(thread,cwd,packet)};
  }
}
