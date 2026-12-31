import type { KnowledgePage } from '../shared/types';
import { NOTE_COLORS } from './noteView';
import { cleanKnowledgeHtml, KNOWLEDGE_RICH_CSS } from './knowledgeRichContent';

function escapeHtml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** 知识仓库独立编辑页：保留便利贴的固定、最小化、关闭和自由缩放能力。 */
export function knowledgeHtml(page: KnowledgePage): string {
  const c = NOTE_COLORS[page.color] ?? NOTE_COLORS.yellow;
  const topic = !!page.topicSourceIds;
  const config = JSON.stringify({ id: page.id, pinned: page.pinned, color: page.color }).replace(/</g, '\\u003c');
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' data: https: http:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>小新的知识仓库</title><style>
*{box-sizing:border-box}html,body{width:100%;height:100%;margin:0}body{padding:0;background:transparent;color:${c.text};font-family:"Microsoft YaHei",sans-serif;overflow:hidden}
.page{position:fixed;inset:8px;background:${c.bg};border:2.5px solid #594332;border-radius:18px 14px 20px 16px;box-shadow:4px 5px 0 #59433230;display:flex;flex-direction:column;overflow:hidden}
.page:before{content:'';position:absolute;inset:0;background:repeating-linear-gradient(0deg,transparent 0 27px,${c.hint}35 28px),linear-gradient(135deg,#ffffff88,transparent 45%);pointer-events:none}
button,input,textarea{font:inherit;color:inherit}button{border:0;background:transparent;cursor:pointer}button:focus-visible,input:focus-visible,textarea:focus-visible{outline:2px solid #df8d56;outline-offset:1px}
.bar{position:relative;z-index:2;display:flex;align-items:center;gap:4px;height:42px;padding:5px 10px;border-bottom:1.5px dashed #72909a;-webkit-app-region:drag}.bar button{-webkit-app-region:no-drag;width:28px;height:28px;border-radius:8px;font-size:17px}.bar button:hover{background:#ffffffaa}.title{margin-right:auto;font-weight:700;font-size:12px;letter-spacing:1px;background:#fffdf3;border:1.5px solid #3f5663;border-radius:9px 7px 10px 7px;padding:4px 8px;transform:rotate(-2deg)}
.pin svg{width:26px;height:29px;transform:rotate(-23deg);filter:grayscale(.65);opacity:.7;transition:transform .18s,filter .18s,opacity .18s}.pin[aria-pressed=true]{background:#fffdf0}.pin[aria-pressed=true] svg{transform:rotate(0);filter:none;opacity:1}.close{font-size:21px!important}.subbar{position:relative;z-index:2;display:flex;align-items:flex-end;gap:8px;padding:9px 14px 3px}.colors{display:flex;gap:8px;padding:0 0 7px}.dot{width:15px;height:15px;border:1px solid #8b6b4350;border-radius:50%;padding:0}.dot[aria-pressed=true]{outline:2px solid #9a6545;outline-offset:2px}.page-title{display:block;min-width:0;flex:1;border:0;border-bottom:2px solid ${c.bar};background:transparent;font-weight:700;font-size:17px;padding:3px 2px 6px;outline:0}.page-title::placeholder{color:${c.hint}}.editor{position:relative;z-index:2;flex:1;min-height:0;padding:8px 14px 17px}.content{display:block;width:100%;height:100%;resize:none;border:0;outline:0;background:transparent;font-size:14px;line-height:28px;padding:0 2px}.content::placeholder{color:${c.hint}}.hint{position:absolute;right:16px;bottom:7px;color:${c.hint};font-size:10px;pointer-events:none}.resize-side{position:fixed;top:48px;bottom:14px;width:8px;cursor:ew-resize;z-index:5;-webkit-app-region:no-drag;touch-action:none}.resize-left{left:3px}.resize-right{right:3px}.resize-bottom{position:fixed;left:15px;right:15px;bottom:2px;height:10px;cursor:ns-resize;z-index:5;-webkit-app-region:no-drag;touch-action:none}.error{position:absolute;z-index:4;left:14px;right:14px;bottom:12px;color:#b84630;background:#fff0ed;border-radius:6px;padding:4px 7px;font-size:11px}.page[data-pinned="true"]:not([data-actions-visible="true"]) .close{visibility:hidden;pointer-events:none}
@media(max-height:180px){.subbar{display:none}.editor{padding-top:12px}.page-title{font-size:13px}.hint{display:none}}
.topic-sources{height:100%;overflow:auto;padding:1px 3px 8px}.source{border-bottom:1px dashed #8e9b80;padding:7px 0 13px;margin-bottom:6px}.source:last-child{border-bottom:0}.source header{display:flex;align-items:baseline;gap:8px}.source h2{margin:0;font-size:13px;overflow-wrap:anywhere}.source button{margin-left:auto;white-space:nowrap;font-size:11px;padding:2px 5px;border:1px solid #8e9b80;border-radius:6px;background:#fffdf3}.source p{margin:6px 0 0;white-space:pre-wrap;overflow-wrap:anywhere;font-size:13px;line-height:1.65}
${KNOWLEDGE_RICH_CSS}
[hidden]{display:none!important}
</style><body><section class="page" data-pinned="${page.pinned}">
<header class="bar"><span class="title">知识仓库</span><button id="folder" aria-label="打开知识仓库目录" title="打开知识仓库目录">⌂</button><button id="pin" class="pin" aria-pressed="${page.pinned}" aria-label="固定到桌面" title="固定到桌面"><svg viewBox="0 0 30 36" fill="none" aria-hidden="true"><path d="M15 24v10" stroke="#594332" stroke-width="2" stroke-linecap="round"/><path d="M8 24h14l-3-5h-8z" fill="#ec7357" stroke="#594332" stroke-width="1.6" stroke-linejoin="round"/><path d="M6 5l5 2 4-5 4 5 5-2v10c0 6-18 6-18 0z" fill="#287cac" stroke="#594332" stroke-width="1.7" stroke-linejoin="round"/><path d="M15 3v5" stroke="#e75a45" stroke-width="3"/><path d="M8 10q4-2 6 3-4 4-6-3zm14 0q-4-2-6 3 4 4 6-3z" fill="#f9d66c" stroke="#594332" stroke-width="1"/><path d="M12 18q3 2 6 0" stroke="#594332" stroke-width="1.2" stroke-linecap="round"/></svg></button><button id="minimize" aria-label="收起到任务栏" title="收起到任务栏">−</button><button id="close" aria-label="关闭知识页" title="关闭知识页，保留在知识仓库">×</button></header>
<div class="subbar"><div class="colors" aria-label="知识页颜色"><button class="dot" data-color="yellow" style="background:#f8d56b" title="春日部黄" aria-label="春日部黄"></button><button class="dot" data-color="green" style="background:#b7d399" title="小白绿" aria-label="小白绿"></button><button class="dot" data-color="pink" style="background:#efb1a6" title="动感粉" aria-label="动感粉"></button></div><input id="page-title" class="page-title" aria-label="知识页标题" placeholder="给这一页起个标题" value="${escapeHtml(page.title)}"></div>
<div class="editor">${topic
    ? '<section id="topic-sources" class="topic-sources" aria-label="主题原文" tabindex="0"></section><span class="hint">正文随原文更新</span>'
    : `<textarea id="content" class="content" aria-label="知识页内容" placeholder="把有用的内容、思路和知识结构记录在这里……">${escapeHtml(page.content)}</textarea><div id="rich-content" class="content rich-content" contenteditable="true" role="textbox" aria-label="知识页图文内容" aria-multiline="true" hidden></div><span class="hint">自动保存 · 支持表格和图片 · 可拖动边缘调整大小</span>`}</div>
<div class="resize-side resize-left" data-resize="left" role="separator" aria-label="左侧调整知识页宽度"></div><div class="resize-side resize-right" data-resize="right" role="separator" aria-label="右侧调整知识页宽度"></div><div class="resize-bottom" data-resize="bottom" role="separator" aria-label="调整知识页高度"></div>
<div id="error" class="error" hidden></div></section>
<script>(async()=>{
const{ipcRenderer}=require('electron');let config=${config};const colors=${JSON.stringify(NOTE_COLORS)},title=document.getElementById('page-title'),ta=document.getElementById('content'),error=document.getElementById('error'),pin=document.getElementById('pin');
const sanitize=${cleanKnowledgeHtml.toString()},rich=document.getElementById('rich-content');
let initialHtml=${JSON.stringify(page.contentHtml || '').replace(/</g, '\\u003c')};
if(!config.id){const initial=await ipcRenderer.invoke('knowledge:initial');config=initial.page;title.value=config.title;if(ta)ta.value=config.content;initialHtml=config.contentHtml||'';}
if(rich&&initialHtml){rich.innerHTML=sanitize(initialHtml).html;rich.hidden=false;ta.hidden=true;}
let pinned=config.pinned,color=config.color||'yellow',timer,revision=0;
function draft(){return {title:title.value,content:rich&&!rich.hidden?rich.innerText:ta?.value,...(rich&&!rich.hidden?{contentHtml:sanitize(rich.innerHTML).html}:{}),color}}
window.getKnowledgeDraft=draft;
document.addEventListener('pointerdown',()=>{if(pinned)document.querySelector('.page').dataset.actionsVisible='true'},true);window.addEventListener('blur',()=>{document.querySelector('.page').dataset.actionsVisible='false'});
function feedback(text,bad=false){error.textContent=text;error.hidden=!bad}
async function save(){clearTimeout(timer);const rev=revision;try{const r=await ipcRenderer.invoke('knowledge:update',config.id,draft());if(rev===revision)feedback(r.ok?'':'保存失败，请重试',!r.ok);return r.ok}catch{feedback('保存失败，请重试',true);return false}}
function dirty(){revision++;feedback('');clearTimeout(timer);timer=setTimeout(save,250)}title.addEventListener('input',dirty);ta?.addEventListener('input',dirty);
rich?.addEventListener('input',dirty);
function insertRich(html){
  const safe=sanitize(html).html;
  if(rich.hidden){
    const start=ta.selectionStart,end=ta.selectionEnd,before=document.createTextNode(ta.value.slice(0,start)),after=document.createTextNode(ta.value.slice(end));
    rich.replaceChildren(before,after);rich.hidden=false;ta.hidden=true;rich.focus();
    const selection=window.getSelection(),range=document.createRange();range.setStartAfter(before);range.collapse(true);selection.removeAllRanges();selection.addRange(range);
  }
  document.execCommand('insertHTML',false,safe);dirty();
}
async function paste(event){
  const data=event.clipboardData,html=data?.getData('text/html'),image=[...(data?.files||[])].find(file=>/^image\\/(png|jpeg|gif|webp|bmp)$/.test(file.type));
  if(!html&&!image&&rich.hidden)return;
  event.preventDefault();
  if(html)insertRich(html);
  else if(image){const reader=new FileReader();reader.onload=()=>insertRich('<img src="'+reader.result+'">');reader.readAsDataURL(image);}
  else insertRich(escapeText(data?.getData('text/plain')||'').replace(/\\n/g,'<br>'));
}
function escapeText(value){const node=document.createElement('div');node.textContent=value;return node.innerHTML}
ta?.addEventListener('paste',paste);rich?.addEventListener('paste',paste);
rich?.addEventListener('drop',event=>event.preventDefault());
document.addEventListener('click',event=>{if(event.target.closest?.('.rich-content a'))event.preventDefault()});
const topicSources=document.getElementById('topic-sources');
if(topicSources){
  let sourceRevision=0;
  async function loadSources(){
    const ticket=++sourceRevision;
    const {sources}=await ipcRenderer.invoke('knowledge:initial');
    if(ticket!==sourceRevision)return;
    const entries=sources.map(source=>{
      const article=document.createElement('article');article.className='source';
      const header=document.createElement('header'),heading=document.createElement('h2'),open=document.createElement('button');
      heading.textContent=source.title||'未命名知识页';open.textContent='打开原文';
      open.onclick=()=>ipcRenderer.send('knowledge:open-source',config.id,source.id);header.append(heading,open);
      const body=document.createElement('div');body.className='rich-content';if(source.contentHtml)body.innerHTML=sanitize(source.contentHtml).html;else body.textContent=source.content||'空白知识页';article.append(header,body);return article;
    });
    if(!entries.length){const empty=document.createElement('p');empty.textContent='这个主题暂时没有原文。';entries.push(empty)}
    topicSources.replaceChildren(...entries);
  }
  const reload=()=>loadSources().catch(()=>feedback('主题原文加载失败，请重新打开。',true));
  ipcRenderer.on('knowledge:topic-refresh',reload);
  void reload();
}
function palette(){const c=colors[color]||colors.yellow;document.body.style.color=c.text;document.querySelector('.page').style.background=c.bg;document.querySelector('.page-title').style.borderBottomColor=c.bar;document.querySelectorAll('.dot').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.color===color)))}document.querySelectorAll('.dot').forEach(b=>b.onclick=()=>{color=b.dataset.color;palette();dirty()});
function pinUI(){const page=document.querySelector('.page');page.dataset.pinned=String(pinned);page.dataset.actionsVisible='false';pin.setAttribute('aria-label',pinned?'取消固定':'固定到桌面');pin.title=pinned?'取消固定，保留窗口':'固定到桌面，重启自动恢复';pin.setAttribute('aria-pressed',String(pinned))}
pin.onclick=async()=>{pin.disabled=true;if(await save()){try{const r=await ipcRenderer.invoke('knowledge:pin',config.id,!pinned);if(r.ok){pinned=!pinned;pinUI()}else feedback('固定状态保存失败',true)}catch{feedback('固定状态保存失败',true)}}pin.disabled=false};
let resizing=false;function endResize(){if(resizing){resizing=false;ipcRenderer.send('knowledge:resize-end',config.id)}}document.querySelectorAll('[data-resize]').forEach(edge=>{edge.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.preventDefault();resizing=true;edge.setPointerCapture(e.pointerId);ipcRenderer.send('knowledge:resize-start',config.id,edge.dataset.resize)});edge.addEventListener('pointermove',e=>{if(resizing&&(e.buttons&1))ipcRenderer.send('knowledge:resize-move',config.id)});for(const n of ['pointerup','pointercancel','lostpointercapture'])edge.addEventListener(n,endResize)});window.addEventListener('blur',endResize);
document.getElementById('folder').onclick=async()=>{if(await save())ipcRenderer.send('knowledge:folder',config.id)};document.getElementById('minimize').onclick=async()=>{if(await save())ipcRenderer.send('knowledge:minimize',config.id)};document.getElementById('close').onclick=async()=>{if(await save())ipcRenderer.send('knowledge:close',config.id)};
pinUI();palette();ipcRenderer.on('knowledge:save-error',()=>feedback('保存失败，请重试',true));title.focus();title.selectionStart=title.selectionEnd=title.value.length;
})().catch(()=>{const el=document.getElementById('error');el.textContent='知识页加载失败，请重新打开';el.hidden=false});</script></body></html>`;
}
