import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveLanguage, localizeMetrics } from '../src/locale.js';
import { commands } from '../src/commands.js';
import { PrefsStore } from '../src/prefs-store.js';
import { PassThrough } from 'node:stream';
import { EventEmitter } from 'node:events';
import { askSide, SideSession } from '../src/local-tools.js';
import { repositoryLookup, switchBranch } from '../src/repository.js';

test('follow mode uses the host, then browser, and does not overwrite a manual choice', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'dashboard-language-'));
  t.after(() => fs.rmSync(dir,{recursive:true,force:true}));
  const file = path.join(dir,'prefs.json');
  const prefs = new PrefsStore(file);
  assert.equal(prefs.get().language,'auto');
  assert.equal(resolveLanguage('auto','en-US','zh-CN'),'en');
  assert.equal(resolveLanguage('auto','zh-Hans','en-US'),'zh-CN');
  assert.equal(resolveLanguage('auto','','zh_TW'),'zh-CN');
  assert.equal(resolveLanguage('auto',null,'ja'),'en');
  prefs.set({language:'zh-CN'});
  const manual = new PrefsStore(file).get().language;
  assert.equal(resolveLanguage(manual,'en','en'),'zh-CN');
  prefs.set({language:'auto'});
  assert.equal(new PrefsStore(file).get().language,'auto');
});

test('English prompts preserve the command set, staging modes and handoff safeguards', () => {
  const thread = randomUUID();
  const items = menu => [...menu.pinned,...menu.groups.flatMap(group => group[2])];
  const shape = menu => items(menu).map(([tag,,,body,mode])=>[tag,!!body,mode]);
  for (const repo of [undefined,{git:false},{git:true,github:'test/example'}]) {
    const en = commands(thread,repo,'en');
    assert.deepEqual(shape(en),shape(commands(thread,repo,'zh-CN')));
    assert.equal(items(en).length,14);
    assert.doesNotMatch(JSON.stringify(en),/\p{Script=Han}/u);
    assert.match(en.git,/Do not push/);
    assert.match(en.github,/Never overwrite an existing remote or force-push/);
    if (!repo?.github) assert.match(en.github,/visibility/);
    const [handoff, clean] = en.pinned;
    assert.ok(handoff[3].includes(thread));
    assert.match(handoff[3],/wait_threads.*acknowledged.*started work.*Only after all checks pass.*set_thread_archived/s);
    assert.doesNotMatch(clean[3],/set_thread_archived/);
    assert.match(clean[3],/Keep the original/);
  }
});

test('English context, quota and refresh text leave the shared metrics intact', () => {
  const metrics = {speed:{contextComposition:{source:'codex',caption:'最近一次请求',
    segments:[{id:'cached',label:'缓存输入',tokens:1}]}},
    groups:[{windows:{weekly:{available:false,reason:'未返回'}}}],quotaError:'过期'};
  const english = localizeMetrics(metrics,'en');
  assert.doesNotMatch(JSON.stringify(english),/\p{Script=Han}/u);
  assert.equal(english.speed.contextComposition.segments[0].tokens,1);
  assert.equal(localizeMetrics(metrics,'zh-CN').speed.contextComposition.caption,'最近一次请求');
  assert.equal(metrics.groups[0].windows.weekly.reason,'未返回');
  assert.match(repositoryLookup()(os.tmpdir(),{kind:'refresh'},'en').notice,/refreshed/);
  assert.match(switchBranch(null,{},'en'),/Refresh/);
});

test('BTW captures the language per question without replacing side chat history', async () => {
  const seen = [];
  const session = new SideSession(async (cwd,history,question,signal,launch,language) => {
    seen.push([history.length,language]);
    return 'reply';
  });
  const id = randomUUID(), thread = randomUUID();
  for (const [i,language] of ['en','zh-CN','unsupported'].entries()) {
    session.poll(thread,'/tmp',{id,seq:i+1,question:'Test',language});
    await new Promise(resolve=>setImmediate(resolve));
  }
  assert.deepEqual(seen,[[0,'en'],[1,'zh-CN'],[2,'zh-CN']]);
  session.close();
});

test('BTW sends the selected language and guardrails to the CLI over stdin', async () => {
  const run = async language => {
    let prompt = '';
    const launch = (executable,args) => {
      assert.ok(args.includes('--ephemeral'));
      assert.ok(args.includes('read-only'));
      assert.ok(!args.includes('test-question'));
      const child = new EventEmitter();
      child.stdout = new PassThrough();
      child.stdin = new PassThrough();
      child.stdin.on('data', chunk => { prompt += chunk; });
      child.stdin.on('end', () => {
        child.stdout.end('{"type":"item.completed","item":{"type":"agent_message","text":"ok"}}\n{"type":"turn.completed"}\n');
        setImmediate(() => child.emit('close',0));
      });
      return child;
    };
    assert.equal(await askSide(os.tmpdir(),[],'test-question',new AbortController().signal,launch,language),'ok');
    return prompt;
  };
  const english = await run('en');
  assert.match(english,/read-only.*in English/);
  assert.doesNotMatch(english,/\p{Script=Han}/u);
  assert.match(await run('zh-CN'),/只读/);
});

test('command names are localized and distinguish archiving from keeping the original chat',()=>{
  const thread=randomUUID();
  const zh=commands(thread,{},'zh-CN'), en=commands(thread,{},'en');
  assert.equal(zh.pinned[0][1],'新对话交接');
  assert.match(zh.pinned[0][2],/归档原对话/);
  assert.match(zh.pinned[1][2],/保留原对话/);
  assert.match(en.pinned[0][2],/Archive this chat/);
  assert.match(en.pinned[1][2],/Keep this chat/);
  for (const [tag,label,hint,body] of [...zh.pinned,...zh.groups.flatMap(group=>group[2])]) {
    assert.doesNotMatch(label+hint,/[a-z]/i,tag);
    assert.doesNotMatch(body||'',/Handoff|去噪开新执行|死磕|反向追问/i);
  }
});
