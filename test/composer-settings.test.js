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
  assert.deepEqual(prefs.quickOrder,['prompts','git','update','next','optimize','usage']);
  assert.deepEqual(prefs.barColors,{git:'#aabbcc',usage:'#123456',next:'#008800',prompts:'#ff4400',
    quota:'#aabbcc',weekly:'#99ff22',token:'#008855',cacheHitHigh:'#aaccee'});
  assert.deepEqual(new PrefsStore(file).get(),prefs);
  assert.deepEqual(store.set({quickOrder:['prompts','git','update','next','usage']}),prefs);
  assert.deepEqual(store.set({quickOrder:['git','git','usage','next'],quickHidden:['test']}),prefs);
  assert.deepEqual(store.set({quickOrder:['git'],quickHidden:['git','git']}),prefs);
  assert.deepEqual(store.set({quickHidden:prefs.quickOrder}).barHidden,['speed']);
  assert.equal(store.set({autoExpandBlocks:'true'}).autoExpandBlocks,undefined);
  store.set({autoExpandBlocks:true});
  assert.equal(new PrefsStore(file).get().autoExpandBlocks,true);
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
        const order=()=>[...q.querySelectorAll('nav button:not(#undo-optimize)')].map(e=>e.id).join();
        await wait();
        check(tools.parentNode===native.parentNode && rect(tools).x>=rect(native).right,'home row');
        check(caption.dataset.codexCaption===(zh?undefined:'This computer'),'device translation');
        check(project.textContent==='Project','project name');
        const locationButton=caption.closest('button');
        const portal=document.createElement('div');
        document.body.append(portal);
        portal.innerHTML='<div role="menu" id="where"><div><input placeholder="工作位置"></div>'+
          '<div role="menuitem" aria-haspopup="menu" aria-expanded="true" aria-controls="cloud">'+
          '<div data-menu-row-content><span>云端</span></div></div></div>'+
          '<div role="menu" id="cloud"><div data-menu-row-content><span>创建环境</span></div></div>'+
          '<div role="dialog" id="projects"><div><input placeholder="Search projects"></div>'+
          '<div cmdk-list-sizer><div><div role="option"><span class="truncate">New project</span></div></div>'+
          '<div><button><span class="truncate">New project</span></button></div></div></div>'+
          '<div role="menu" id="unrelated"></div>';
        const where=portal.querySelector('#where'), projects=portal.querySelector('#projects');
        locationButton.setAttribute('aria-controls','where');
        locationButton.setAttribute('aria-expanded','true');
        await wait();
        check(where.dataset.codexPicker==='location' && portal.querySelector('#cloud').dataset.codexPicker==='submenu','location menu');
        check(where.querySelector('input').placeholder===(zh?'工作位置':'Work in'),'location placeholder');
        check(where.querySelector('span').dataset.codexCaption===(zh?undefined:'Cloud'),'cloud caption');
        check(getComputedStyle(where).borderRadius===getComputedStyle(q.querySelector('#repository')).borderRadius,'menu corner radius');
        check(!portal.querySelector('#unrelated').dataset.codexPicker,'unrelated popup');
        locationButton.setAttribute('aria-expanded','false');
        project.setAttribute('aria-controls','projects');
        project.setAttribute('aria-expanded','true');
        await wait();
        check(!where.dataset.codexPicker && where.querySelector('input').placeholder==='工作位置','restore on close');
        check(projects.dataset.codexPicker==='project' && projects.querySelector('input').placeholder===(zh?'搜索项目':'Search projects'),'project menu');
        check(!projects.querySelector('[role=option] span').dataset.codexCaption,'project named New project');
        check(projects.querySelector('button span').dataset.codexCaption===(zh?'新建项目':undefined),'project action');
        check(getComputedStyle(projects.querySelector('[role=option]')).minHeight==='34px','menu row height');
        for (const width of [280,350,460,640,736]) {
          main.style.width=width+'px';
          check(q.querySelector('nav').scrollWidth<=tools.clientWidth,'tools overflow '+width);
          check(rect(tools).bottom<=rect(box).top,'editor overlap');
          if (width<=640) check(rect(tools).top>=rect(native).bottom,'stacked row');
        }
        props.threadId=crypto.randomUUID();
        api.status();
        check(tools.nextElementSibling===box && !caption.hasAttribute('data-codex-caption'),'existing chat');
        check(!portal.querySelector('[data-codex-picker],[data-codex-caption]') && projects.querySelector('input').placeholder==='Search projects','restore on navigation');
        portal.remove();
        check(getComputedStyle(main.firstElementChild).marginBottom==='-20px','native style restored');
        const metrics={groups:${JSON.stringify(groups)},speed:{conversationId:props.threadId,
          tokens:{measuredRequests:1,totalTokens:527980},cache:{hitRate:.94},turns:[]}};api.update(metrics);
        window.__agPulseSurface.metricsReady();
        await wait();
        const shortcut=q.querySelector('#update');
        check(shortcut.hidden && !shortcut.offsetWidth,'no initial update flash');
        for (const phase of ['waiting','checking','failed','current']) {
          api.update({...metrics,dashboardUpdate:{phase}});
          check(shortcut.hidden && !shortcut.offsetWidth && !api.status().updateNotice,'quiet '+phase);
        }
        api.update({...metrics,dashboardUpdate:{phase:'ready'}});
        const adjacent=()=>rect(q.querySelector('#next')).left-rect(shortcut).right;
        check(!shortcut.hidden && shortcut.nextElementSibling.id==='next' && adjacent()>=0 && adjacent()<=5,'update beside Next');
        check(shortcut.textContent===(zh?'更新':'Update'),'update label');
        const tip=q.querySelector('#tip');
        check(api.status().updateNotice==='shown' && tip.matches(':popover-open') &&
          tip.textContent.includes(zh?'新版已就绪':'Update ready'),'automatic update notice');
        tip.hidePopover();
        api.update({...metrics,dashboardUpdate:{phase:'ready'}});
        check(api.status().updateNotice==='shown' && !tip.matches(':popover-open'),'notice shown once');
        shortcut.click();
        check(api.status().updateNotice==='install','install now');
        api.update({...metrics,dashboardUpdate:{phase:'current'}});
        check(shortcut.hidden && !tip.matches(':popover-open'),'remove button and notice');
        check(api.status().canReload,'idle dashboard can update');
        q.querySelector('#usage').click();
        q.querySelector('[data-control=health]').click();
        const diagnostics=api.status();
        check(!diagnostics.canReload,'defer during diagnostics');
        api.update({...metrics,insights:{seq:diagnostics.insights.seq,health:{},update:{phase:'current',checked:Date.now()}}});
        const updateButton=q.querySelector('[data-section=health] .recheck');
        check(updateButton.textContent===(zh?'检查更新':'Check for updates'),'localized update button');
        updateButton.click();
        check(api.status().insights.checkUpdate,'check updates once');
        q.querySelector('#insights .dismiss').click();
        click('#pulse-settings-toggle');
        check(!api.status().canReload,'defer during settings');
        const summary=document.createElement('div');
        summary.innerHTML='<div data-turn-summary-slot="true" data-turn-section="disclosure">'+
          '<button data-turn-disclosure-button aria-expanded="false">Worked for</button>'+
          '<button aria-expanded="false">Other</button></div>';
        main.append(summary);
        const details=summary.querySelector('button');
        summary.onclick=e=>e.target.ariaExpanded=String(e.target.ariaExpanded!=='true');
        const scan=()=>new Promise(r=>setTimeout(r,180));
        await scan();
        check(details.ariaExpanded==='false','opt-in expansion');
        click('[data-auto-expand-blocks-choice=true]');
        await scan();
        check(details.ariaExpanded==='true'&&details.nextElementSibling.ariaExpanded==='false','only work details');
        check(!s.querySelector('[data-auto-expand-kind]'),'no AGY-only categories');
        details.click();
        await scan();
        check(details.ariaExpanded==='false','respect manual collapse');
        summary.remove();
        const names=[...s.querySelectorAll('.quick-settings .bar-color-label')].map(e=>e.textContent).join();
        check(names===(zh?'代码,用量,更新,下一步,优化提示词,指令':'Code,Usage,Update,Next,Optimize prompt,Prompts'),'localized settings');
        check(s.querySelector('#pulse-settings-body').scrollWidth<=s.querySelector('#pulse-settings-body').clientWidth,'settings width');
        const optimize=q.querySelector('#optimize'),undo=q.querySelector('#undo-optimize');
        check(optimize.textContent===(zh?'优化提示词':'Optimize prompt') && undo.disabled,'localized optimizer');
        click('[data-bar-color-row=optimize] .bar-switch');
        check(!optimize.offsetWidth && !undo.offsetWidth,'hide both controls');
        click('[data-bar-color-row=optimize] .bar-switch');
        check(optimize.offsetWidth && undo.offsetWidth,'show both controls');
        click('[data-bar-color-row=usage] .bar-switch');
        click('[data-bar-color-row=next] .bar-move-btn');
        check(q.querySelector('#usage').hidden && order()==='git,usage,next,update,optimize,prompts','order and visibility');
        for (const [id,hex] of Object.entries({git:'#315fc4',optimize:'#315fc4',weekly:'#7c3aed',token:'#315fc4',cacheHit:'#16a34a'}))
          click('[data-bar-color-slot='+id+'][data-bar-color-preset="'+hex+'"]');
        click('[data-theme-mode-choice=dark]');
        click('[data-bar-visual-style-choice=classic]');
        await wait();
        check(tools.dataset.theme==='dark' && tools.dataset.style==='classic','manual appearance');
        check(color(q,'#git')===color(s,'#cache-total-num'),'shared palette');
        check(color(q,'#optimize')===color(q,'#git') && color(q,'#undo-optimize')===color(q,'#git'),'shared optimizer color');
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
        check(order()==='git,usage,update,next,optimize,prompts' && !q.querySelector('#usage').hidden,'reset tools');
        check(tools.dataset.theme==='light' && !tools.style.getPropertyValue('--pulse-bar-git'),'reset theme');
        check(box.firstElementChild.textContent==='Draft','draft intact');
        const editor=box.firstElementChild, next=q.querySelector('#next');
        const local={thread:props.threadId,scope:crypto.randomUUID(),nextScope:crypto.randomUUID(),nextTurn:crypto.randomUUID()};
        api.update({local});api.status();
        const pressNext=()=>next.onclick({isTrusted:true});
        const keys=[];
        editor.onkeydown=e=>{
          keys.push(e.key);
          if (e.key==='Tab') editor.textContent=editor.querySelector('.cumberbatch-content').textContent;
        };
        const suggest=()=>editor.innerHTML='<p><span class="ProseMirror-widget" data-cumberbatch contenteditable="false" inert aria-hidden="true">'+
          '<span class="cumberbatch-content">Suggestion</span><kbd>Tab</kbd></span><img class="ProseMirror-separator"><br class="ProseMirror-trailingBreak"></p>';
        suggest();api.status();
        check(next.title.includes(zh?'灰色建议':'suggested message'),'suggestion tooltip');
        next.click();
        check(!keys.length,'ignore untrusted click');
        pressNext();
        check(!api.status().next && keys.join()==='Tab' && editor.textContent==='Suggestion','accept only');
        pressNext();
        check(!api.status().next && editor.textContent==='Suggestion','protect accepted draft');
        suggest();editor.prepend('Draft');pressNext();
        check(!api.status().next && editor.textContent.startsWith('Draft'),'mixed draft');
        suggest();editor.dataset.attachment='';pressNext();delete editor.dataset.attachment;
        check(!api.status().next && keys.length===1,'attachment');
        editor.innerHTML='<p><br class="ProseMirror-trailingBreak"></p>';pressNext();
        const request=api.status().next;
        check(request.start && request.language===(zh?'zh-CN':'en'),'empty composer starts generation');
        suggest();
        api.update({local:{...local,suggestion:{id:request.id,draft:'Late answer'}}});
        check(!api.status().next && editor.textContent==='SuggestionTab' && keys.length===1,'late result leaves suggestion alone');
        ${bundle};
        check(!tools.isConnected && document.querySelectorAll('[data-codex-quick]').length===1 &&
          editor.textContent==='SuggestionTab','reload preserves composer');
        window.__codexQuota.dispose();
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
