import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as local from '../src/local-tools.js';
import { repositoryLookup } from '../src/repository.js';

test('new chats resolve a registered project ID even when the folder and label differ', t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dashboard-project-'));
  t.after(() => fs.rmSync(tmp, { recursive:true, force:true }));
  const db = path.join(tmp, 'settings.sqlite');
  const folder = path.join(tmp, 'local checkout');
  fs.mkdirSync(folder);
  const git = (...args) => execFileSync('/usr/bin/git', args, { cwd:folder });
  git('init', '-q', '-b', 'main');
  git('remote', 'add', 'origin', 'git@github.com:example/dashboard.git');
  const id = randomUUID();
  const save = (roots, projectId=id) => {
    const json = JSON.stringify({[id]:{id:projectId, name:'alias', rootPaths:roots}}).replaceAll("'", "''");
    execFileSync('/usr/bin/sqlite3', ['-init','/dev/null',db], {input:
      "CREATE TABLE IF NOT EXISTS settings(scope,key,value); DELETE FROM settings;" +
      "INSERT INTO settings VALUES('global','local-projects','" + json + "');"});
  };
  save([folder]);
  const read = repositoryLookup();
  const cwd = local.projectDirectory(id, db);
  assert.equal(cwd, fs.realpathSync(folder));
  const {repository} = read(cwd);
  assert.equal(repository.branch, 'main');
  assert.equal(repository.github, 'example/dashboard');
  for (const invalid of [randomUUID(), 'alias', folder, null, undefined])
    assert.equal(local.projectDirectory(invalid, db), null);
  save([folder], randomUUID());
  assert.equal(local.projectDirectory(id, db), null);
  for (const roots of [[], [folder, tmp], ['/'], ['relative'], [db], [tmp + '/missing']]) {
    save(roots);
    assert.equal(local.projectDirectory(id, db), null);
  }
  const missing = db + '.missing';
  assert.equal(local.projectDirectory(id, missing), null);
  assert.equal(fs.existsSync(missing), false);
});

const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
test('composer stays aligned and draft repositories never cross project boundaries',
  {skip:!fs.existsSync(chrome) && 'Requires local Chrome for layout measurements'}, async t => {
    const {buildPulseBundle} = await import('../src/pulse-bundle.js');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dashboard-composer-'));
    t.after(() => fs.rmSync(tmp, { recursive:true, force:true, maxRetries:3 }));
    const html = path.join(tmp, 'composer.html');
    const bundle = buildPulseBundle('test',{language:'en',revision:1,languageGuideDismissed:true});
    fs.writeFileSync(html, `<!doctype html><style>
      #pane {width:1438px;--thread-content-max-width:48rem;--thread-content-x:-154px}
      .shiftWithTranscript-test {translate:var(--thread-content-x)}
      .column {width:736px;margin:auto}
    </style>
    <div id="pane" data-codex-composer-reference-drop-target>
      <div data-summary-panel-variant="summary"></div>
      <div class="thread-scroll-container">
        <div class="shiftWithTranscript-test"><div class="column" id="messages"></div></div>
        <div class="shiftWithTranscript-test"><div class="thread-composer-column column">
          <div class="ComposerLayoutRoot-test"><div class="ProseMirror" contenteditable="true">Draft</div>
            <div style="display:flex"><div data-composer-leading-controls></div><div data-composer-trailing-controls></div></div>
          </div>
        </div></div>
      </div>
    </div>
    <script>
      const box=document.querySelector('.ComposerLayoutRoot-test');
      const a=crypto.randomUUID(), b=crypto.randomUUID();
      const props={executionTargetHostId:'local',selectedProject:{type:'local',projectId:a}};
      box.__reactFiberTest={memoizedProps:{},return:{memoizedProps:props}};
      ${bundle};
      const api=window.__codexQuota, root=document.querySelector('[data-codex-quick]').shadowRoot;
      const check=ok=>{if(!ok)throw Error('Failed check')};
      const center=e=>e.getBoundingClientRect().x+e.getBoundingClientRect().width/2;
      const offsets=()=>[box,root.host,document.getElementById('messages')].map(e=>center(e)-center(pane));
      check(offsets().every(n=>n===0));
      pane.style.width='1050px';
      check(offsets().every(n=>n===-154));
      pane.style.width='1438px';
      document.querySelector('[data-summary-panel-variant]').remove();
      check(offsets().every(n=>n===-154));
      check(api.status().projectId===a);
      api.update({local:{thread:null,projectId:a,repository:{git:true,branch:'main',github:'org/repo',branches:[]}}});
      api.status();
      check(root.querySelectorAll('nav > *').length===6 && root.querySelector('#optimize + #undo-optimize') && !root.querySelector('#github'));
      check(root.querySelector('#git').title.includes('org/repo'));
      root.querySelector('#git').click();
      check(root.querySelector('#repository').textContent.includes('org/repo'));
      check(root.querySelector('#repository').textContent.includes('Open on GitHub'));
      check(!root.querySelector('#repository input'));
      props.selectedProject.projectId=b;
      check(api.status().projectId===b && !root.querySelector('#git').title.includes('org/repo'));
      check(!root.querySelector('#repository').textContent && !root.querySelector('#repository:popover-open'));
      check(root.querySelector('#git').disabled);
      props.executionTargetHostId='remote';
      check(!api.status().projectId);
      props.executionTargetHostId='local';
      props.threadId=b;
      check(!api.status().projectId && box.querySelector('.ProseMirror').textContent==='Draft');
      api.update({dashboardUpdate:{phase:'ready'},local:{thread:b,scope:a,nextTurn:crypto.randomUUID(),available:true,sideScope:a,
        repository:{git:true,branch:'feature/'+'x'.repeat(80),branches:[],github:'org/repo',dirty:1234}}});
      api.status();
      for (const width of [280,320,350,366,376,420,421,460,491,496,541,580,581,610,636,651,736]) {
        root.host.style.width=width+'px';
        check(root.querySelector('nav').scrollWidth<=width);
      }
      root.querySelector('#prompts').click();
      const pinned=[...root.querySelectorAll('#menu .item')];
      const labels=pinned.map(btn=>btn.querySelector('.label').textContent);
      check(labels.join('|')==='Continue in a new chat|Start fresh from the plan|Open a side chat');
      check(!/HANDOFF|CLEAN|BTW/.test(root.querySelector('#menu').textContent));
      const btw=pinned[2];
      btw.click();
      check(root.querySelector('#side:popover-open'));
      root.querySelector('#side header button').click();
      box.querySelector('.ProseMirror').textContent='';
      root.querySelector('#next').click();
      check(!api.status().next);
      api.dispose();
      document.body.replaceChildren('passed');
    </script>`);
    const dom = execFileSync(chrome, ['--headless','--disable-background-networking','--no-first-run',
      '--user-data-dir='+path.join(tmp,'profile'),'--dump-dom',html],
      {encoding:'utf8', timeout:15000, stdio:['ignore','pipe','ignore']});
    assert.ok(dom.includes('<body>passed'), 'Chrome did not complete the composer checks');
  });
