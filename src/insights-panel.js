// Serialized into the composer. Only render numeric telemetry and plain text.
export function insightsPanel({root,usage,add,tr,prefs,save,version,closeMenu,isDot}) {
  const dialog = add(root,'dialog');
  dialog.id='insights';
  dialog.setAttribute('aria-labelledby','insights-title');
  const keys=['overview','sessions','requests','models','health'];
  const titles=()=>[tr('概览','Overview'),tr('对话','Chats'),tr('请求','Requests'),tr('模型','Models'),tr('诊断','Diagnostics')];
  const name=key=>titles()[keys.indexOf(key)];
  let checkUpdate=false;
  let active='overview', layout=prefs.usageLayout || 'tabs', range='week', session=null;
  const expanded=new Set(prefs.usageExpanded || ['overview','models']);
  let pages={}, seq=0, lastQuery=0, timer, data, signature, jump;
  const header=add(dialog,'div','','heading');
  const title=add(header,'h2');
  title.id='insights-title';
  const button=(parent,label,handler,cls='')=>{
    const el=add(parent,'button',label,cls);
    el.type='button';
    el.onclick=handler;
    return el;
  };
  const rangePicker=add(header,'select');
  const toggle=button(header,'',()=>{
    layout=layout==='tabs'?'scroll':'tabs';
    if (layout==='scroll') expanded.add(active);
    persist();
    paint();
    request();
  },'layout');
  const exit=button(header,'×',close,'dismiss');
  const tabs=add(dialog,'div','','tabs');
  const body=add(dialog,'div','','sections');
  const foot=add(dialog,'div','','foot');
  const scope=add(foot,'span');
  const status=add(foot,'span');
  status.setAttribute('role','status');
  const refresh=button(foot,'',()=>request(),'recheck');
  function persist(){
    void save({usageLayout:layout,usageExpanded:[...expanded]});
  }
  function localize() {
    usage.title=isDot?.() ? tr('本机 Codex 用量与诊断','Local Codex usage and diagnostics') : tr('用量与诊断','Usage and diagnostics');
    usage.setAttribute('aria-label',usage.title);
    usage.querySelector('b').textContent=tr('用量','Usage');
    title.textContent=usage.title;
    exit.setAttribute('aria-label',tr('关闭','Close'));
    toggle.title=tr('在标签页和滚动视图之间切换','Switch between tabs and scrolling');
    rangePicker.setAttribute('aria-label',tr('统计范围','Date range'));
    rangePicker.replaceChildren();
    for (const [key,text] of [['today',tr('今天','Today')],['week',tr('近 7 天','Last 7 days')],
      ['month',tr('本月','This month')],['all',tr('全部时间','All time')]]) {
      add(rangePicker,'option',text).value=key;
    }
    rangePicker.value=range;
    scope.textContent=tr('本机 · 所有账号的未归档对话','Local · Unarchived chats across accounts')+' · UTC+8';
    refresh.textContent=tr('重新检查','Check now');
    if(dialog.open){paint();request();}
  }
  function close() {
    clearTimeout(timer);
    if(dialog.open) dialog.close();
    body.replaceChildren();
    session=data=signature=jump=null;
    pages={};
  }
  dialog.oncancel=e=>{e.preventDefault();close();};
  dialog.onkeydown=e=>{
    e.stopPropagation();
    if(e.key==='Escape'){e.preventDefault();close();}
  };
  usage.onclick=()=>{
    closeMenu();
    active='overview';
    dialog.showModal();
    body.scrollTop=0;
    paint();
    request();
  };
  rangePicker.onchange=()=>{
    range=rangePicker.value;
    pages={};
    data=null;
    paint();request();
  };
  function select(key) {
    active=key;
    if(layout==='scroll') {
      expanded.add(key);
      persist();
    }
    jump=key;
    paint();request();
  }
  function request() {
    seq++;
    lastQuery=0;
    signature=null;
    status.textContent=tr('检查中…','Checking…');
    clearTimeout(timer);
    timer=setTimeout(disconnected,6500);
  }
  function disconnected(){
    status.textContent=tr('连接中断，请运行独立诊断','Connection lost. Run the standalone check.');
    body.replaceChildren();
    data=signature=null;
    add(body,'p',tr('请检查后台服务，或从 Dock 启动器重新连接。','Check the service or reconnect using the Dock launcher.'),'empty');
  }
  function query() {
    if (!dialog.open || Date.now()-lastQuery<(data?.update?.phase==='checking' ? 2000 : 10000)) return;
    lastQuery=Date.now();
    const check=checkUpdate;
    checkUpdate=false;
    return {seq,range,session,checkUpdate:check,...pages,sections:layout==='scroll'?[...expanded]:[active]};
  }
  const qty=n=>n==null?'—':n.toLocaleString('en-US');
  const compact=n=>n>=1000000000?(n/1e9).toFixed(2)+'B':n>=1000000?(n/1e6).toFixed(2)+'M':n>=10000?(n/1000).toFixed(1)+'K':qty(n);
  const percent=row=>row.input>0 && row.cached!=null ? (100*row.cached/row.input).toFixed(1)+'%' : '—';
  const time=ms=>ms>0?new Date(ms+28800000).toISOString().slice(5,19).replace('T',' '):'—';
  function receive(value) {
    if (!dialog.open || value.seq!==seq) return;
    clearTimeout(timer);
    timer=setTimeout(disconnected,16500);
    status.textContent=tr('已检查 ','Checked ')+time(Date.now()).slice(-8);
    const next=JSON.stringify(value);
    if (signature===next) return;
    signature=next;
    data=value;
    paint();
  }
  function paint() {
    const scroll=layout==='scroll';
    toggle.textContent=scroll?tr('布局 · 滚动','Layout · Scroll'):tr('布局 · 标签页','Layout · Tabs');
    tabs.hidden=scroll;
    const top=body.scrollTop;
    const offsets=new Map([...body.querySelectorAll('.grid')].map(grid=>[grid.closest('section').dataset.section,grid.scrollLeft]));
    const focused=root.activeElement;
    const target=focused?.dataset.control;
    tabs.replaceChildren();
    body.replaceChildren();
    for(const key of keys) {
      const visible=scroll?expanded.has(key):key===active;
      if(!scroll) {
        const tab=button(tabs,name(key),()=>select(key));
        tab.dataset.control=key;
        tab.setAttribute('aria-pressed',String(visible));
        if(!visible)continue;
      }
      const section=add(body,'section');
      section.dataset.section=key;
      if(scroll){
        const head=button(section,name(key),()=>{
          active=key;
          if(expanded.has(key))expanded.delete(key);else expanded.add(key);
          persist();paint();request();
        },'fold');
        head.dataset.control=key;
        head.setAttribute('aria-expanded',String(visible));
      }
      if(!visible)continue;
      const inner=add(section,'div','','inner');
      if(!data || !data[key] && !(key==='overview' && data.trend)) {
        add(inner,'p',tr('读取中…','Loading…'),'empty');
      } else if(key==='overview') overview(inner);
      else if(key==='health') health(inner);
      else table(inner,key);
    }
    for (const grid of body.querySelectorAll('.grid')) grid.scrollLeft=offsets.get(grid.closest('section').dataset.section)||0;
    body.scrollTop=top;
    if(target)root.querySelector('[data-control="'+target+'"]')?.focus({preventScroll:true});
    if(jump && data?.[jump==='overview'?'trend':jump]){
      const section=body.querySelector('[data-section="'+jump+'"]');
      if(section)body.scrollTo({top:section.offsetTop,behavior:scroll?'smooth':'auto'});
      jump=null;
    } else if(!scroll && jump)body.scrollTop=0;
  }
  function overview(box) {
    const s=data.summary;
    const stats=add(box,'div','','stats');
    for(const [label,value,go,hint] of [[tr('Token 总量','Total tokens'),compact(s.total),'models',qty(s.total)],[tr('对话数','Chats'),qty(s.chats),'sessions'],
      [tr('请求数','Requests'),qty(s.requests),'requests'],[tr('缓存命中率','Cache hit rate'),percent(s),'models']]){
      const stat=button(stats,'',()=>select(go));
      stat.title=hint??name(go);
      add(stat,'span',label+' ›');add(stat,'strong',value);
    }
    add(box,'h3',tr('每日用量','Daily usage')+' · '+tr('最多显示近 7 天','Up to 7 days'));
    const graph=add(box,'div','','graph');
    const peak=Math.max(1,...data.trend.map(d=>d.total));
    for(const d of data.trend){
      const bar=add(graph,'div');
      bar.title=d.date+' · '+qty(d.total)+' tokens';
      add(bar,'span',compact(d.total));
      add(bar,'div').style.height=Math.max(d.total?3:1,d.total/peak*90)+'px';
      add(bar,'span',d.date.slice(5));
    }
    add(box,'h3',tr('当前账号 · 剩余额度','Current account · Remaining quota'));
    if(data.health.quota!=='ok')add(box,'p',tr('额度未同步，请查看诊断。','Quota unavailable. See Diagnostics.'));
    else for(const w of data.windows){
      const row=add(box,'div','','limit');
      add(row,'strong',w.minutes===10080?tr('每周','Weekly'):w.minutes===300?tr('5 小时','5 hours'):w.minutes+tr(' 分钟',' min'));
      const meter=add(row,'progress');
      meter.max=100;meter.value=w.remaining;
      add(row,'strong',w.remaining+'%');
      add(row,'span',w.reset?tr('重置时间 ','Resets ')+time(w.reset*1000).slice(0,11):'—');
    }
    if(s.fallback)add(box,'p',tr('有 '+qty(s.fallback)+' 个对话只有累计用量。用量计入最后活动日，不显示单次请求明细。','Only totals are available for '+qty(s.fallback)+(s.fallback===1?' chat.':' chats.')+' Usage counts toward the last active day. Individual requests are unavailable.'),'hint');
  }
  function table(box,key) {
    const page=data[key], isChat=key==='sessions', isRequest=key==='requests';
    const line=add(box,'div','','paginator');
    const countLabel=isChat ? tr('个对话',page.count===1?'chat':'chats') :
      isRequest ? tr('条请求',page.count===1?'request':'requests') : tr('个模型',page.count===1?'model':'models');
    add(line,'strong',qty(page.count)+' '+countLabel);
    if(isRequest && session)button(line,'× '+(page.rows[0]?.current?tr('当前对话','Current'):'#'+session),()=>{session=null;pages.requestsPage=0;request();},'filter');
    if(page.pages>1){
      const move=dir=>{pages[key+'Page']=page.current+dir;jump=key;request();};
      const prev=button(line,'‹',()=>move(-1));
      prev.disabled=!page.current;
      prev.setAttribute('aria-label',tr('上一页','Previous page'));
      add(line,'span',(page.current+1)+' / '+page.pages);
      const next=button(line,'›',()=>move(1));
      next.disabled=page.current+1===page.pages;
      next.setAttribute('aria-label',tr('下一页','Next page'));
    }
    if(!page.rows.length){
      add(box,'p',tr('所选范围没有可用记录。','No records for this selection.'),'empty');return;
    }
    const grid=add(add(box,'div','','grid'),'table');
    const labels=[...(isChat||isRequest?[tr('对话','Chat'),tr('时间','Time')]:[]),
      ...(!isChat?[tr('模型','Model')]:[]),...(!isRequest?[tr('请求','Requests')]:[]),
      tr('输入','Input'),tr('缓存','Cached'),tr('输出','Output'),tr('总计','Total'),tr('命中率','Hit rate')];
    const head=add(add(grid,'thead'),'tr');
    for(const text of labels)add(head,'th',text);
    const tbody=add(grid,'tbody');
    for(const item of page.rows){
      const row=add(tbody,'tr');
      if(isChat||isRequest){
        const cell=add(row,'td');
        const alias=item.current?tr('当前对话','Current'):'#'+item.id;
        if(isChat && !item.rollup)button(cell,alias+' ›',()=>{
          session=item.id;pages.requestsPage=0;delete data.requests;select('requests');
        });
        else cell.textContent=alias;
        add(row,'td',time(item.at));
      }
      if(!isChat)add(row,'td',item.model,'model');
      if(!isRequest)add(row,'td',item.rollup?'—':qty(item.requests));
      for(const value of [item.input,item.cached,item.output,item.total])add(row,'td',qty(value));
      add(row,'td',percent(item));
    }
    add(box,'p',isChat?tr('点击对话查看请求明细。破折号表示只有累计用量。','Select a chat to view its requests. A dash means only totals are available.'):
      tr('缓存已包含在输入中。只显示用量，不含消息正文。','Cached tokens are included in input. No message content.'),'hint');
  }
  function health(box) {
    const h=data.health;
    add(box,'h3','Codex Dashboard · v'+version);
    if (data.update) {
      const {phase,checked}=data.update;
      const message={
        waiting:tr('等待自动检查','Waiting for automatic check'),
        checking:tr('正在检查更新…','Checking for updates…'),
        current:tr('已是最新版本','Up to date'),
        ready:tr('更新已就绪。关闭用量、设置和临时侧聊后将自动安装。','Update ready. Close Usage, Settings and side chats to install.'),
        failed:tr('无法获取或验证更新，继续使用当前版本。','Update unavailable or rejected. Keeping this version.'),
      }[phase];
      add(box,'p',message+(checked?' · '+time(checked)+' UTC+8':''),'hint');
      const check=button(box,tr('检查更新','Check for updates'),()=>{
        checkUpdate=true;
        request();
      },'recheck');
      check.disabled=phase==='checking'||phase==='ready';
    }
    if (data.pulse) {
      const {local,agy,state}=data.pulse;
      const hint={
        matched:tr('底栏文件一致','Renderer files match'),
        waiting:tr('等待 AGY 加载并验证底栏','Waiting for AGY to verify the renderer'),
        mismatch:tr('同版本文件不同，暂停同步','File mismatch. Sync paused.'),
        newer:tr('AGY 已加载新版，可进行适配检查','New AGY renderer ready for compatibility checks'),
        older:tr('保留当前版本，不降级','Keeping the newer Codex renderer'),
      }[state];
      add(box,'p','Pulse · Codex '+local+' / AGY '+agy+' · '+hint,'hint');
    }
    const rows=[
      [tr('后台服务','Service'),h.service,tr('请检查本机后台服务','Check the local background service')],
      [tr('ChatGPT 连接','ChatGPT connection'),h.connected,tr('请使用 Dock 启动器','Use the Dock launcher')],
      [tr('输入框工具栏','Composer toolbar'),h.mounted,tr('请打开 Codex 对话','Open a Codex chat')],
      [tr('额度同步','Quota sync'),h.quota==='ok',h.quota==='pending'?tr('同步中','Syncing'):tr('请刷新额度或检查登录','Refresh quota or check your sign-in'),h.syncAge],
      [tr('对话索引','Chat index'),h.logs==='ok',h.logs==='partial'?tr('部分记录无法读取','Some logs could not be read'):tr('检查日志目录和读取权限','Check session log access'),h.indexAge],
      [tr('当前对话','Active chat'),h.match==='ok',h.match==='idle'?tr('尚未选择对话','No chat selected'):tr('未匹配到本地日志','No matching local log')],
    ];
    for(const [label,ok,hint,age] of rows){
      const row=add(box,'div','','check');
      row.dataset.ok=String(ok);
      add(row,'em');add(row,'strong',label);
      add(row,'span',ok?(age==null?tr('正常','OK'):age+tr(' 秒前','s ago')):hint);
    }
    add(box,'p',tr('检查不会重启 ChatGPT。如果看不到仪表盘，请运行独立诊断脚本。','These checks won’t restart ChatGPT. If the dashboard disappears, run the standalone diagnostic script.'),'hint');
  }
  return {query,receive,close,localize,isOpen:()=>dialog.open};
}
