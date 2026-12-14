export function repoMenu({git,gh,branch,repoLabel,icon,add,panel,show,hide,opened,tint,position,notify,closeMenu,stage,commands,getThread,getScope}) {
  const pop=panel('repository');
  const count=add(git,'strong'),sync=add(gh,'strong');
  icon(git,'down');icon(gh,'down');
  let repo,anchor,request,lastState;
  const close=()=>{
    hide(pop);
    if (anchor) anchor.setAttribute('aria-expanded','false');
    anchor=null;
  };
  const main=name=>/^(main|master)$/i.test(name);
  const tag=name=>main(name)?'MAIN':'BR';
  function button(parent,label,fn) {
    const btn=add(parent,'button',label);
    btn.type='button';
    btn.onclick=fn;
    return btn;
  }
  async function copy(text) {
    try {await navigator.clipboard.writeText(text);close();notify('已复制');}
    catch {notify('无法访问剪贴板');}
  }
  const send=(event,kind,target)=>{
    if (!event.isTrusted || request || !repo?.git || !getThread()) return;
    request={thread:getThread(),scope:getScope(),key:repo.key,from:repo.branch,kind,target};
    if(kind!=='refresh')close();
    else notify('正在刷新…');
  };
  function render() {
    const saved=pop.querySelector('input')?.value;
    pop.replaceChildren();
    const head=add(pop,'header');
    if (anchor===git) {
      tint(pop,'muted');
      add(head,'span',repo.name+' · 切换分支');
      button(head,'复制',()=>copy(repo.branch));
      button(head,'刷新',e=>send(e,'refresh'));
      const list=add(pop,'div','','refs');
      for (const {ref,busy} of repo.branches) {
        const current=ref===repo.branch;
        const btn=button(list,'',e=>current ? close() : send(e,'switch',ref));
        btn.disabled=busy;
        tint(btn,current?'gold':'muted');
        btn.title=busy?'已被其他工作树使用':ref;
        if (current) btn.className='selected';
        tint(add(btn,'em'),main(ref)?'green':'orange');
        add(btn,'span',ref);
        tint(add(btn,'b',busy?'WT':tag(ref)),main(ref)?'green':'muted');
        add(btn,'strong',current?'✓':'');
      }
      add(pop,'hr');
      const foot=add(pop,'footer'),input=add(foot,'input');
      input.type='text';
      input.maxLength=255;
      input.placeholder='新建分支名 (如 feat/ui)…';
      input.value=saved||'';
      button(foot,'新建',e=>send(e,'create',input.value.trim()));
      input.onkeydown=e=>{
        e.stopPropagation();
        if (e.key==='Enter' && !e.isComposing) {e.preventDefault();send(e,'create',input.value.trim());}
      };
      const selected=list.querySelector('.selected');
      if (selected) list.scrollTop=Math.max(0,selected.offsetTop-list.offsetTop);
    } else {
      tint(pop,'violet');
      const url='https://github.com/'+repo.github;
      add(head,'span',repo.github);
      const s=repo.sync;
      add(head,'b',!s?'未设上游':!s.ahead&&!s.behind?'已同步':[s.ahead?'↑'+s.ahead:'',s.behind?'↓'+s.behind:''].filter(Boolean).join(' ')).title='按本地上游跟踪记录对比';
      const row=(label,mark,fn)=>{const b=button(pop,label,fn);add(b,'small',mark);return b;};
      row('在浏览器打开 GitHub 仓库','↗',e=>{
        if (!e.isTrusted) return;
        window.open(url,'_blank','noopener,noreferrer');close();
      });
      row('复制仓库链接','⌘C',()=>copy(url));
      row('生成提交并推送提示词','✦',()=>{close();stage(commands(getThread(),repo).github);}).className='selected';
      if (!main(repo.branch) && repo.branch!=='HEAD') row('生成创建 PR 提示词','↗',()=>{
        close();stage('请核对当前项目和目标 GitHub 仓库，检查本分支改动与测试结果，拟定 PR 标题和摘要，确认目标分支和发布范围后推送并创建 PR。');
      });
    }
    position(pop,anchor);
  }
  function toggle(btn) {
    const wasOpen=anchor===btn && opened(pop);
    closeMenu();
    if(wasOpen) return;
    if(btn===git ? !repo?.git : !repo?.github) return stage(commands(getThread(),repo)[btn.id]);
    anchor=btn;
    btn.setAttribute('aria-expanded','true');
    show(pop);
    render();
  }
  git.onclick=()=>toggle(git);
  gh.onclick=()=>toggle(gh);
  function update(next,notice) {
    const state=JSON.stringify(next)||'unknown';
    if (lastState!==state) {
      lastState=state;
      repo=next;
      git.querySelector('b').textContent=repo?.git?tag(repo.branch):repo?'NO GIT':'GIT';
      gh.querySelector('b').textContent=repo?.github || !repo?'GH':'NO GH';
      branch.textContent=repo ? repo.branch || '无 Git' : '未识别';
      repoLabel.textContent=repo ? repo.github || '无 GitHub' : '未识别';
      tint(git,repo?.git?(main(repo.branch)?'green':'orange'):'muted');
      tint(gh,repo?.github?'violet':'muted');
      git.classList.toggle('linked',!!repo?.git);
      gh.classList.toggle('linked',!!repo?.github);
      count.textContent=repo?.dirty>0?'·'+repo.dirty:'';
      sync.textContent=repo?.sync?String(repo.sync.files):'';
      git.title=repo?.git ? repo.branch+' · 未提交改动 '+(repo.dirty??'未知')+' · 切换分支':'生成本地 Git 提示词';
      gh.title=repo?.github ? repo.github+' · '+(repo.sync?'本地提交与上游跟踪分支相差 '+repo.sync.files+' 个文件':'未设上游或无法比较'):'生成 GitHub 提示词';
      for (const btn of [git,gh]) btn.setAttribute('aria-label',btn.title);
      if (anchor && (!repo?.git || (anchor===gh && !repo.github))) close();
      if (anchor) render();
    }
    if (notice) notify(notice);
    if (anchor) position(pop,anchor);
  }
  return {close,update,isOpen:()=>opened(pop),take(){const action=request;request=null;return action;}};
}
