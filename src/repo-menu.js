export function repoMenu({git,branch,icon,add,panel,show,hide,opened,tint,position,notify,closeMenu,stage,commands,getThread,getScope,tr=zh=>zh}) {
  const pop=panel('repository');
  const count=add(git,'strong');
  icon(git,'down');
  let repo,request,lastState;
  const close=()=>{
    hide(pop);
    pop.replaceChildren();
    git.setAttribute('aria-expanded','false');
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
    const row=(label,mark,fn)=>{const b=button(pop,label,fn);add(b,'small',mark);return b;};
    const draft=kind=>{close();stage(commands(getThread(),repo)[kind]);};
    const head=add(pop,'header');
    icon(head,'branch');
    tint(pop,'muted');
    if (repo?.git) {
      const editable=!!getThread();
      add(head,'span',editable ? tr('本地分支','Local branches') : tr('本地分支 · 只读','Local branches · Read only')).title=repo.name||repo.branch;
      button(head,tr('复制分支','Copy branch'),()=>copy(repo.branch));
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
      if (editable) {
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
      }
      const selected=list.querySelector('.selected');
      if (selected) list.scrollTop=Math.max(0,selected.offsetTop-list.offsetTop);
      add(pop,'small',tr('未提交文件 ','Changed files ')+(repo.dirty??'—'),'summary');
    } else {
      add(head,'span','Git');
      row(tr('生成本地 Git 提示词','Draft a local Git prompt'),'✦',()=>draft('git'));
    }
    const remote=add(pop,'header');
    icon(remote,'github');
    if (repo?.github) {
      const url='https://github.com/'+repo.github;
      add(remote,'span',repo.github).title=repo.github;
      const s=repo.sync;
      add(remote,'b',!s?tr('未设上游','No upstream'):!s.ahead&&!s.behind?tr('已同步','In sync'):[s.ahead?'↑'+s.ahead:'',s.behind?'↓'+s.behind:''].filter(Boolean).join(' ')).title=tr('按本地上游跟踪记录对比','Compared with the local upstream tracking ref');
      add(pop,'small',s ? tr('与上游相差的文件 ','Files differing from upstream ')+s.files : tr('无法比较上游','Upstream comparison unavailable'),'summary');
      row(tr('在浏览器打开 GitHub 仓库','Open on GitHub'),'↗',e=>{
        if (!e.isTrusted) return;
        window.open(url,'_blank','noopener,noreferrer');close();
      });
      row(tr('复制仓库链接','Copy repository link'),'⧉',()=>copy(url));
      row(tr('生成提交并推送提示词','Draft commit and push prompt'),'✦',()=>draft('github'));
      if (!main(repo.branch) && repo.branch!=='HEAD') row(tr('生成创建 PR 提示词','Draft pull request prompt'),'↗',()=>{
        close();stage(tr('请核对当前项目和目标 GitHub 仓库，检查本分支改动与测试结果，拟定 PR 标题和摘要，确认目标分支和发布范围后推送并创建 PR。','Verify the project and GitHub repository. Review branch changes and tests, then draft a PR title and summary. Confirm the base branch and scope before pushing and opening the PR.'));
      });
    } else {
      add(remote,'span','GitHub');
      row(tr('生成关联 GitHub 的提示词','Draft a GitHub setup prompt'),'✦',()=>draft('github'));
    }
    position(pop,git);
  }
  git.onclick=()=>{
    const wasOpen=opened(pop);
    closeMenu();
    if (wasOpen) return;
    git.setAttribute('aria-expanded','true');
    show(pop);
    render();
  };
  function update(next,notice,checking=false) {
    const editable=!!getThread();
    const state=tr('zh','en')+editable+checking+JSON.stringify(next);
    if (lastState!==state) {
      lastState=state;
      repo=next;
      git.querySelector('b').textContent=tr('代码','Code');
      git.disabled=checking;
      branch.textContent=repo?.branch || '';
      count.textContent=repo?.dirty>0 ? String(repo.dirty) : '';
      const details=[tr('代码 · Git 和 GitHub','Code · Git and GitHub')];
      if (checking) details.push(tr('检测中…','Checking…'));
      if (repo?.git) details.push(repo.branch,tr('未提交文件 ','Changed files ')+(repo.dirty??'—'));
      if (repo?.github) details.push(repo.github);
      if (repo?.sync) details.push(tr('与上游相差的文件 ','Files differing from upstream ')+repo.sync.files);
      git.title=details.join(' · ');
      git.setAttribute('aria-label',git.title);
      if (opened(pop)) checking ? close() : render();
    }
    if (notice) notify(notice);
    if (opened(pop)) position(pop,git);
  }
  return {close,update,isOpen:()=>opened(pop),take(){const action=request;request=null;return action;}};
}
