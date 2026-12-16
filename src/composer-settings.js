// Shared by the preference store and the injected renderer. Keep the four
// status chips independent so existing layouts still load without migration.
export const quickIds = ['git', 'usage', 'update', 'next', 'optimize', 'prompts'];
export const extraColors = [...quickIds, 'weekly'];

export function quickSettings({mk, t, buildColorList, settings, save, refresh, activeScheme}) {
  const {quickOrder, quickHidden} = settings;
  const section = mk('section', 'settings-section quick-settings');
  section.append(mk('div', 'settings-sec-head', t('quickHeading')));
  const dark = activeScheme === 'dark';
  const muted = dark ? '#a1a8b8' : '#586175', violet = dark ? '#989ffb' : '#5759b4';
  const list = buildColorList(quickOrder.map(id => [id, 'quick_' + id, (id === 'next' || id === 'optimize') ? violet : muted]));
  section.append(list);
  let dragging;
  function change(patch, id, selector = '.bar-switch') {
    const root = section.getRootNode();
    save(patch);
    refresh();
    const row = root.querySelector('[data-bar-color-row="' + id + '"]');
    (row.querySelector(selector + ':enabled') || row.querySelector('.bar-switch')).focus({preventScroll:true});
  }
  function move(id, index, selector) {
    const order = quickOrder.filter(key => key !== id);
    order.splice(index, 0, id);
    change({quickOrder:order}, id, selector);
  }
  for (const [index, row] of Array.from(list.children).entries()) {
    const id = quickOrder[index], name = t('quick_' + id);
    const visible = !quickHidden.includes(id);
    const handle = mk('span','bar-drag-handle','⋮⋮');
    handle.setAttribute('aria-hidden','true');
    row.prepend(handle);
    row.draggable = true;
    row.addEventListener('dragstart', event => {
      dragging = id;
      event.dataTransfer?.setData('text/plain', id);
    });
    row.addEventListener('dragend', () => { dragging = null; });
    row.addEventListener('dragover', event => { if (dragging) event.preventDefault(); });
    row.addEventListener('drop', event => {
      event.preventDefault();
      if (dragging && dragging !== id) move(dragging, index);
    });
    const moves = mk('span','bar-move-btns');
    for (const delta of [-1, 1]) {
      const button = mk('button','bar-move-btn',delta < 0 ? '↑' : '↓');
      button.type = 'button';
      button.disabled = !quickOrder[index + delta];
      button.setAttribute('aria-label', name + ' · ' + t(delta < 0 ? 'barMoveUp' : 'barMoveDown'));
      button.onclick = () => move(id, index + delta, delta < 0 ? '.bar-move-btn:first-child' : '.bar-move-btn:last-child');
      moves.append(button);
    }
    const toggle = mk('button','bar-switch');
    toggle.type = 'button';
    toggle.setAttribute('role','switch');
    toggle.setAttribute('aria-label',name);
    toggle.setAttribute('aria-checked',String(visible));
    toggle.onclick = () => change({quickHidden:visible ? [...quickHidden, id] : quickHidden.filter(key => key !== id)}, id);
    row.append(moves, toggle);
  }
  return section;
}
