export function repoMenu({git,gh,branch,repoLabel,icon,add,panel,show,hide,opened,tint,position,notify,closeMenu,stage,commands,getThread,getScope,tr=zh=>zh}) {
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
    try {await navigator.clipboard.writeText(text);close();notify(tr('已复制','Copied'));}
    catch {notify(tr('无法访问剪贴板','Clipboard unavailable'));}
  }
  const send=(event,kind,target)=>{
    if (!event.isTrusted || request || !repo?.git || !getThread()) return;
    request={thread:getThread(),scope:getScope(),key:repo.key,from:repo.branch,kind,target};
    if(kind!=='refresh')close();
    else notify(tr('正在刷新…','Refreshing…'));
  };
  function render() {
    const saved=pop.querySelector('input')?.value;
    pop.replaceChildren();
    const head=add(pop,'header');
    if (anchor===git) {
      const editable=!!getThread();
      tint(pop,'muted');
      add(head,'span',editable ? tr(repo.name+' · 切换分支','Switch branch') : tr('本地分支 · 只读','Local branches · Read only')).title=repo.name;
      button(head,tr('复制','Copy'),()=>copy(repo.branch));
      if (editable) button(head,tr('刷新','Refresh'),e=>send(e,'refresh'));
      const list=add(pop,'div','','refs');
      for (const {ref,busy} of repo.branches) {
        const current=ref===repo.branch;
        const btn=button(list,'',e=>current ? close() : send(e,'switch',ref));
        btn.disabled=busy || !editable;
        tint(btn,current?'gold':'muted');
        btn.title=busy?tr('已被其他工作树使用','In use by another worktree'):ref;
        if (current) btn.className='selected';
        tint(add(btn,'em'),main(ref)?'green':'orange');
        add(btn,'span',ref);
        tint(add(btn,'b',busy?'WT':tag(ref)),main(ref)?'green':'muted');
        add(btn,'strong',current?'✓':'');
      }
      if (!editable) return position(pop,anchor);
      add(pop,'hr');
      const foot=add(pop,'footer'),input=add(foot,'input');
      input.type='text';
      input.maxLength=255;
      input.placeholder=tr('新建分支名 (如 feat/ui)…','New branch (e.g. feat/ui)…');
      input.value=saved||'';
      button(foot,tr('新建','Create'),e=>send(e,'create',input.value.trim()));
      input.onkeydown=e=>{
        e.stopPropagation();
        if (e.key==='Enter' && !e.isComposing) {e.preventDefault();send(e,'create',input.value.trim());}
      };
      const selected=list.querySelector('.selected');
      if (selected) list.scrollTop=Math.max(0,selected.offsetTop-list.offsetTop);
    } else {
      tint(pop,'violet');
      const url='https://github.com/'+repo.github;
      add(head,'span',repo.github).title=repo.github;
      const s=repo.sync;
      add(head,'b',!s?tr('未设上游','No upstream'):!s.ahead&&!s.behind?tr('已同步','In sync'):[s.ahead?'↑'+s.ahead:'',s.behind?'↓'+s.behind:''].filter(Boolean).join(' ')).title=tr('按本地上游跟踪记录对比','Compared with the local upstream tracking ref');
      const row=(label,mark,fn)=>{const b=button(pop,label,fn);add(b,'small',mark);return b;};
      row(tr('在浏览器打开 GitHub 仓库','Open on GitHub'),'↗',e=>{
        if (!e.isTrusted) return;
        window.open(url,'_blank','noopener,noreferrer');close();
      });
      row(tr('复制仓库链接','Copy repository link'),'⌘C',()=>copy(url));
      row(tr('生成提交并推送提示词','Draft commit and push prompt'),'✦',()=>{close();stage(commands(getThread(),repo).github);}).className='selected';
      if (!main(repo.branch) && repo.branch!=='HEAD') row(tr('生成创建 PR 提示词','Draft pull request prompt'),'↗',()=>{
        close();stage(tr('请核对当前项目和目标 GitHub 仓库，检查本分支改动与测试结果，拟定 PR 标题和摘要，确认目标分支和发布范围后推送并创建 PR。','Verify the project and GitHub repository. Review branch changes and tests, then draft a PR title and summary. Confirm the base branch and scope before pushing and opening the PR.'));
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
  function update(next,notice,checking=false) {
    const editable=!!getThread();
    const state=tr('zh','en')+editable+checking+JSON.stringify(next);
    if (lastState!==state) {
      lastState=state;
      repo=next;
      git.querySelector('b').textContent=repo?.git?tag(repo.branch):repo?'NO GIT':'GIT';
      gh.querySelector('b').textContent=repo?.github || !repo?'GH':'NO GH';
      const empty=checking ? tr('检测中','Checking…') : tr('未识别','Unknown');
      git.disabled=gh.disabled=checking;
      branch.textContent=repo ? repo.branch || tr('无 Git','No Git') : empty;
      repoLabel.textContent=repo ? repo.github || tr('无 GitHub','No GitHub') : empty;
      tint(git,repo?.git?(main(repo.branch)?'green':'orange'):'muted');
      tint(gh,repo?.github?'violet':'muted');
      git.classList.toggle('linked',!!repo?.git);
      gh.classList.toggle('linked',!!repo?.github);
      count.textContent=repo?.dirty>0?'·'+repo.dirty:'';
      sync.textContent=repo?.sync?String(repo.sync.files):'';
      const action=editable?tr(' · 切换分支',' · Switch branch'):tr(' · 只读',' · Read only');
      git.title=repo?.git ? repo.branch+tr(' · 未提交改动 ',' · Changed files: ')+(repo.dirty??tr('未知','unknown'))+action:tr('生成本地 Git 提示词','Draft a local Git prompt');
      gh.title=repo?.github ? repo.github+' · '+(repo.sync?tr('本地提交与上游跟踪分支相差 ','Files differing from upstream: ')+repo.sync.files+tr(' 个文件',''):tr('未设上游或无法比较','Upstream comparison unavailable')):tr('生成 GitHub 提示词','Draft a GitHub prompt');
      for (const btn of [git,gh]) {
        if (checking) btn.title=empty;
        btn.setAttribute('aria-label',btn.title);
      }
      if (anchor && (!repo?.git || (anchor===gh && !repo.github))) close();
      if (anchor) render();
    }
    if (notice) notify(notice);
    if (anchor) position(pop,anchor);
  }
  return {close,update,isOpen:()=>opened(pop),take(){const action=request;request=null;return action;}};
}
