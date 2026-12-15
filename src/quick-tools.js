export function quickTools({insightsPanel,prefs,save,version,repoMenu,markup,commands,css,conversationId,identity,getLanguage=()=>'zh-CN'}) {
  const tr=(zh,en)=>getLanguage().startsWith('zh')?zh:en;
  const promptsFor=(thread,repo)=>commands(thread,repo,tr('zh-CN','en'));
  const host=document.createElement('div');
  host.dataset.codexQuick='';
  const root=host.attachShadow({mode:'open'});
  const by=id=>root.getElementById(id);
  const add=(parent,tag,text='',cls='')=>{
    const el=document.createElement(tag);
    if (text) el.textContent=text;
    if (cls) el.className=cls;
    parent.append(el);
    return el;
  };
  add(root,'style',css);
  const icons={
    branch:'<path d="M6 3v12m0 0a3 3 0 1 0 0 6 3 3 0 1 0 0-6zm12-6a3 3 0 1 0 0-6 3 3 0 1 0 0 6zm0 0c0 7-8 5-9 9"/>',
    github:'<path fill="currentColor" stroke="none" d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.21.68-.48v-1.87c-2.78.6-3.37-1.18-3.37-1.18-.45-1.16-1.11-1.47-1.11-1.47-.9-.62.07-.61.07-.61 1 .07 1.53 1.03 1.53 1.03.89 1.53 2.34 1.09 2.91.83.09-.65.35-1.09.64-1.34-2.22-.25-4.56-1.11-4.56-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.03a9.6 9.6 0 0 1 5 0c1.91-1.3 2.75-1.03 2.75-1.03.55 1.38.2 2.4.1 2.65.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.86v2.76c0 .27.18.58.69.48A10 10 0 0 0 12 2Z"/>',
    star:'<path d="m12 3 2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2Z"/>',
    next:'<path d="M3 5v5a4 4 0 0 0 4 4h13m-6-6 6 6-6 6"/>',
    bars:'<path d="M4 20V10m8 10V4m8 16v-6" stroke-width="3.5"/>',
    down:'<path d="m7 10 5 5 5-5"/>',left:'<path d="m15 5-7 7 7 7"/>',
  };
  const icon=(el,id)=>markup(add(el,'span'),'<svg viewBox="0 0 24 24">'+icons[id]+'</svg>');
  const tint=(el,name)=>el.style.setProperty('--tone','var(--'+name+')');
  const nav=add(root,'nav');
  function pill(id,name,glyph,tone,title) {
    const btn=add(nav,'button');
    btn.id=id;
    btn.title=title;
    btn.setAttribute('aria-label',title);
    btn.type='button';
    tint(btn,tone);
    add(btn,'em');
    icon(btn,glyph);
    add(btn,'b',name);
    return btn;
  }
  const git=pill('git','GIT','branch','muted',tr('生成本地 Git 提示词','Draft a local Git prompt'));
  add(nav,'i');
  const gh=pill('github','GH','github','muted',tr('生成 GitHub 提示词','Draft a GitHub prompt'));
  const usage=pill('usage','','bars','green','');
  const btw=pill('btw','BTW','branch','sky',tr('临时侧聊 · 不带主聊历史','Temporary side chat without main chat history'));
  add(nav,'i');
  const nextButton=pill('next','','next','violet','');
  const prompts=pill('prompts','PROMPTS','star','gold',tr('快捷指令','Quick prompts'));
  icon(prompts,'down');
  const branch=add(git,'span',tr('检测中','Checking…'),'name'),repoLabel=add(gh,'span',tr('检测中','Checking…'),'name');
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
  function notify(text) {
    clearTimeout(timer);
    tip.textContent=text;
    show(tip);
    position(tip,prompts);
    timer=setTimeout(()=>hide(tip),3000);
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
      notify(tr('项目连接已变化，请重新打开','Project connection changed. Please reopen.'));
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
    btw.setAttribute('aria-expanded','true');
    show(side);
    log.scrollTop=session.scroll;
  }
  function closeSide(){
    hide(side);
    btw.setAttribute('aria-expanded','false');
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
  let nextTurn,pending;
  function renderNext() {
    nextButton.querySelector('b').textContent=pending ? tr('取消','Cancel') : tr('下一步','Next');
    nextButton.title=pending ? tr('正在生成提示词，点击取消','Generating a prompt. Click to cancel.') :
      tr('用 GPT 根据最后一条回复起草下一步 · 消耗账号额度，不自动发送',
        'Draft the next prompt from the last reply with GPT. Uses quota. Review before sending.');
    nextButton.setAttribute('aria-label',nextButton.title);
    nextButton.setAttribute('aria-busy',String(!!pending));
  }
  function stopNext() {
    if (!pending) return;
    pending.events.abort();
    pending=null;
    renderNext();
  }
  function emptyComposer() {
    const {editor,box}=current;
    return editor.isConnected && editor.isContentEditable && !editor.textContent &&
      !editor.querySelector('img,[contenteditable=false]') && !box.querySelector('[data-attachment]');
  }
  function busy() {
    return !!current.box.querySelector('button[aria-label="停止"],button[aria-label="Stop"],button[aria-label="Stop generating"]');
  }
  nextButton.onclick=e=>{
    if (!e.isTrusted || isPreview()) return;
    closeMenu();hide(tip);
    if (pending) return stopNext();
    if (!thread || conversationId(current)!==thread || !scope || !nextTurn || busy())
      return notify(tr('请等当前对话有完整回复后再试','Wait for a completed reply in this chat.'));
    if (!emptyComposer()) return notify(tr('输入框已有内容，请先处理草稿','Save or clear the current draft first.'));
    const events=new AbortController();
    pending={id:crypto.randomUUID(),scope,turn:nextTurn,language:tr('zh-CN','en'),editor:current.editor,
      events,started:Date.now(),start:true};
    for (const type of ['beforeinput','compositionstart','input']) current.editor.addEventListener(type,stopNext,{signal:events.signal});
    renderNext();
  };
  function nextPacket() {
    if (!pending) return null;
    const {id,scope,turn,language,start}=pending;
    pending.start=false;
    return {id,scope,turn,language,start};
  }
  function syncNext(local,mounted=true) {
    if (!pending) return;
    if (!mounted || local?.scope!==pending.scope || local.nextTurn!==pending.turn || current.editor!==pending.editor ||
        local.thread!==thread || conversationId(current)!==thread || !current.box.getClientRects().length ||
        !emptyComposer() || busy() || document.hidden) return stopNext();
    const reply=local.suggestion;
    if (Date.now()-pending.started>70000) {
      stopNext();
      return notify(tr('生成超时，请重试','Generation timed out. Try again.'));
    }
    if (reply?.id!==pending.id || reply.pending) return;
    stopNext();
    if (!reply.draft) return notify(tr('生成失败，请检查 Codex 登录状态和额度后重试','Generation failed. Check Codex sign-in and quota, then retry.'));
    stage(reply.draft);
  }
  function renderSideLabels() {
    sideTitle.textContent=tr('BTW · 临时侧聊','BTW · Side chat');
    exit.title=tr('关闭并清空侧聊','Close and clear side chat');
    input.placeholder=tr('问一个独立的问题…','Ask a separate question…');
    note.textContent=isPreview()?tr('仅预览，不会发送','Preview only · Sending disabled'):tr('只读 · 关闭即清空','Read only · Cleared on close');
    send.textContent=session?.pending ? tr('停止并清空','Stop and clear') : tr('发送','Send');
    if (!session) return;
    session.hint.textContent=tr('同项目目录 · 不带主聊历史 · 不进聊天列表','Same project · No main chat history · Unlisted');
    session.intro.textContent=tr('可以在这里单独提问。发送后由本机 Codex 处理，使用账号额度。追问携带最近 6 轮侧聊。','Ask Codex a separate question. Replies use your quota and up to six recent exchanges from this side chat.');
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
    btw.setAttribute('aria-expanded','true');
    show(side);
    input.focus();
  }
  btw.onclick=openSide;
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
    session.pending.textContent=reply.answer || tr('未能完成问答，请检查项目目录和 Codex 登录状态。','No answer. Check the project directory and your Codex sign-in.');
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
      btn.querySelector('span').textContent=tr('再点一次确认清空','Confirm clear');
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
    if (['HANDOFF','CLEAN'].includes(tag) && !thread) return notify(tr('请先打开需要交接的对话','Open the source chat first.'));
    stage(text,mode);
  }
  function item(parent,entry,tone,detail) {
    const [tag,label,desc]=entry;
    const btn=add(parent,'button','','item');
    tint(btn,tone);
    btn.title=desc;
    add(btn,'b',tag);
    const span=add(btn,'span',label);
    if (detail) add(span,'small',desc);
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
    for (const entry of items) item(sub,entry,tone,true);
    show(sub);
    position(sub,menu,true);
  }
  prompts.onclick=()=>{
    if (opened(menu)) return closeMenu();
    repositories.close();hide(tip);
    const data=promptsFor(thread,repo);
    menu.replaceChildren();
    add(menu,'header',tr('快捷指令','Quick prompts')).style.color='var(--gold)';
    data.pinned.forEach((entry,i)=>{
      item(menu,entry,['gold','green','sky'][i],false).onmouseenter=()=>{
        hide(sub);activeGroup?.classList.remove('selected');activeGroup=null;
      };
    });
    add(menu,'hr');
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
  const repositories=repoMenu({git,gh,branch,repoLabel,icon,add,panel,show,hide,opened,tint,position,notify,closeMenu,stage,tr,commands:promptsFor,
    getScope:()=>scope,getThread:()=>conversationId(current)===thread?thread:null});
  const dashboard=insightsPanel({root,usage,add,tr,prefs,save,version,closeMenu});
  const events=new AbortController();
  document.addEventListener('pointerdown',e=>{
    if (!e.composedPath().includes(host)) closeMenu();
  },{capture:true,signal:events.signal});
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape' && (opened(menu)||repositories.isOpen())){e.preventDefault();e.stopPropagation();closeMenu();prompts.focus();}
  },{capture:true,signal:events.signal});
  window.addEventListener('resize',closeMenu,{signal:events.signal});
  function syncLanguage() {
    const language=tr('zh-CN','en');
    if (host.lang===language) return;
    host.lang=language;
    renderNext();
    dashboard.localize();
    closeMenu();hide(tip);
    menu.replaceChildren();sub.replaceChildren();
    btw.title=tr('临时侧聊 · 不带主聊历史','Temporary side chat without main chat history');
    prompts.title=tr('快捷指令','Quick prompts');
    for (const btn of [btw,prompts]) btn.setAttribute('aria-label',btn.title);
    renderSideLabels();
    repositories.update(repo);
  }
  function mount(found,theme,data,mounted=true) {
    const id=conversationId(found);
    if (!found || thread!==id || current?.box!==found.box || current?.projectId!==found.projectId) {
      stopNext();closeMenu();parkSide();hide(tip);
      dashboard.close();
      host.remove();
    }
    current=found;thread=id;
    if (!found) return;
    syncLanguage();
    usage.hidden=isPreview();
    nextButton.hidden=isPreview();
    if (host.nextElementSibling!==found.box) found.box.before(host);
    if (host.dataset.theme!==theme) host.dataset.theme=theme;
    const matches=thread ? data?.thread===thread : found.projectId && data?.thread===null && found.projectId===data.projectId;
    const local=matches ? data : null;
    if (scope!==local?.scope) {
      if (repositories.isOpen()) {
        closeMenu();notify(tr('项目连接已变化，请重新打开','Project connection changed. Please reopen.'));
      }
      scope=local?.scope;
    }
    available=local?.available;
    nextTurn=local?.nextTurn;
    syncNext(local,mounted);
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
  return {mount,syncLanguage,takeAction,nextPacket,syncNext,parked:()=>Array.from(parked.values(),packet),
    query:dashboard.query,receive:dashboard.receive,dispose(){
      dashboard.close();clearTimeout(timer);events.abort();stopNext();closeMenu();closeSide();parked.clear();host.remove();
    }};
}
