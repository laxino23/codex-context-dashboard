// Runs inside the desktop renderer. Keep the original in the native editor
// until the user has seen the suggestion and explicitly accepts it.
export function promptEditor({button,undo,panel,add,tr,show,hide,opened,position,notify,closeMenu,
  current,identity,editorView,promptIssue,isPreview,signal}) {
  const card=panel('rewrite','');
  card.setAttribute('role','dialog');
  const title=add(card,'header');
  const note=add(card,'div');
  note.setAttribute('role','status');
  const preview=add(card,'div','','rewrite-text');
  preview.tabIndex=0;
  const footer=add(card,'footer');
  const cancel=add(footer,'button'),accept=add(footer,'button');
  cancel.type=accept.type='button';
  let job,previous;

  function render() {
    const pending=!!job?.pending;
    const name=tr('优化提示词','Optimize prompt');
    undo.title=tr('撤销优化，恢复原文','Undo optimization and restore the original');
    undo.setAttribute('aria-label',undo.title);
    button.parentElement.setAttribute('aria-label',name);
    title.textContent=name;
    card.setAttribute('aria-label',name);
    button.querySelector('b').textContent=pending ? tr('取消','Cancel') : name;
    button.title=pending ? tr('取消优化','Cancel optimization') :
      tr('细化目标、限制和安全要求，预览后再替换原文','Clarify the goal, constraints and safeguards. Review before replacing.');
    button.setAttribute('aria-label',pending ? button.title : name);
    button.setAttribute('aria-busy',String(pending));
    button.setAttribute('aria-expanded',String(!!job));
    if (!job) return;
    note.textContent=pending ? tr('正在优化，原文仍保留在输入框里。','Optimizing your prompt. The original is still in the composer.') :
      job.draft ? tr('请核对原意、限制和权限。替换后仍可编辑。','Check the intent, constraints and permissions. You can edit after replacing.') :
      tr('使用 GPT-6.3 Astra（轻度推理）优化草稿，会消耗额度。请先移除敏感信息。不会自动发送到对话。','Rewrite with GPT-6.3 Astra (low reasoning). This uses quota. Remove sensitive information first. Nothing is posted to the chat.');
    preview.textContent=job.preview || '';
    preview.hidden=!job.draft;
    cancel.textContent=job.draft ? tr('保留原文','Keep original') : tr('取消','Cancel');
    accept.hidden=pending;
    accept.textContent=job.draft ? tr('替换原文','Replace draft') : tr('生成预览','Generate preview');
    show(card);
    position(card,button);
  }
  function close() {
    if (!job) return;
    job=null;
    hide(card);
    preview.textContent='';
    render();
  }
  function forget() {
    previous=null;
    undo.disabled=true;
  }
  function reset() {
    close();
    forget();
  }
  // File chips stay local. The model only sees their position in the draft.
  const chip=/⟦file:(\d+)⟧/g;
  function read(files=[]) {
    const {box,editor}=current();
    if (!editor.isConnected || !editor.isContentEditable || !editor.getClientRects().length ||
        box.querySelector('[data-attachment]') ||
        editor.querySelector('[data-cumberbatch],[data-dictation-transcript],video,audio')) return;
    const view=editorView(editor);
    if (!view) {
      if (editor.querySelector('[contenteditable=false],:not(p,div,br,span[data-prompt-literal-paste])')) return;
      return editor.innerText;
    }
    if (!view.editable || view.composing) return;
    // Codex marks pasted plain text, even when it has no visible formatting.
    // Keep the original document for undo, including its paste metadata.
    const lines=[];
    const doc=view.state.doc;
    for (let i=0;i<doc.childCount;i++) {
      const block=doc.child(i);
      if (block.type.name!=='paragraph') return;
      let line='';
      for (let j=0;j<block.childCount;j++) {
        const node=block.child(j);
        if (node.isText && node.marks.every(mark=>['literalPaste','startend'].includes(mark.type.name))) line+=node.text;
        else if (node.type.name==='hard_break') line+='\n';
        else if (node.type.name==='atMention') line+='⟦file:'+files.push(node)+'⟧';
        else return;
      }
      lines.push(line);
    }
    const text=lines.join('\n');
    if (files.length && text.match(chip)?.length!==files.length) return;
    return text;
  }
  function paragraph(schema,line,files) {
    if (!files.length) return schema.nodes.paragraph.create(null,line ? schema.text(line) : null);
    const content=[];
    let start=0;
    for (const match of line.matchAll(chip)) {
      if (match.index>start) content.push(schema.text(line.slice(start,match.index)));
      content.push(files[Number(match[1])-1]);
      start=match.index+match[0].length;
    }
    if (start<line.length) content.push(schema.text(line.slice(start)));
    return schema.nodes.paragraph.create(null,content);
  }
  function unchanged(snapshot) {
    const found=current();
    if (!snapshot || !found || found.editor!==snapshot.editor || found.box!==snapshot.box || button.hidden || isPreview()) return false;
    const {thread,projectId}=identity(found.box);
    return thread===snapshot.thread && projectId===snapshot.projectId &&
      editorView(found.editor)?.state.doc===snapshot.doc && read()===snapshot.source;
  }
  // One native transaction preserves hard breaks and empty paragraphs on undo.
  function replace(snapshot,text,originalDoc) {
    const {editor}=snapshot;
    const view=editorView(editor);
    if (!unchanged(snapshot)) return false;
    if (!view) {
      editor.focus();
      if (!unchanged(snapshot)) return false;
    }
    if (view) {
      const {schema,doc,tr:transaction}=view.state;
      const target=originalDoc || schema.topNodeType.create(null,text.split('\n').map(line=>
        paragraph(schema,line,snapshot.files)));
      transaction.replaceWith(0,doc.content.size,target.content);
      if (!transaction.doc.eq(target)) return false;
      view.dispatch(transaction);
      view.focus();
      return view.state.doc.eq(target);
    }
    // Generic contenteditable fallback. Chrome's insertText creates an extra
    // line break for each empty paragraph when reading back innerText.
    const fragment=document.createDocumentFragment();
    for (const [index,line] of text.split('\n').entries()) {
      if (index) fragment.append(document.createElement('br'));
      fragment.append(line);
    }
    editor.replaceChildren(fragment);
    window.getSelection()?.collapse(editor,editor.childNodes.length);
    editor.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertReplacementText',data:text}));
    return editor.innerText===text;
  }
  function apply(snapshot,text,originalDoc) {
    reset();
    try {
      if (replace(snapshot,text,originalDoc)) return true;
    } catch { /* Leave an incompatible editor alone. */ }
    notify(tr('输入框已变化或无法编辑，请检查草稿。','Composer changed or unavailable. Check the draft.'),button);
    return false;
  }
  undo.onclick=e=>{
    if (!e.isTrusted || !previous) return;
    apply(previous,previous.original,previous.originalDoc);
  };
  button.onclick=e=>{
    if (!e.isTrusted || button.hidden || !current() || isPreview()) return;
    if (job) return close();
    closeMenu();
    const files=[];
    const source=read(files);
    if (source===undefined) return notify(tr('请先移除附件、非文件引用或富文本格式。','Remove attachments, non-file references or rich formatting first.'),button);
    const issue=promptIssue(source);
    if (issue) return notify({
      empty:tr('请先在输入框里写下需求。','Write a draft in the composer first.'),
      length:tr('请将草稿缩短到 12,000 字符以内。','Shorten the draft to 12,000 characters or fewer.'),
      secret:tr('检测到疑似密钥，请先替换为占位符。','Replace possible credentials with placeholders first.'),
      command:tr('请移除开头的命令或隐藏控制字符。','Remove leading commands or hidden control characters.'),
    }[issue],button);
    const {box,editor}=current();
    const {thread,projectId}=identity(box);
    job={box,editor,thread,projectId,source,files,doc:editorView(editor)?.state.doc};
    render();
    accept.focus({preventScroll:true});
  };
  cancel.onclick=()=>{close();button.focus({preventScroll:true});};
  accept.onclick=e=>{
    if (!e.isTrusted || !job || job.pending) return;
    if (!unchanged(job)) return close();
    if (!job.draft) {
      job.pending=true;
      job.id=crypto.randomUUID();
      render();
      cancel.focus({preventScroll:true});
      return;
    }
    const {editor,box,thread,projectId,source,doc,draft}=job;
    if (apply(job,draft)) {
      const applied=read();
      if (applied!==undefined) {
        previous={editor,box,thread,projectId,source:applied,doc:editorView(editor)?.state.doc,original:source,originalDoc:doc};
        undo.disabled=false;
      }
    }
  };
  for (const event of ['beforeinput','input','compositionstart']) document.addEventListener(event,e=>{
    if (job?.editor.contains(e.target) || previous?.editor.contains(e.target)) reset();
  },{capture:true,signal});
  document.addEventListener('keydown',e=>{
    if (job && e.key==='Escape') {
      e.preventDefault();e.stopPropagation();
      cancel.onclick();
    }
  },{capture:true,signal});
  document.addEventListener('pointerdown',e=>{
    if (job && !e.composedPath().includes(card) && !e.composedPath().includes(button)) close();
  },{capture:true,signal});
  return {reset,render,active:()=>!!job || !!previous,
    packet(mounted) {
      if (previous && !unchanged(previous)) forget();
      if (!job) return;
      if (!unchanged(job) || (!mounted && job.sent)) return close();
      if (!mounted) return;
      if (opened(card)) position(card,button);
      if (!job.pending) return;
      if (job.sent) return {id:job.id};
      job.sent=true;
      return {id:job.id,source:job.source};
    },
    receive(reply) {
      if (!job?.pending || job.id!==reply?.id || reply.pending) return;
      if (!unchanged(job)) return close();
      const tokens=typeof reply.draft==='string' ? reply.draft.match(chip) || [] : [];
      const mismatched=job.files.length && (tokens.length!==job.files.length ||
        tokens.some((token,i)=>token!=='⟦file:'+(i+1)+'⟧'));
      if (promptIssue(reply.draft,20000) || mismatched) {
        close();
        return notify(tr('未能生成有效预览，已保留原文。请重试。','No valid preview. Original kept. Please try again.'),button);
      }
      job.pending=false;
      job.draft=reply.draft;
      job.preview=job.files.length ? reply.draft.replace(chip,(_,index)=>{
        const {path,label,fsPath}=job.files[Number(index)-1].attrs;
        return '@'+(path || fsPath || label);
      }) : reply.draft;
      render();
    },
  };
}
