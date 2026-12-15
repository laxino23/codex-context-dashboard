import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {PrefsStore} from '../src/prefs-store.js';
import {buildPulseBundle} from '../src/pulse-bundle.js';
import {mapQuotaGroups} from '../src/agy-adapter.js';

function temporary(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'composer-settings-'));
  t.after(() => fs.rmSync(dir,{recursive:true,force:true,maxRetries:3}));
  return dir;
}

test('quick tools and weekly colors survive restart independently of the four status chips', t => {
  const file = path.join(temporary(t),'prefs.json');
  const store = new PrefsStore(file);
  const prefs = store.set({
    quickOrder:['prompts','git','next','usage'],quickHidden:['git','usage'],
    barHidden:['speed'],barColors:{git:'#abc',usage:'#123456',next:'#080',prompts:'#f40',
      quota:'#abc',weekly:'#9F2',token:'#085',cacheHitHigh:'#ace',unknown:'#111',speed:'url(foo)'}
  });
  assert.deepEqual(prefs.barColors,{git:'#aabbcc',usage:'#123456',next:'#008800',prompts:'#ff4400',
    quota:'#aabbcc',weekly:'#99ff22',token:'#008855',cacheHitHigh:'#aaccee'});
  assert.deepEqual(new PrefsStore(file).get(),prefs);
  assert.deepEqual(store.set({quickOrder:['git','git','usage','next'],quickHidden:['test']}),prefs);
  assert.deepEqual(store.set({quickOrder:['git'],quickHidden:['git','git']}),prefs);
  assert.deepEqual(store.set({quickHidden:prefs.quickOrder}).barHidden,['speed']);
});

