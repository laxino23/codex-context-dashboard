export function quickTools({editorView,promptEditor,promptIssue,homeMenus,insightsPanel,prefs,getTools,save,version,repoMenu,markup,commands,css,conversationId,identity,getLanguage=()=>'zh-CN'}) {
  const tr=(zh,en)=>getLanguage().startsWith('zh')?zh:en;
  const promptsFor=(thread,repo)=>commands(thread,repo,tr('zh-CN','en'));
  const host=document.createElement('div');
  host.dataset.codexQuick='';
  const root=host.attachShadow({mode:'open'});
  const add=(parent,tag,text='',cls='')=>{
    const el=document.createElement(tag);
    if (text) el.textContent=text;
    if (cls) el.className=cls;
    parent.append(el);
    return el;
  };
  add(root,'style',css);
  const icons={
    HANDOFF:'<path d="M10 5H5a2 2 0 0 0-2 2v13l4-3h7a2 2 0 0 0 2-2v-2M10 9h11m-4-4 4 4-4 4"/>',
    CLEAN:'<path d="M12 4H5a2 2 0 0 0-2 2v14l4-3h10a2 2 0 0 0 2-2v-3M18 2v7m-3.5-3.5h7"/>',
    BTW:'<path d="M15 10V5H3v12l4-3h2M10 10h11v11l-4-3h-7z"/>',
    PLAN:'<path d="M4 6h1m4 0h11M4 12h1m4 0h11M4 18h1m4 0h11"/>',
    GRILL:'<path d="M4 4h16v13H8l-4 3zM10 9a2 2 0 1 1 3 1.7c-.7.4-1 .6-1 1.3m0 2h.01"/>',
    GOAL:'<circle cx="11" cy="13" r="8"/><circle cx="11" cy="13" r="4"/><path d="m11 13 9-9m-4 0h4v4"/>',
    VERIFY:'<path d="M12 3l8 3v6c0 4-5 8-8 9-3-1-8-5-8-9V6zM8 12l3 3 5-6"/>',
    REVIEW:'<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6M7 8h6m-6 4h4"/>',
    SYNC:'<path d="M5 3h14v18H5zM9 8h6m-6 4h6m-6 4h3"/>',
    DEBUG:'<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6M10 6v5m0 2h.01"/>',
    ROLLBACK:'<path d="M4 5v6h6M4 11a8 8 0 1 1 2 7M12 8v5l3 2"/>',
    COPY:'<path d="M9 9h11v12H9zM5 15H3V3h11v2"/>',
    CLEAR:'<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',
    RETRY:'<path d="M3 6h3c5 0 6 12 12 12h3m-3-3 3 3-3 3M3 18h3c2 0 3-2 4-3m4-6c1-2 2-3 4-3h3m-3-3 3 3-3 3"/>',
    branch:'<path d="M6 3v12m0 0a3 3 0 1 0 0 6 3 3 0 1 0 0-6zm12-6a3 3 0 1 0 0-6 3 3 0 1 0 0 6zm0 0c0 7-8 5-9 9"/>',
    github:'<path fill="currentColor" stroke="none" d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.21.68-.48v-1.87c-2.78.6-3.37-1.18-3.37-1.18-.45-1.16-1.11-1.47-1.11-1.47-.9-.62.07-.61.07-.61 1 .07 1.53 1.03 1.53 1.03.89 1.53 2.34 1.09 2.91.83.09-.65.35-1.09.64-1.34-2.22-.25-4.56-1.11-4.56-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.03a9.6 9.6 0 0 1 5 0c1.91-1.3 2.75-1.03 2.75-1.03.55 1.38.2 2.4.1 2.65.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.86v2.76c0 .27.18.58.69.48A10 10 0 0 0 12 2Z"/>',
    star:'<path d="m12 3 2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2Z"/>',
    update:'<path d="M20 8a9 9 0 1 0 .6 6M20 3v5h-5M12 7v10m-4-4 4 4 4-4"/>',
    undo:'<path d="M9 5 3 11l6 6M3 11h11a7 7 0 0 1 7 7v1"/>',
    optimize:'<path d="m3 17 11-11 4 4L7 21H3v-4Zm8-8 4 4M5 2v6M2 5h6m11 9v6m-3-3h6"/>',
    next:'<path d="M3 5v5a4 4 0 0 0 4 4h13m-6-6 6 6-6 6"/>',
    bars:'<path d="M4 20V10m8 10V4m8 16v-6" stroke-width="3.5"/>',
    settings:'<path d="M10 2h4l.6 2.5 2.4 1.4 2.5-.7 2 3.5-1.9 1.8v3l1.9 1.8-2 3.5-2.5-.7-2.4 1.4L14 22h-4l-.6-2.5L7 18.1l-2.5.7-2-3.5 1.9-1.8v-3L2.5 8.7l2-3.5 2.5.7 2.4-1.4Z"/><circle cx="12" cy="12" r="3.5"/>',
    down:'<path d="m7 10 5 5 5-5"/>',left:'<path d="m15 5-7 7 7 7"/>',
  };
  const icon=(el,id)=>markup(add(el,'span'),'<svg viewBox="0 0 24 24">'+icons[id]+'</svg>');
  const tint=(el,name)=>el.style.setProperty('--tone','var(--'+name+')');
  const nav=add(root,'nav');
  function toolButton(id,glyph,tone='muted') {
    const btn=add(nav,'button');
    btn.id=id;
    btn.type='button';
    btn.style.setProperty('--tone','var(--pulse-bar-'+id+',var(--'+tone+'))');
    icon(btn,glyph);
    add(btn,'b');
    return btn;
  }
  const git=toolButton('git','branch');
  const branch=add(git,'span','','name');
  const usage=toolButton('usage','bars');
  const update=toolButton('update','update');
  const nextButton=toolButton('next','next','violet');
  const optimizeGroup=add(nav,'div','','optimize-group');
  optimizeGroup.setAttribute('role','group');
  optimizeGroup.style.setProperty('--tone','var(--pulse-bar-optimize,var(--violet))');
  const optimize=toolButton('optimize','optimize','violet');
  optimizeGroup.append(optimize);
  const undo=add(optimizeGroup,'button');
  undo.type='button';
  undo.id='undo-optimize';
  undo.disabled=true;
  icon(undo,'undo');
  const prompts=toolButton('prompts','star');
  icon(prompts,'down');
  const settings=toolButton('settings','settings');
  settings.remove();
  settings.setAttribute('aria-haspopup','dialog');
  settings.onclick=()=>{
    closeMenu();
    strip?.shadowRoot?.getElementById('pulse-settings-toggle')?.click();
  };
  const panel=(id,cls='panel')=>{
    const el=add(root,'section','',cls);
    el.id=id;
    el.popover='manual';
    return el;
  };
  const menu=panel('menu'),sub=panel('sub'),tip=panel('tip',''),side=panel('side','');
  tip.setAttribute('role','status');
  const opened=el=>el.matches(':popover-open');
  const hide=el=>{if(opened(el))el.hidePopover();};
  const show=el=>{if(!opened(el))el.showPopover();};
  let current,thread,repo,available,scope,session,activeGroup,timer,confirmUntil=0;
  function position(el,anchor,fly=false) {
    const r=anchor.getBoundingClientRect();
    el.style.maxHeight=Math.max(100,(fly ? r.bottom : Math.max(r.top,innerHeight-r.bottom))-16)+'px';
    const w=el.offsetWidth,h=el.offsetHeight;
    let left=fly ? r.left-w-6 : el.id==='repository' ? r.left : r.right-w;
    if (fly && left<8) left=r.right+w+6<innerWidth ? r.right+6 : r.right-w;
    const y=fly ? r.bottom-h : r.top>=h+8 ? r.top-h-5 : r.bottom+5;
    el.style.left=Math.max(8,Math.min(left,innerWidth-w-8))+'px';
    el.style.top=Math.max(8,Math.min(y,innerHeight-h-8))+'px';
  }
  function notify(text,anchor=prompts,duration=3000) {
    tip.toggleAttribute('data-update',anchor===update);
    clearTimeout(timer);
    tip.textContent=text;
    show(tip);
    position(tip,anchor);
    timer=setTimeout(()=>hide(tip),duration);
  }
  let updateReady=false, announced=false, installNow=false;
  update.hidden=true;
  function renderUpdate() {
    update.querySelector('b').textContent=tr('更新','Update');
    update.title=tr('新版已就绪，点击立即安装','Update ready. Click to install now.');
    update.setAttribute('aria-label',update.title);
  }
  function syncUpdate(phase) {
    const ready=phase==='ready';
    if (ready===updateReady) return;
    updateReady=ready;
    announced=installNow=false;
    syncTools();
    if (!ready && tip.hasAttribute('data-update')) hide(tip);
  }
  update.onclick=()=>{
    if (!updateReady || update.hidden || isPreview()) return;
    closeMenu();
    installNow=true;
    notify(tr('工具栏空闲后立即安装','Installing as soon as the toolbar is idle.'),update);
  };
  function updateNotice(idle) {
    if (!updateReady || isPreview()) return;
    if (installNow || update.hidden) return 'install';
    if (!announced && idle && !document.hidden && update.getClientRects().length && !opened(tip)) {
      notify(tr('新版已就绪，即将自动安装。无需关闭 Codex。',
        'Update ready. Installing shortly. Codex stays open.'),update,8000);
      announced=true;
    }
    if (announced) return 'shown';
  }
  let confirmDraft;
  function closeMenu(){
    confirmDraft=undefined;
    repositories.close();
    hide(sub); hide(menu);
    prompts.setAttribute('aria-expanded','false');
    activeGroup=null;
    confirmUntil=0;
  }
  const parked=new Map();
  let sideScope;
  function parkSide(){
    if (!session) return;
    if (!isPreview()) {
      session.draft=input.value;
      session.scroll=log.scrollTop;
      session.nodes=[...log.childNodes];
      parked.set(thread,session);
    }
    closeSide();
  }
  function restoreSide(){
    const saved=parked.get(thread);
    if (!saved || !sideScope || !available) return;
    parked.delete(thread);
    if (saved.scope!==sideScope) {
      notify(tr('项目已切换，请重新打开','The project changed. Open the panel again.'));
      return;
    }
    session=saved;
    log.replaceChildren(...session.nodes);
    delete session.nodes;
    input.value=session.draft;
    delete session.draft;
    input.disabled=!!session.pending;
    send.disabled=false;
    renderSideLabels();
    show(side);
    log.scrollTop=session.scroll;
  }
  function closeSide(){
    hide(side);
    session=null;
    log.replaceChildren();
    input.value='';
  }
  const heading=add(side,'header');
  add(heading,'em');
  const sideTitle=add(heading,'span');
  const exit=add(heading,'button','×');
  exit.onclick=closeSide;
  const log=add(side,'div');
  log.id='log';
  log.setAttribute('role','log');
  const input=add(side,'textarea');
  input.maxLength=4000;
  const footer=add(side,'footer');
  const note=add(footer,'small');
  const send=add(footer,'button');
  const isPreview=()=>!!current?.box.dataset.previewId;
  let nextTurn,nextScope;
  const drafts=new Map();
  const predictionSelector='[data-cumberbatch][inert][aria-hidden=true]:has(> .cumberbatch-content)';
  function renderNext() {
    const pending=drafts.has(thread);
    const title=pending ? tr('正在生成草稿，点击取消','Drafting a follow-up. Click to cancel.') :
      current?.editor.querySelector(predictionSelector) ?
        tr('将灰色建议填入输入框，可编辑后发送。不额外消耗额度。','Use the suggested message as an editable draft. No extra quota used.') :
        tr('根据最新回复起草下一条消息。会消耗额度，不会自动发送。','Draft a follow-up from the latest reply. Uses quota. Review before sending.');
    if (nextButton.title===title) return;
    nextButton.querySelector('b').textContent=pending ? tr('取消','Cancel') : tr('下一步','Next');
    nextButton.title=title;
    nextButton.setAttribute('aria-label',title);
    nextButton.setAttribute('aria-busy',String(!!pending));
  }
  function stopNext(owner=thread) {
    if (drafts.delete(owner) && owner===thread) renderNext();
  }
  function composerState() {
    const {editor,box}=current;
    if (!editor.isConnected || !editor.isContentEditable || box.querySelector('[data-attachment]')) return 'blocked';
    // ProseMirror renders the prediction and its shortcut inside the editor,
    // even though neither belongs to the editable document.
    const prediction=editor.querySelector(predictionSelector);
    for (const node of editor.querySelectorAll('img:not(.ProseMirror-separator),[contenteditable=false],[data-dictation-transcript]')) {
      if (!prediction?.contains(node)) return 'blocked';
    }
    if (!prediction) return editor.textContent || editor.querySelector('[data-cumberbatch]') ? 'blocked' : 'empty';
    if (editor.textContent!==prediction.textContent || !prediction.querySelector('.cumberbatch-content').textContent.trim() ||
        editor.querySelectorAll('[data-cumberbatch]').length!==1) return 'blocked';
    return 'suggested';
  }
  function acceptPrediction() {
    const {editor}=current;
    editor.focus();
    if (conversationId(current)!==thread || composerState()!=='suggested' || busy()) return;
    // Let the host accept the rich suggestion. Tab never submits the chat.
    editor.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',code:'Tab',keyCode:9,cancelable:true,bubbles:true}));
    if (editor.querySelector(predictionSelector))
      notify(tr('未能采纳建议，请在输入框中按 Tab 键。','Could not accept the suggestion. Press Tab in the composer.'));
    renderNext();
  }
  function busy() {
    return !!current.box.querySelector('button[aria-label="停止"],button[aria-label="Stop"],button[aria-label="Stop generating"]');
  }
  nextButton.onclick=e=>{
    if (!e.isTrusted || isPreview()) return;
    closeMenu();hide(tip);
    if (conversationId(current)!==thread) return;
    if (drafts.has(thread)) return stopNext();
    const state=composerState();
    if (!thread || busy() || (state!=='suggested' && (!nextScope || !nextTurn)))
      return notify(tr('请等当前对话收到完整回复后再试','Wait for a completed reply in this chat.'));
    if (state==='suggested') return acceptPrediction();
    if (state==='blocked') return notify(tr('输入框中已有内容，请先保存或清空草稿。','Save or clear your current draft first.'));
    drafts.set(thread,{id:crypto.randomUUID(),scope:nextScope,turn:nextTurn,language:tr('zh-CN','en'),start:true});
    renderNext();
  };
  function nextPackets(mounted) {
    const packets={next:null,parkedNext:[]};
    // No RPC runs during a mount gap. Don't consume a click until it can be sent.
    if (mounted) for (const [owner,request] of drafts) {
      if (owner===thread) packets.next={...request};
      else packets.parkedNext.push({...request});
      request.start=false;
    }
    return packets;
  }
  // Only a fresh service reply can authorize a write after navigation.
  function syncNext(local) {
    const pending=drafts.get(thread);
    if (!pending || local.thread!==thread || conversationId(current)!==thread ||
        !current.box.getClientRects().length || !current.editor.isConnected) return;
    if (local.nextScope!==pending.scope || local.nextTurn!==pending.turn ||
        composerState()!=='empty' || busy()) return stopNext();
    const reply=local.suggestion;
    if (reply?.id!==pending.id || reply.pending) return;
    if (!reply.draft) {
      stopNext();
      return notify(tr('未能生成提示词，请检查 Codex 登录状态和剩余额度。','Generation failed. Check Codex sign-in and quota, then retry.'));
    }
    // A native transaction updates the draft without focusing a background window.
    try {
      const view=editorView(current.editor);
      const transaction=view?.state?.tr;
      if (typeof transaction?.insertText==='function') {
        const doc=view.state.doc;
        if (!view.editable || view.composing || doc.childCount!==1 || doc.firstChild?.content?.size!==0) return stopNext();
        view.dispatch(transaction.insertText(reply.draft));
        if (current.editor.textContent===reply.draft) {
          stopNext();
          if (!document.hidden && document.hasFocus() && root.activeElement===nextButton) current.editor.focus();
          return;
        }
      }
    } catch {
      // A host editor upgrade must not disconnect the dashboard.
    }
    if (conversationId(current)!==thread || composerState()!=='empty' || busy()) return stopNext();
    if (document.hidden || !document.hasFocus()) return;
    stopNext();
    stage(reply.draft);
  }
  function renderSideLabels() {
    sideTitle.textContent=tr('临时侧聊','Side chat');
    exit.title=tr('关闭并清空侧聊','Close and clear side chat');
    input.placeholder=tr('问一个独立的问题…','Ask a separate question…');
    note.textContent=isPreview()?tr('仅预览，不会发送','Preview only · Sending disabled'):tr('只读 · 关闭即清空','Read only · Cleared on close');
    send.textContent=session?.pending ? tr('停止并清空','Stop and clear') : tr('发送','Send');
    if (!session) return;
    session.hint.textContent=tr('同一项目 · 不读取主对话 · 不在对话列表中显示','Same project · No main chat history · Not listed');
    session.intro.textContent=tr('Codex 可以读取项目文件。提问会消耗账号额度，追问时最多参考最近 6 轮侧聊。','Codex can read project files. Questions use your quota and up to six previous exchanges in this side chat.');
    if (session.pending) session.pending.textContent=tr('正在回答…','Thinking…');
  }
  function openSide() {
    closeMenu();
    if (session) { show(side); input.focus(); return; }
    if (!thread || conversationId(current)!==thread || (!isPreview() && (!available || !sideScope))) return notify(tr('未识别本地目录，请先打开项目对话','Open a local project chat first.'));
    session={id:crypto.randomUUID(),seq:0,scope:sideScope};
    session.hint=add(log,'small');
    session.intro=add(log,'div');
    input.disabled=isPreview();
    send.disabled=isPreview();
    renderSideLabels();
    show(side);
    input.focus();
  }
  function submit(event) {
    if (!event.isTrusted || !session || isPreview() || conversationId(current)!==thread) return;
    if (session.pending) { closeSide(); return; }
    const question=input.value.trim();
    if (!question) return;
    add(log,'div',question,'me');
    session.seq++;
    session.sent=false;
    session.question=question;
    session.language=tr('zh-CN','en');
    session.pending=add(log,'div',tr('正在回答…','Thinking…'));
    log.scrollTop=log.scrollHeight;
    input.value='';
    input.disabled=true;
    send.textContent=tr('停止并清空','Stop and clear');
  }
  send.onclick=submit;
  input.onkeydown=e=>{
    e.stopPropagation();
    if(e.key==='Escape') closeSide();
    if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){ e.preventDefault();submit(e); }
  };
  function accept(reply) {
    if (!session?.pending || reply?.id!==session.id || reply.seq!==session.seq || reply.pending) return;
    session.pending.textContent=reply.answer || tr('未能获取回复，请检查项目目录和 Codex 登录状态。','No answer. Check the project directory and your Codex sign-in.');
    if (!reply.answer) input.value=session.question;
    delete session.pending;
    delete session.question;
    log.scrollTop=log.scrollHeight;
    input.disabled=false;
    send.textContent=tr('发送','Send');
    if (root.activeElement===send || !document.activeElement || document.activeElement===host) input.focus();
  }
  function stage(text,mode) {
    const editor=current.editor;
    if (!editor.isConnected || conversationId(current)!==thread || !editor.isContentEditable)
      return notify(tr('输入框已变化，请重新选择指令','The composer changed. Select the prompt again.'));
    const selection=window.getSelection();
    const range=document.createRange();
    const hasText=!!editor.textContent.trim();
    if (mode==='clear' && editor.querySelector('img,[contenteditable=false],[data-attachment]')) return notify(tr('含附件或引用，请手动清空','Remove attachments or references manually.'));
    editor.focus();
    range.selectNodeContents(editor);
    if (mode!=='clear') range.collapse(mode==='prefix');
    selection.removeAllRanges();
    selection.addRange(range);
    const ok=mode==='clear' ? document.execCommand('delete') :
      document.execCommand('insertText',false,(hasText && mode!=='prefix' ? '\n\n':'')+text);
    if (!ok) { if (selection.rangeCount) selection.collapseToEnd(); notify(tr('无法编辑，请检查输入框','Cannot edit this composer.')); }
  }
  function handle([tag,,,text,mode],btn) {
    if (conversationId(current)!==thread) {closeMenu();return;}
    if (tag==='CLEAR' && (Date.now()>confirmUntil || current.editor.textContent!==confirmDraft)) {
      confirmDraft=current.editor.textContent;
      confirmUntil=Date.now()+3000;
      btn.querySelector('.label').textContent=tr('再点一次清空草稿','Click again to clear');
      return;
    }
    closeMenu();
    if (tag==='BTW') return openSide();
    if (tag==='COPY') {
      const rows=document.querySelectorAll('[data-local-conversation-final-assistant=true] .turn-action-controls');
      const last=[...rows].findLast(el=>el.clientWidth && identity(el).thread===thread);
      const copy=last?.querySelector('button[aria-label="复制"],button[aria-label="Copy"]');
      if (copy) copy.click(); else notify(tr('未找到本对话的复制按钮','No copy button found in this chat.'));
      return;
    }
    if (tag==='CLEAR') return stage('','clear');
    if (['HANDOFF','CLEAN'].includes(tag) && !thread) return notify(tr('请先打开需要交接的对话','Open the chat you want to transfer first.'));
    stage(text,mode);
  }
  function item(parent,entry,tone) {
    const [tag,label,desc]=entry;
    const btn=add(parent,'button','','item');
    tint(btn,tone);
    icon(btn,tag);
    const text=add(btn,'span','','description');
    add(text,'span',label,'label');
    add(text,'small',desc);
    btn.onclick=()=>handle(entry,btn);
    return btn;
  }
  function expand(btn,[title,tone,items]){
    if (activeGroup===btn && opened(sub)) return;
    activeGroup?.classList.remove('selected');
    activeGroup=btn;
    btn.classList.add('selected');
    confirmUntil=0;
    sub.replaceChildren();
    tint(sub,tone);
    const head=add(sub,'header');
    add(head,'em');add(head,'span',title);add(head,'b',items.length+tr(' 项',' items'));
    for (const entry of items) item(sub,entry,tone);
    show(sub);
    position(sub,menu,true);
  }
  prompts.onclick=()=>{
    if (opened(menu)) return closeMenu();
    repositories.close();hide(tip);
    const data=promptsFor(thread,repo);
    if (current.dot) {
      // Only offer draft edits. Handoffs, side chats and copy rely on Codex.
      data.pinned=[];
      data.groups=data.groups.map(([title,tone,items])=>[title,tone,
        items.filter(([tag])=>!['COPY','SYNC'].includes(tag))]);
    }
    menu.replaceChildren();
    add(menu,'header',tr('快捷指令','Quick prompts')).style.color='var(--gold)';
    data.pinned.forEach((entry,i)=>{
      item(menu,entry,['gold','green','sky'][i]).onmouseenter=()=>{
        hide(sub);activeGroup?.classList.remove('selected');activeGroup=null;
      };
    });
    if (data.pinned.length) add(menu,'hr');
    for (const group of data.groups) {
      const [title,tone,items]=group;
      const btn=add(menu,'button','','group');
      tint(btn,tone);icon(btn,'left');add(btn,'em');add(btn,'span',title);add(btn,'b',String(items.length));
      btn.onmouseenter=()=>expand(btn,group);
      btn.onclick=()=>{expand(btn,group);sub.querySelector('button').focus();};
    }
    prompts.setAttribute('aria-expanded','true');
    show(menu);
    position(menu,prompts);
  };
  const repositories=repoMenu({git,branch,icon,add,panel,show,hide,opened,tint,position,notify,closeMenu,stage,tr,commands:promptsFor,
    getScope:()=>scope,getThread:()=>conversationId(current)===thread?thread:null});
  const dashboard=insightsPanel({root,usage,add,tr,prefs,save,version,closeMenu,isDot:()=>current?.dot});
  const events=new AbortController();
  const optimizer=promptEditor({button:optimize,undo,panel,add,tr,show,hide,opened,position,notify,closeMenu,
    current:()=>current,identity,editorView,promptIssue,isPreview,signal:events.signal});
  for (const type of ['beforeinput','compositionstart','input']) document.addEventListener(type,e=>{
    if (!drafts.size) return;
    const box=e.target.closest?.('[class*="ComposerLayoutRoot"]');
    if (box && box.querySelector('.ProseMirror,[contenteditable=true],textarea')?.contains(e.target))
      stopNext(conversationId({box}));
  },{capture:true,signal:events.signal});
  document.addEventListener('pointerdown',e=>{
    if (!e.composedPath().includes(host)) closeMenu();
  },{capture:true,signal:events.signal});
  document.addEventListener('keydown',e=>{
    if (e.key==='Escape' && (opened(menu)||repositories.isOpen())) {
      e.preventDefault();e.stopPropagation();
      const trigger=repositories.isOpen()?git:prompts;
      closeMenu();trigger.focus();
    }
  },{capture:true,signal:events.signal});
  window.addEventListener('resize',closeMenu,{signal:events.signal});
  function syncLanguage() {
    const language=tr('zh-CN','en');
    if (host.lang===language) return;
    host.lang=language;
    nav.setAttribute('aria-label',tr('快捷工具栏','Quick tools'));
    syncCaptions();
    renderUpdate();
    renderNext();
    optimizer.render();
    dashboard.localize();
    closeMenu();hide(tip);
    menu.replaceChildren();sub.replaceChildren();
    prompts.title=tr('快捷指令','Quick prompts');
    settings.title=tr('仪表盘设置','Dashboard settings');
    settings.setAttribute('aria-label',settings.title);
    prompts.querySelector('b').textContent=tr('指令','Prompts');
    prompts.setAttribute('aria-label',prompts.title);
    renderSideLabels();
    repositories.update(repo);
  }
  // Translate only known home placeholders. Never replace a React text node,
  // a user-defined project name, or the name of a remote device.
  const syncMenus=homeMenus(host,tr);
  let homeFooter;
  function syncCaptions(footer=homeFooter) {
    if (homeFooter && homeFooter!==footer) {
      for (const el of homeFooter.querySelectorAll('[data-codex-caption]')) el.removeAttribute('data-codex-caption');
    }
    homeFooter=footer;
    syncMenus(footer);
    if (!footer) return;
    for (const el of footer.querySelectorAll('[data-composer-utility-bar-scroll-area] button [data-tooltip-overflow-target]')) {
      const button=el.closest('button'), label=el.textContent.trim();
      let caption;
      if (/^(位置|Location)$/i.test(button.getAttribute('aria-label')) && /^(此计算机|This computer)$/i.test(label))
        caption=tr('此计算机','This computer');
      if (button.dataset.composerNavigationTarget==='workspace-project' && !button.closest('[data-clear-selector-available]') &&
          !current?.projectId && /^(选择项目|Select project|Choose project)$/i.test(label))
        caption=tr('选择项目','Select project');
      if (!caption || caption===label) el.removeAttribute('data-codex-caption');
      else if (el.dataset.codexCaption!==caption) el.dataset.codexCaption=caption;
    }
  }
  // Mirror the strip's resolved colors, including contrast adjustments and
  // live color picker previews, without observing any editor content.
  let strip, appTheme, lastTools;
  function syncAppearance() {
    const theme=strip?.dataset.pulseTheme || appTheme;
    const style=strip?.dataset.visualStyle || 'pill';
    if (host.dataset.theme!==theme) host.dataset.theme=theme;
    if (host.dataset.style!==style) host.dataset.style=style;
    host.toggleAttribute('data-contrast',theme!==appTheme);
    for (const button of nav.children) {
      const key='--pulse-bar-'+(button===optimizeGroup ? 'optimize' : button.id);
      const color=strip?.style.getPropertyValue(key) || '';
      if (host.style.getPropertyValue(key)!==color) host.style.setProperty(key,color);
    }
  }
  const appearance=new MutationObserver(syncAppearance);
  function syncTools() {
    const {quickOrder,quickHidden}=getTools();
    const dot=!!current?.dot;
    const key=JSON.stringify([quickOrder,quickHidden,isPreview(),updateReady,dot]);
    if (key===lastTools) return;
    lastTools=key;
    const visible=[];
    for (const id of quickOrder) {
      const button=root.getElementById(id);
      button.hidden=quickHidden.includes(id) || (dot && (button===git || button===nextButton)) ||
        (button===update && !updateReady) || (isPreview() && (button===usage || button===optimize || button===nextButton || button===update));
      const item=button===optimize ? optimizeGroup : button;
      item.hidden=button.hidden;
      item.removeAttribute('data-split');
      nav.append(item);
      if (!item.hidden) visible.push(item);
    }
    if (dot) nav.append(settings);
    else settings.remove();
    if (visible.length>1 && !dot) {
      let split=Math.ceil(visible.length/2);
      if (visible[split-1]===nextButton && visible[split]===optimizeGroup) split--;
      if (visible[split]===nextButton && visible[split-1]===update) split--;
      if (split) visible[split].dataset.split='';
    }
    host.toggleAttribute('data-empty',!visible.length && !dot);
    if (quickHidden.includes('next') || isPreview()) drafts.clear();
    if (optimize.hidden) optimizer.reset();
    if (prompts.hidden || git.hidden) closeMenu();
    if (usage.hidden) dashboard.close();
  }
  function place(found,footer) {
    if (!found || current?.box!==found.box || conversationId(found)!==thread) return;
    host.toggleAttribute('data-question',!!found.quickSlot && !found.dot);
    host.toggleAttribute('data-dot',!!found.dot);
    const slot=found.quickSlot || footer;
    const parent=slot || found.box.parentElement;
    const before=slot ? null : found.box;
    if (host.parentElement===parent && (slot || host.nextElementSibling===before)) return;
    // Keep focus and open popovers when the native question layout changes.
    if (host.isConnected && parent.moveBefore) parent.moveBefore(host,before);
    else parent.insertBefore(host,before);
  }
  function mount(found,theme,data,mounted=true) {
    const id=conversationId(found);
    if (!found || thread!==id || current?.box!==found.box || current?.projectId!==found.projectId) {
      optimizer.reset();closeMenu();parkSide();hide(tip);
      dashboard.close();
      host.remove();
    }
    const changedSurface=!!current?.dot!==!!found?.dot;
    current=found;thread=id;
    if (changedSurface) dashboard.localize();
    const bar=found?.row.querySelector(':scope > [data-ag-pulse-bar]');
    if (bar!==strip) {
      appearance.disconnect();
      strip=bar;
      if (strip) appearance.observe(strip,{attributes:true,attributeFilter:['style','data-pulse-theme','data-visual-style']});
    }
    if (!found) { syncCaptions(null); return; }
    syncLanguage();
    syncTools();
    appTheme=theme;
    syncAppearance();
    const home=!thread && found.box.closest('[data-codex-composer-root][data-composer-placement=home]');
    const footer=home && home.querySelector('[data-composer-utility-rail][data-composer-rail-placement=above] [data-composer-footer-responsive]:has(> [data-composer-utility-bar-scroll-area])');
    host.toggleAttribute('data-home',!!footer);
    place(found,footer);
    syncCaptions(footer);
    const matches=thread ? data?.thread===thread : found.projectId && data?.thread===null && found.projectId===data.projectId;
    const local=matches ? data : null;
    if (scope!==local?.scope) {
      if (repositories.isOpen()) {
        closeMenu();notify(tr('项目已切换，请重新打开','The project changed. Open the panel again.'));
      }
      scope=local?.scope;
    }
    available=local?.available;
    nextTurn=local?.nextTurn;
    nextScope=local?.nextScope;
    renderNext();
    sideScope=local?.sideScope;
    if (session && !isPreview() && (!available || sideScope!==session.scope)) parkSide();
    if (!session) restoreSide();
    // Moving the same composer node can dismiss a native popover.
    if (session && !opened(side)) show(side);
    const next=isPreview()?{git:false}:local?.repository;
    repo=next;
    repositories.update(repo,local?.notice,!!found.projectId && !local);
    accept(local?.reply);
    if (opened(menu)) {position(menu,prompts);if(opened(sub))position(sub,menu,true);}
    if (!session || !mounted) return null;
    if (session.pending && session.sent && Date.now()-session.started>190000)
      accept({id:session.id,seq:session.seq,error:true});
    return packet(session);
  }
  function packet(chat) {
    const payload={id:chat.id,seq:chat.seq,scope:chat.scope};
    if (chat.pending && !chat.sent) {
      payload.question=chat.question;
      payload.language=chat.language;
      chat.sent=true;
      chat.started=Date.now();
    }
    return payload;
  }
  function takeAction() {
    const action=repositories.take();
    return action && action.scope===scope ? action : null;
  }
  return {mount,place,syncLanguage,syncTools,takeAction,updateNotice,syncUpdate,nextPackets,syncNext,optimizer,parked:()=>Array.from(parked.values(),packet),
    canReload:()=>!optimizer.active() && !session && !parked.size && !drafts.size && !dashboard.isOpen() && !opened(menu) && !repositories.isOpen(),
    query:dashboard.query,receive:dashboard.receive,dispose(){
      optimizer.reset();syncCaptions(null);
      appearance.disconnect();
      dashboard.close();clearTimeout(timer);events.abort();drafts.clear();closeMenu();closeSide();parked.clear();host.remove();
    }};
}
