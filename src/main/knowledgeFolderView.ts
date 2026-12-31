import { HERO_PANEL_CSS } from './heroTheme';

export function knowledgeFolderHtml(pinned = true) {
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>知识仓库</title><style>${HERO_PANEL_CSS}
  .intro{font-size:11px;color:#607781;margin:0 0 8px}.toolbar,.options,.actions{display:flex;align-items:center;gap:7px}.toolbar button{flex:1}.options{justify-content:space-between;margin:9px 0;color:#526b74;font-size:11px;flex-wrap:wrap}.options label{display:flex;align-items:center;gap:4px;white-space:nowrap}.options input{margin:0;accent-color:#4e785a}.options button{background:#fffdf3;border:1px solid #79634f;border-radius:7px;padding:3px 8px}.list{flex:1;min-height:0;overflow:auto;display:flex;flex-direction:column;gap:9px;padding:1px 3px 3px 1px}article{flex:none}.heading-line{display:flex;align-items:center;gap:5px;margin-bottom:5px}.page-title{font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.time{margin-left:auto;color:#617782;font-size:10px;white-space:nowrap}.summary{white-space:pre-wrap;overflow-wrap:anywhere;margin:0 0 8px;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;color:#526b74}.state{margin-right:auto;color:#586c73;font-size:11px}.empty{text-align:center;color:#586c73;padding:24px 8px}.status{font-size:11px;min-height:17px;margin:5px 0 0;color:#526b74}.status[data-error=true]{color:#a85e50}
  .folder-pin{margin-left:auto;border:0;border-radius:8px;background:transparent;width:27px;height:29px;padding:0;display:grid;place-items:center;-webkit-app-region:no-drag}.folder-pin:hover{background:#ffffffa0}
  .folder-pin svg{width:26px;height:29px;transform:rotate(-23deg);filter:grayscale(.65);opacity:.7;transition:transform .18s,filter .18s,opacity .18s}.folder-pin[aria-pressed=true]{background:#fffdf0}.folder-pin[aria-pressed=true] svg{transform:rotate(0);filter:none;opacity:1}.heading .close{margin-left:0}
  @media(prefers-reduced-motion:reduce){.folder-pin svg{transition:none}}
  </style><body><section class="panel"><header class="heading"><span class="emblem" aria-hidden="true">⌂</span>小新知识仓库<button class="folder-pin" id="pin" aria-label="固定到桌面" title="固定到桌面" aria-pressed="${pinned}"><svg viewBox="0 0 30 36" fill="none" aria-hidden="true"><path d="M15 24v10" stroke="#594332" stroke-width="2" stroke-linecap="round"/><path d="M8 24h14l-3-5h-8z" fill="#ec7357" stroke="#594332" stroke-width="1.6" stroke-linejoin="round"/><path d="M6 5l5 2 4-5 4 5 5-2v10c0 6-18 6-18 0z" fill="#287cac" stroke="#594332" stroke-width="1.7" stroke-linejoin="round"/><path d="M15 3v5" stroke="#e75a45" stroke-width="3"/><path d="M8 10q4-2 6 3-4 4-6-3zm14 0q-4-2-6 3 4 4 6-3z" fill="#f9d66c" stroke="#594332" stroke-width="1"/><path d="M12 18q3 2 6 0" stroke="#594332" stroke-width="1.2" stroke-linecap="round"/></svg></button><button class="close" id="close" aria-label="关闭知识仓库">×</button></header>
  <p class="intro">选中文字后按 <b>Ctrl+Q</b>，可问答、摘要、翻译或添加到知识库</p>
  <div class="toolbar"><button class="primary" id="new">＋ 新建知识页</button></div>
  <div class="options"><button id="originals" aria-pressed="false">查看原始收藏</button></div>
  <div class="list" id="list" aria-label="知识页列表"></div><p class="status" id="status" role="status"></p></section>
  <script>
  const {ipcRenderer}=require('electron');
  const get=id=>document.getElementById(id);
  const list=get('list'),status=get('status'),originals=get('originals');
  let showOriginals=false,revision=0,lastCheckedAt=0;
  let pinned=${pinned};
  const pin=get('pin');
  function pinUI(){pin.setAttribute('aria-pressed',String(pinned));pin.setAttribute('aria-label',pinned?'取消固定':'固定到桌面');pin.title=pinned?'取消固定，保留窗口':'固定到桌面，重启自动恢复'}
  pin.onclick=async()=>{pin.disabled=true;try{const result=await ipcRenderer.invoke('knowledge-folder:pin',!pinned);if(!result.ok)throw Error();pinned=!pinned;pinUI()}catch{feedback('固定状态保存失败，请重试。',true)}finally{pin.disabled=false}};
  ipcRenderer.on('knowledge-folder:pin-state',(_event,value)=>{pinned=value;pinUI()});pinUI();
  function formatTime(ts){return new Date(ts).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})}
  function feedback(message='',error=false){status.textContent=message|| (lastCheckedAt?'上次检查 '+formatTime(lastCheckedAt):'');status.dataset.error=String(error)}
  function renderPage(page){
    const topic=typeof page.sourceCount==='number';
    const card=document.createElement('article');card.className='card';
    const heading=document.createElement('div');heading.className='heading-line';
    const title=document.createElement('span');title.className='page-title';title.textContent=page.title||'未命名知识页';title.title=title.textContent;
    const time=document.createElement('span');time.className='time';time.textContent=formatTime(page.updatedAt);
    heading.append(title,time);
    const text=document.createElement('p');text.className='summary';text.textContent=page.preview|| (topic?'暂无原文':'空白知识页');
    const actions=document.createElement('div');actions.className='actions';
    const state=document.createElement('span');state.className='state';
    state.textContent=topic?page.sourceCount+' 条原文':page.pinned?'已固定':page.grouped?'已归类':page.open?'已打开':'未归类';
    actions.append(state);
    for(const [action,label,cls] of [['open','打开','secondary'],['delete',topic?'取消归类':'删除','danger']]){
      const button=document.createElement('button');button.className=cls;button.textContent=label;
      button.onclick=()=>run(action,page.id,button);actions.append(button);
    }
    card.append(heading,text,actions);return card;
  }
  async function refresh(){
    const ticket=++revision;
    const result=await ipcRenderer.invoke('knowledge-folder:list');
    if(ticket!==revision||!result)return;
    lastCheckedAt=result.lastCheckedAt;
    originals.setAttribute('aria-pressed',String(showOriginals));
    originals.textContent=showOriginals?'返回主题视图':'查看原始收藏';
    list.setAttribute('aria-label',showOriginals?'原始收藏列表':'主题与未归类知识页');
    const visible=result.pages.filter(page=>showOriginals?typeof page.sourceCount!=='number':!page.grouped);
    list.replaceChildren(...visible.map(renderPage));
    if(!visible.length){
      const empty=document.createElement('div');empty.className='card empty';empty.textContent='还没有知识页，先收藏一段有用的内容吧。';list.append(empty);
    }
    feedback();
  }
  async function run(action,id,control){
    control.disabled=true;
    try{
      const result=await ipcRenderer.invoke('knowledge-folder:action',action,id);
      await refresh();
      if(!result.ok)throw Error(result.error||'操作失败，请重试');
    }catch(e){feedback(e.message,true)}finally{control.disabled=false}
  }
  const reload=()=>refresh().catch(()=>feedback('知识仓库加载失败，请重新打开。',true));
  ipcRenderer.on('knowledge-folder:refresh',reload);
  get('new').onclick=e=>run('new',null,e.currentTarget);
  originals.onclick=()=>{showOriginals=!showOriginals;list.scrollTop=0;void reload()};
  get('close').onclick=()=>window.close();
  window.addEventListener('focus',reload);
  void reload();
  </script></body></html>`;
}
