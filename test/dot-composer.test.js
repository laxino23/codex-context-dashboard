import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {buildPulseBundle} from '../src/pulse-bundle.js';
import {mapQuotaGroups} from '../src/agy-adapter.js';

const chrome='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
test('Dot keeps account tools above the native grid and isolates drafts and local thread metrics',
  {skip:!fs.existsSync(chrome) && 'Requires Chrome'}, t=>{
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dot-composer-'));
    t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:3}));
    const file=path.join(dir,'test.html');
    const groups=mapQuotaGroups({primary:{windowMinutes:300,remainingPercent:85},
      secondary:{windowMinutes:10080,remainingPercent:74}});
    fs.writeFileSync(file,`<!doctype html><style>
      main{width:511px;margin-top:300px}
      footer{display:flex;height:44px}
      [data-dot-composer] footer{display:grid;grid-template-columns:28px 1fr 66px}
      </style><body><main data-dot-composer="room-one">
      <div class="ComposerLayoutRoot-test"><footer><button data-composer-leading-controls>+</button>
      <div class="ProseMirror" contenteditable="true">Draft</div>
      <button data-composer-trailing-controls>Send</button></footer></div></main><script>
      const main=document.querySelector('main'),box=main.firstElementChild,footer=box.firstElementChild;
      const editor=footer.children[1],thread=crypto.randomUUID(),groups=${JSON.stringify(groups)};
      box.__reactFiberTest={memoizedProps:{conversationId:thread}};
      const check=(ok,msg)=>{if(!ok)throw Error(msg)};
      const wait=()=>new Promise(resolve=>setTimeout(resolve,1100));
      const rect=e=>e.getBoundingClientRect();
      async function exercise(){
        editor.focus();
        ${buildPulseBundle('test',{language:'zh-CN',quotaDisplay:'both',revision:1,languageGuideDismissed:true})};
        const api=window.__codexQuota;
        api.update({groups,local:{thread,available:true},speed:{conversationId:thread,tps:123}});
        window.__agPulseSurface.metricsReady();
        await wait();
        const s=api.status(),row=main.querySelector('[data-codex-dot-row]');
        check(s.mounted && row && !s.thread && !s.projectId,'Dot exposed a local thread or failed to mount');
        check(footer.children.length===3 && document.activeElement===editor && editor.innerText==='Draft','native editor');
        const tools=row.querySelector('[data-codex-quick]'),q=tools.shadowRoot;
        const bar=row.querySelector('[data-ag-pulse-bar]'),root=bar.shadowRoot;
        const visible=e=>e.getClientRects().length>0;
        const quota=root.querySelector('[data-card=quota]');
        check(visible(quota) && quota.title.includes('Codex') && quota.title.includes('85%') && quota.title.includes('74%'),'account limits');
        check([...root.querySelectorAll('.bar [data-card]')].filter(visible).length===1,'unverified metrics');
        check(!visible(q.getElementById('git')) && !visible(q.getElementById('next')),'local actions');
        for(const width of [511,320,280,511]){
          main.style.width=width+'px';
          api.status();await wait();
          check(!bar.inert && rect(bar).right<=rect(tools).left && rect(row).bottom<=rect(box).top,'toolbar overlap');
          for(const id of ['settings','usage','optimize','prompts']){
            const b=q.getElementById(id);
            check(visible(b) && rect(b).left>=rect(tools).left && rect(b).right<=rect(row).right,'clipped '+id);
          }
        }
        q.getElementById('settings').click();
        check(root.querySelector('#pulse-settings-dialog[data-open]'),'settings');
        root.getElementById('pulse-settings-close').click();
        q.getElementById('usage').click();
        check(q.querySelector('dialog[open] h2').textContent.includes('Codex'),'local usage label');
        q.querySelector('dialog .dismiss').click();
        q.getElementById('prompts').click();
        check(!q.querySelector('#menu .item') && q.querySelector('#menu .group'),'Codex handoffs in Dot');
        q.getElementById('prompts').click();
        const optimize=q.getElementById('optimize');
        optimize.onclick({isTrusted:true});
        q.querySelector('#rewrite footer button:last-child').onclick({isTrusted:true});
        const job=api.status().optimize;
        check(job?.id && job.source==='Draft','optimization request');
        main.dataset.dotComposer='room-two';
        api.update({groups,optimization:{id:job.id,draft:'Wrong room'}});
        check(!api.status().optimize && !q.querySelector('#rewrite:popover-open') && editor.innerText==='Draft','stale optimization');
        delete main.dataset.dotComposer;
        box.prepend(editor);
        api.status();await wait();
        check(api.status().thread===thread && !main.querySelector('[data-codex-dot-row]'),'Codex restoration');
        check(footer.querySelector('[data-ag-pulse-bar]') && !q.getElementById('settings') && visible(q.getElementById('next')),'Codex controls');
        main.dataset.dotComposer='room-three';
        footer.children[0].after(editor);
        api.status();await wait();
        check(api.status().mounted && !api.status().thread && main.querySelectorAll('[data-ag-pulse-bar]').length===1,'return to Dot');
        api.dispose();
        check(main.children.length===1 && !main.querySelector('[data-ag-pulse-bar],[data-codex-quick]'),'cleanup');
        document.body.replaceChildren('passed');
      }
      exercise().catch(error=>document.body.replaceChildren('failed '+error.message));
    </script>`);
    const dom=execFileSync(chrome,['--headless','--disable-background-networking','--no-first-run',
      '--user-data-dir='+path.join(dir,'profile'),'--virtual-time-budget=8500','--dump-dom',file],
      {encoding:'utf8',timeout:15000,stdio:['ignore','pipe','ignore']});
    assert.ok(dom.includes('<body>passed'),dom.match(/<body>failed [^<]+/)?.[0] || 'Renderer did not finish');
  });
