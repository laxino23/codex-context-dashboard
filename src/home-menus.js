// Radix portals live outside the composer. Follow the trigger's controls
// relationship so a different menu or project search never inherits our UI.
export function homeMenus(host,tr) {
  let footer, language, theme;
  const panels=new Set();
  const observer=new MutationObserver(refresh);
  const options={subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['aria-expanded','aria-controls','placeholder']};
  const palette=['bg','fg','muted','line'];
  const translations=[
    ['此计算机','This computer'],['云端','Cloud'],['默认环境','Default environment'],
    ['新建项目','New project'],['新建远程项目','New remote project'],
    ['不在项目中工作',"Don't work in a project"],['创建环境','Create environment'],
    ['管理环境','Manage environments'],['更多','More'],['未找到项目','No projects found'],
    ['搜索环境','Search environments'],['搜索项目','Search projects'],['工作位置','Work in'],
    ['搜索位置','Search locations'],['没有匹配的计算机','No matching computers']
  ];
  function translate(text) {
    const pair=translations.find(row=>row.includes(text));
    return pair ? tr(...pair) : text;
  }
  function reset(panel) {
    panel.removeAttribute('data-codex-picker');
    for (const el of panel.querySelectorAll('[data-codex-caption]')) el.removeAttribute('data-codex-caption');
    for (const el of panel.querySelectorAll('[data-codex-placeholder]')) {
      if (el.placeholder===el.dataset.codexTranslated) el.placeholder=el.dataset.codexPlaceholder;
      delete el.dataset.codexPlaceholder;
      delete el.dataset.codexTranslated;
    }
    for (const key of palette) panel.style.removeProperty('--picker-'+key);
  }
  function decorate(panel,kind) {
    if (!panels.has(panel)) {
      panel.dataset.codexPicker=kind;
      const style=getComputedStyle(host);
      for (const key of palette)
        panel.style.setProperty('--picker-'+key,style.getPropertyValue('--'+key));
      panels.add(panel);
    }
    for (const input of panel.querySelectorAll('input[placeholder]')) {
      const original=input.placeholder===input.dataset.codexTranslated ? input.dataset.codexPlaceholder : input.placeholder;
      const label=translate(original);
      if (label!==input.placeholder) {
        input.dataset.codexPlaceholder=original;
        input.dataset.codexTranslated=label;
        input.placeholder=label;
      }
    }
    // Project rows contain arbitrary names and paths. Only the command
    // section below the project list is eligible for translated captions.
    const selector=kind==='project'
      ? '[cmdk-list-sizer] > div:has(> button) .truncate, [cmdk-empty]'
      : '[data-menu-row-content] span, [role=menuitem] > span';
    for (const el of panel.querySelectorAll(selector)) {
      if (el.childElementCount) continue;
      const text=el.textContent.trim(), label=translate(text);
      if (label===text) el.removeAttribute('data-codex-caption');
      else if (el.dataset.codexCaption!==label) el.dataset.codexCaption=label;
    }
  }
  function refresh() {
    observer.disconnect();
    const open=new Map();
    function follow(button,kind) {
      const panel=document.getElementById(button.getAttribute('aria-controls'));
      if (!panel?.matches('[role=menu],[role=dialog]') || open.has(panel)) return;
      open.set(panel,kind);
      for (const child of panel.querySelectorAll('[aria-haspopup=menu][aria-expanded=true][aria-controls]'))
        follow(child,'submenu');
    }
    for (const button of footer?.querySelectorAll('[data-composer-utility-bar-scroll-area] button[aria-expanded=true][aria-controls]') || []) {
      if (button.dataset.composerNavigationTarget==='workspace-project') follow(button,'project');
      else if (/^(位置|Location)$/i.test(button.getAttribute('aria-label'))) follow(button,'location');
    }
    for (const panel of panels) {
      if (open.has(panel)) continue;
      reset(panel);
      panels.delete(panel);
    }
    if (footer) observer.observe(footer,options);
    for (const [panel,kind] of open) {
      decorate(panel,kind);
      observer.observe(panel,options);
    }
  }
  return next=>{
    if (footer!==next || language!==host.lang || theme!==host.dataset.theme) {
      observer.disconnect();
      for (const panel of panels) reset(panel);
      panels.clear();
      footer=next;
      language=host.lang;
      theme=host.dataset.theme;
    }
    // The portal can mount one frame after aria-expanded changes.
    if (footer) refresh();
  };
}