const chrome='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
for (const language of ['zh-CN','en']) {
  test('home toolbar, live appearance, status settings and reset in '+language,
    {skip:!fs.existsSync(chrome) && 'Requires Chrome'}, t => {
      const dir=temporary(t), file=path.join(dir,'test.html');
      const bundle=buildPulseBundle('test',{language,revision:1,languageGuideDismissed:true,quotaDisplay:'both'});
      const groups=mapQuotaGroups({limitId:'codex',primary:{windowMinutes:300,remainingPercent:85},
        secondary:{windowMinutes:10080,remainingPercent:74}});
      fs.writeFileSync(file,`<!doctype html><html data-theme="light"><style>
        *{box-sizing:border-box} [data-composer-footer-responsive],.row{display:flex;min-height:32px}
        [data-composer-utility-bar-scroll-area]{overflow:auto}
        main{width:736px;margin-top:350px} .ProseMirror{min-height:42px}
        [data-composer-rail]{margin-bottom:-20px;padding-bottom:16px}
      </style><body><main data-codex-composer-root data-composer-placement="home">
      <div data-composer-rail data-composer-rail-placement="above">
        <div data-composer-utility-rail data-composer-rail-placement="above">
          <div data-composer-footer-responsive><div data-composer-utility-bar-scroll-area><div>
            <button aria-label="位置"><span data-tooltip-overflow-target>此计算机</span></button>
            <button data-composer-navigation-target="workspace-project">Project</button>
          </div></div></div>
        </div>
      </div>
      <div class="ComposerLayoutRoot-test"><div class="ProseMirror" contenteditable="true">Draft</div>
        <div class="row"><div data-composer-leading-controls></div><div data-composer-trailing-controls></div></div>
      </div></main><script>
      const main=document.querySelector('main'), box=main.lastElementChild, props={};
      const native=main.querySelector('[data-composer-utility-bar-scroll-area]'), project=native.querySelector('[data-composer-navigation-target]');
      const caption=native.querySelector('span');
      box.__reactFiberTest={memoizedProps:props};
      const check=(ok,what)=>{if(!ok)throw Error(what)};
      const wait=()=>new Promise(r=>setTimeout(r,40));
      const zh=${language==='zh-CN'};
      async function exercise() {
        ${bundle};
        const api=window.__codexQuota, tools=document.querySelector('[data-codex-quick]');
        await wait(); const q=tools.shadowRoot, strip=document.querySelector('[data-ag-pulse-bar]'), s=strip.shadowRoot;
        const click=selector=>s.querySelector(selector).click();
        const color=(root,sel)=>getComputedStyle(root.querySelector(sel)).color;
        const rect=e=>e.getBoundingClientRect();
        const order=()=>[...q.querySelectorAll('nav button')].map(e=>e.id).join();
        await wait();
        check(tools.parentNode===native.parentNode && rect(tools).x>=rect(native).right,'home row');
        check(caption.dataset.codexCaption===(zh?undefined:'This computer'),'device translation');
        check(project.textContent==='Project','project name');
        for (const width of [280,350,460,640,736]) {
          main.style.width=width+'px';
          check(q.querySelector('nav').scrollWidth<=tools.clientWidth,'tools overflow '+width);
          check(rect(tools).bottom<=rect(box).top,'editor overlap');
          if (width<=640) check(rect(tools).top>=rect(native).bottom,'stacked row');
        }
        props.threadId=crypto.randomUUID();
        api.status();
        check(tools.nextElementSibling===box && !caption.hasAttribute('data-codex-caption'),'existing chat');
        check(getComputedStyle(main.firstElementChild).marginBottom==='-20px','native style restored');
        api.update({groups:${JSON.stringify(groups)},speed:{conversationId:props.threadId,
          tokens:{measuredRequests:1,totalTokens:527980},cache:{hitRate:.94},turns:[]}});
        window.__agPulseSurface.metricsReady();
        await wait();
        click('#pulse-settings-toggle');
        const names=[...s.querySelectorAll('.quick-settings .bar-color-label')].map(e=>e.textContent).join();
        check(names===(zh?'代码,用量,下一步,指令':'Code,Usage,Next,Prompts'),'localized settings');
        check(s.querySelector('#pulse-settings-body').scrollWidth<=s.querySelector('#pulse-settings-body').clientWidth,'settings width');
        click('[data-bar-color-row=usage] .bar-switch');
        click('[data-bar-color-row=next] .bar-move-btn');
        check(q.querySelector('#usage').hidden && order()==='git,next,usage,prompts','order and visibility');
        for (const [id,hex] of Object.entries({git:'#315fc4',weekly:'#7c3aed',token:'#315fc4',cacheHit:'#16a34a'}))
          click('[data-bar-color-slot='+id+'][data-bar-color-preset="'+hex+'"]');
        click('[data-theme-mode-choice=dark]');
        click('[data-bar-visual-style-choice=classic]');
        await wait();
        check(tools.dataset.theme==='dark' && tools.dataset.style==='classic','manual appearance');
        check(color(q,'#git')===color(s,'#cache-total-num'),'shared palette');
        check(color(s,'#cache-hit')!==color(s,'#cache-total-num'),'independent hit rate');
        const weekly=color(s,'#quota-text [data-window=weekly]');
        check(weekly!==color(s,'#quota-text'),'independent weekly quota');
        click('[data-quota-display-choice=weekly]');
        click('[data-cache-hit-tiers-choice=true]');
        click('[data-bar-color-slot=cacheHitHigh][data-bar-color-preset="#315fc4"]');
        await wait();
        check(color(s,'#quota-text')===weekly && !s.querySelector('#quota-text').textContent.includes('5h'),'weekly mode');
        check(color(s,'#cache-hit')===color(q,'#git'),'automatic hit tiers');
        click('[data-cache-chip-mode=hit]');
        await wait();
        check(!s.querySelector('.cache-total').offsetWidth && s.querySelector('#cache-hit').offsetWidth,'hit only');
        const saved=api.status().changes;
        check(saved.quickHidden.join()==='usage' && saved.quickOrder.join()===order() && saved.barColors.weekly==='#7c3aed','persistence');
        click('#bar-customize-reset');
        await wait();
        check(order()==='git,usage,next,prompts' && !q.querySelector('#usage').hidden,'reset tools');
        check(tools.dataset.theme==='light' && !tools.style.getPropertyValue('--pulse-bar-git'),'reset theme');
        check(box.firstElementChild.textContent==='Draft','draft intact');
        api.dispose();
        check(project.isConnected && !tools.isConnected,'clean disposal');
        document.body.replaceChildren('passed');
      }
      exercise().catch(error=>document.body.replaceChildren('failed '+error.message));
      </script>`);
      const dom=execFileSync(chrome,['--headless','--disable-background-networking','--no-first-run',
        '--user-data-dir='+path.join(dir,'profile'),'--virtual-time-budget=1600','--dump-dom',file],
        {encoding:'utf8',timeout:15000,stdio:['ignore','pipe','ignore']});
      assert.ok(dom.includes('<body>passed'),dom.match(/<body>failed [^<]+/)?.[0] || 'Renderer did not finish');
    });
}
