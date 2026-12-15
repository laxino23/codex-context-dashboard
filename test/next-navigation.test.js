import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {buildPulseBundle} from '../src/pulse-bundle.js';

const chrome='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
for (const scenario of ['navigate','hidden']) {
  test('Next preserves the original draft across '+(scenario==='navigate'?'chat switches':'window hiding'),{skip:!fs.existsSync(chrome)},t=>{
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'next-navigation-'));
    t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:3}));
    const file=path.join(dir,'test.html');
    fs.writeFileSync(file,`<!doctype html><input id="other"><main>
      <div class="ComposerLayoutRoot-test"><div class="ProseMirror" contenteditable="true"><p><br></p></div>
      <div style="display:flex"><div data-composer-leading-controls></div><div data-composer-trailing-controls></div></div>
      </div></main><script>
      const check=(ok,what)=>{if(!ok) throw Error(what)};
      const chat=()=>({thread:crypto.randomUUID(),scope:crypto.randomUUID(),nextScope:crypto.randomUUID(),nextTurn:crypto.randomUUID()});
      const a=chat(), b=chat(), props={threadId:a.thread};
      const box=document.querySelector('.ComposerLayoutRoot-test');
      let editor=box.firstElementChild;
      box.__reactFiberTest={memoizedProps:props};
      function exercise(){
        let hidden=false,focused=true;
        Object.defineProperty(document,'hidden',{get:()=>hidden});
        document.hasFocus=()=>focused;
        ${buildPulseBundle('test',{language:'en',revision:1,languageGuideDismissed:true})};
        const api=window.__codexQuota;
        const next=document.querySelector('[data-codex-quick]').shadowRoot.querySelector('#next');
        const click=()=>next.onclick({isTrusted:true});
        const show=local=>{props.threadId=local.thread;api.update({local});return api.status()};
        const reply=(local,req,draft)=>api.update({local:{...local,suggestion:{id:req.id,draft}}});
        show(a); click();
        if ('${scenario}'==='navigate') {
          box.hidden=true;
          check(!api.status().mounted,'missing composer');
          box.hidden=false;
          let away=show(b);
          for(let i=0;i<5 && !away.mounted;i++) away=api.status();
          check(!away.next && !away.canReload && away.parkedNext?.[0]?.start,'keep click across navigation gap');
          const req=away.parkedNext[0];
          check(!api.status().parkedNext[0].start,'dispatch once');
          reply(a,req,'Wrong');
          check(!editor.textContent,'no write in B');
          click();
          const reqB=api.status().next;
          check(reqB.start,'independent B');
          editor.dispatchEvent(new Event('beforeinput',{bubbles:true}));
          check(!api.status().next && api.status().parkedNext.length===1,'typing in B cancels only B');
          editor.replaceWith(editor=editor.cloneNode(true));
          a.scope=crypto.randomUUID();
          check(show(a).next.id===req.id,'restore with fresh Git scope');
          reply(a,req,'Only A');
          check(editor.textContent==='Only A' && api.status().canReload,'fill remounted A');
          reply(a,req,'Duplicate');
          check(editor.textContent==='Only A','stage only once');
          editor.textContent='';click();
          const old=api.status().next;
          show(b);editor.textContent='My draft';show(a);reply(a,old,'Wrong');
          check(editor.textContent==='My draft' && !api.status().next,'preserve existing draft');
          editor.textContent='';click();
          const stale=api.status().next;
          show(b);a.nextTurn=crypto.randomUUID();show(a);reply(a,stale,'Wrong');
          check(!editor.textContent && !api.status().next,'discard stale turn');
        } else {
          const req=api.status().next;
          other.focus();
          hidden=true;focused=false;
          api.status();
          const view={dom:editor,editable:true,state:{doc:{childCount:1,firstChild:{content:{size:0}}},
            tr:{insertText:text=>({text})}},dispatch:tr=>{editor.textContent=tr.text}};
          editor.__reactFiberTest={memoizedProps:{composerController:{view}}};
          reply(a,req,'Hidden draft');
          check(editor.textContent==='Hidden draft' && document.activeElement===other,'background write without focus');
          delete editor.__reactFiberTest;
          editor.textContent='';click();
          const fallback=api.status().next;
          reply(a,fallback,'Fallback');
          check(!editor.textContent && api.status().next && document.activeElement===other,'defer without editor API');
          hidden=false;
          reply(a,fallback,'Fallback');
          check(!editor.textContent && api.status().next,'wait for window focus');
          focused=true;
          reply(a,fallback,'Fallback');
          check(editor.textContent==='Fallback','restore when visible');
        }
        api.dispose();
        document.body.replaceChildren('passed');
      }
      try{exercise()}catch(error){document.body.replaceChildren('failed '+error.message)}
    </script>`);
    const dom=execFileSync(chrome,['--headless','--disable-background-networking','--no-first-run',
      '--user-data-dir='+path.join(dir,'profile'),'--virtual-time-budget=1200','--dump-dom',file],
      {encoding:'utf8',timeout:15000,stdio:['ignore','pipe','ignore']});
    assert.ok(dom.includes('<body>passed'),dom.match(/<body>failed [^<]+/)?.[0] || 'Renderer did not finish');
  });
}
