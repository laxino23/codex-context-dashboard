import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {buildPulseBundle} from '../src/pulse-bundle.js';

const chrome='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
test('question cards keep both dashboard bars between the answers and the native editor',
  {skip:!fs.existsSync(chrome) && 'Requires Chrome'}, t=>{
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'question-composer-'));
    t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:3}));
    const file=path.join(dir,'test.html');
    fs.writeFileSync(file,`<!doctype html><style>
      main{display:flex;flex-direction:column;width:736px}
      footer{display:flex;height:44px}
      [data-question-open] footer{display:grid;grid-template-columns:28px 1fr 90px}
    </style><body><main>
      <div class="ComposerLayoutRoot-test"><div contenteditable="true" class="ProseMirror">Draft</div>
        <footer><button data-composer-leading-controls>+</button><button data-composer-trailing-controls>Stop</button></footer>
      </div></main><script>
      const main=document.querySelector('main'), box=main.firstElementChild, editor=box.firstElementChild;
      const footer=box.lastElementChild, card=document.createElement('section');
      card.innerHTML='<button>Option</button><textarea>Answer</textarea>';
      box.__reactFiberTest={memoizedProps:{threadId:crypto.randomUUID()}};
      const check=(ok,msg)=>{if(!ok)throw Error(msg)};
      const rect=e=>e.getBoundingClientRect();
      async function exercise(){
        ${buildPulseBundle('test',{language:'en',revision:1,languageGuideDismissed:true})};
        const api=window.__codexQuota, tools=main.querySelector('[data-codex-quick]');
        await new Promise(resolve=>setTimeout(resolve,40));
        const strip=main.querySelector('[data-ag-pulse-bar]');
        const settle=async()=>{
          // The host can change layouts between the service's one-second polls.
          await new Promise(resolve=>setTimeout(resolve,1100));
          check(tools.isConnected && rect(tools).top>=rect(card).bottom,'tools lost between polls');
          return api.status();
        };
        check(api.status().mounted && footer.contains(strip),'initial toolbar');
        for(const width of [736,320]){
          main.style.width=width+'px';
          box.before(card);
          main.dataset.questionOpen='';
          footer.firstElementChild.after(editor);
          card.lastElementChild.focus();
          check((await settle()).mounted,'lost dashboard in grid layout');
          for(const bar of [tools,strip]){
            check(bar.isConnected && rect(bar).height && rect(bar).width,'missing bar');
            check(rect(bar).top>=rect(card).bottom && rect(bar).bottom<=rect(box).top,'overlap with native controls');
          }
          check(rect(tools).right<=rect(strip).left || rect(tools).bottom<=rect(strip).top,'bars overlap');
          check(!strip.inert && main.scrollWidth<=width,'dashboard overflow');
          check(footer.children.length===3 && document.activeElement===card.lastElementChild,'native controls and focus');
          check(card.lastElementChild.value==='Answer' && editor.textContent==='Draft','draft preserved');
          card.remove();
          delete main.dataset.questionOpen;
          box.prepend(editor);
          check((await settle()).mounted && footer.contains(strip) && tools.nextElementSibling===box,'restore toolbar');
          check(main.children.length===2 && main.querySelectorAll('[data-ag-pulse-bar]').length===1,'stale toolbar');
        }
        box.before(card);
        main.dataset.questionOpen='';
        footer.firstElementChild.after(editor);
        await settle();
        api.dispose();
        check(main.children.length===2 && !tools.isConnected && !strip.isConnected,'dispose while open');
        document.body.replaceChildren('passed');
      }
      exercise().catch(error=>document.body.replaceChildren('failed '+error.message));
    </script>`);
    const dom=execFileSync(chrome,['--headless','--disable-background-networking','--no-first-run',
      '--user-data-dir='+path.join(dir,'profile'),'--virtual-time-budget=6500','--dump-dom',file],
      {encoding:'utf8',timeout:15000,stdio:['ignore','pipe','ignore']});
    assert.ok(dom.includes('<body>passed'),dom.match(/<body>failed [^<]+/)?.[0] || 'Renderer did not finish');
  });
