import { HERO_PANEL_CSS } from './heroTheme';

export function knowledgeFolderHtml(pinned = true) {
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>知识仓库</title>
<style>__THEME__
.toolbar,.actions{display:flex;align-items:center;gap:8px}.toolbar button{flex:1}
.list{flex:1;min-height:0;overflow:auto;display:flex;flex-direction:column;gap:9px;padding:3px}
.card{flex:none}.page-title{font-weight:700;overflow-wrap:anywhere}.preview{white-space:pre-wrap;overflow-wrap:anywhere;color:#526b74;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.actions{justify-content:flex-end}.state{margin-right:auto;color:#617782;font-size:11px}.empty{text-align:center;padding:24px 8px;color:#617782}
#status{min-height:16px;font-size:11px;color:#a04a36}.folder-pin{margin-left:auto}
</style><body><section class="panel"><header class="heading"><span class="emblem" aria-hidden="true">⌂</span>小新知识仓库<button id="pin" class="folder-pin" aria-label="固定到桌面" aria-pressed="__PINNED__">📌</button><button class="close" id="close" aria-label="关闭知识仓库">×</button></header>
<div class="toolbar"><button class="primary" id="new">＋ 新建知识页</button></div><div id="list" class="list" aria-label="知识页列表"></div><p id="status" role="status"></p></section>
<script>
const {ipcRenderer}=require('electron');
const list=document.getElementById('list'),status=document.getElementById('status'),pin=document.getElementById('pin');
let pinned=__PINNED__,revision=0;
function pinUI(){pin.setAttribute('aria-pressed',String(pinned));pin.title=pinned?'取消固定':'固定到桌面'}
async function run(action,id){try{const result=await ipcRenderer.invoke('knowledge-folder:action',action,id);if(!result.ok)throw Error(result.error||'操作失败');status.textContent='';await reload()}catch(e){status.textContent=e.message||'操作失败，请重试'}}
function card(page){const el=document.createElement('article');el.className='card';const title=document.createElement('div');title.className='page-title';title.textContent=page.title||'未命名知识页';const preview=document.createElement('p');preview.className='preview';preview.textContent=page.preview||'空白知识页';const actions=document.createElement('div');actions.className='actions';const state=document.createElement('span');state.className='state';state.textContent=page.pinned?'已固定':page.open?'已打开':'';actions.append(state);for(const [action,label,cls] of [['open','打开','secondary'],['delete','删除','danger']]){const button=document.createElement('button');button.className=cls;button.textContent=label;button.onclick=()=>run(action,page.id);actions.append(button)}el.append(title,preview,actions);return el}
async function reload(){const ticket=++revision;const pages=await ipcRenderer.invoke('knowledge-folder:list');if(ticket!==revision)return;list.replaceChildren(...pages.map(card));if(!pages.length){const empty=document.createElement('p');empty.className='empty';empty.textContent='知识仓库还没有内容';list.append(empty)}}
document.getElementById('new').onclick=()=>run('new');document.getElementById('close').onclick=()=>window.close();
pin.onclick=async()=>{try{const result=await ipcRenderer.invoke('knowledge-folder:pin',!pinned);if(!result.ok)throw Error();pinned=!pinned;pinUI()}catch{status.textContent='固定状态保存失败，请重试'}};
ipcRenderer.on('knowledge-folder:refresh',()=>void reload());pinUI();void reload();
</script></body></html>`.replace('__THEME__', HERO_PANEL_CSS).replaceAll('__PINNED__', String(pinned));
}
