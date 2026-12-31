import { VOICE_TYPING_BUTTON, VOICE_TYPING_CSS } from './voiceTypingView';
import { CHAT_MESSAGE_CSS, assistantAvatarHtml, chatMessageScript } from './chatMessageView';
import { SLASH_MENU_CSS, slashMenuScript } from './slashCommandMenu';

export function quickChatHtml(avatarBase64 = '') {
  return String.raw`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
  <title>小新聊天浮条</title><style>
  *{box-sizing:border-box}*[hidden]{display:none!important}html,body{margin:0;height:100%;overflow:hidden}
  body{color:#594332;font:13px/1.65 "Microsoft YaHei",sans-serif}
  button,input{font:inherit;color:inherit}button{cursor:pointer}button:disabled{opacity:.5;cursor:wait}
  .bar{background:#fffdf3;border:1.5px solid #594332;box-shadow:0 2px 0 #59433220;border-radius:14px}
  #toolbar-panel,#conversation{position:absolute}
  #toolbar-panel{right:0;bottom:0}
  .bar{position:relative;display:flex;align-items:center;width:max-content;height:32px;padding:2px;gap:2px;border-radius:10px;margin-left:auto;transition:background-color .28s ease,border-color .28s ease,box-shadow .28s ease,border-radius .28s ease}
  body[data-right=false] .bar{margin-left:0}
  .bar button{display:grid;place-items:center;width:24px;height:24px;padding:0;border:0;border-radius:6px;background:transparent}
  .bar button:hover,.bar button[aria-expanded=true]{background:#d5e7ee}
  #toolbar-actions{display:flex;align-items:center;gap:2px;max-width:164px;overflow:hidden;transform:scaleX(1);transform-origin:left center;opacity:1;visibility:visible;transition:max-width .3s cubic-bezier(.22,.8,.25,1),opacity .2s ease,transform .3s cubic-bezier(.22,.8,.25,1),visibility 0s linear 0s}
  body[data-right=true] #toolbar-actions{transform-origin:right center}
  #tools{display:flex;gap:2px}
  /* 靠近人物时显示红点，悬停后展开快捷操作。 */
  #toolbar-dot{position:relative;left:8px;top:10px;display:grid;place-items:center;width:24px;height:24px;border:0;border-radius:50%;background:transparent;color:#fffdf3;cursor:pointer;opacity:0;visibility:hidden;transform:scale(.72);pointer-events:none;transition:opacity .2s ease,transform .3s cubic-bezier(.22,.8,.25,1),visibility 0s linear .2s}
  #toolbar-dot::before{content:'';width:10px;height:10px;border-radius:50%;background:#a10b0c;box-shadow:0 1px 4px #59433235}
  body[data-toolbar-revealed=false] .bar{width:40px;height:44px;padding:7px;border:0;border-radius:50%;background:transparent;box-shadow:none}
  body[data-toolbar-revealed=false] #toolbar-dot{opacity:1;visibility:visible;transform:scale(1);pointer-events:auto;transition-delay:0s}
  body[data-toolbar-revealed=false] #toolbar-actions{max-width:0;opacity:0;visibility:hidden;transform:scaleX(.72);pointer-events:none;transition-delay:0s,0s,0s,.3s}
  .bar svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
  button:focus-visible,a:focus-visible{outline:2px solid #345f72;outline-offset:1px}
  #conversation{display:flex;flex-direction:column;overflow:hidden;background:#fffdf3;border:1.5px solid #594332;border-radius:14px;box-shadow:0 2px 0 #59433220}
  #conversation-header{position:relative;flex:0 0 24px}
  form{display:flex;align-items:center;width:100%;height:34px;gap:4px;padding:3px;flex:none;background:transparent;border:0}
  form:focus-within{box-shadow:inset 0 -1px #94725370}
  input{min-width:0;flex:1;border:0;outline:0;background:transparent;padding:1px 4px;font-size:12px;line-height:20px}
  #send{height:24px;flex:none;border:1px solid #947253;border-radius:6px;background:#f8d56b;padding:0 6px;font-size:11px}
  .reply{flex:1 1 auto;min-height:0;overflow:auto;user-select:text;padding:0 9px 6px}
  #text{display:flex;flex-direction:column;align-items:flex-start}
  ${CHAT_MESSAGE_CSS}
  .reply .message{width:100%;max-width:100%;padding:3px 4px 12px;border:0;border-radius:0;background:transparent;box-shadow:none}
  #input-panel{flex:0 0 40px;padding:0 7px 4px}
  #conversation:has(#voice-status:not(:empty)) #input-panel{flex-basis:57px}
  #conversation:has(.reply:not([hidden])) #input-panel{border-top:1px solid #94725340;padding-top:1px}
  #close-conversation{position:absolute;top:1px;right:6px;width:22px;height:21px;border:0;border-radius:6px;background:transparent;font-size:16px;line-height:19px;padding:0}
  #close-conversation:hover{background:#94725320}
  .drag-handle{display:block;width:36px;height:16px;margin:3px auto 0;border:0;border-radius:6px;background:transparent;cursor:move;touch-action:none;user-select:none}
  .drag-handle::before{content:'';display:block;width:18px;height:4px;margin:auto;border-top:2px dotted #947253;border-bottom:2px dotted #947253}
  #status{color:#947253;font-size:12px}
  #voice-status{width:100%;font-size:11px;line-height:17px;color:#947253;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  #voice-status:empty{display:none}
  ${VOICE_TYPING_CSS}
  form .voice-input{width:24px;height:24px;border:0;border-radius:6px}
  form .voice-input svg{width:14px;height:14px}
  ${SLASH_MENU_CSS}
  .bar{width:100%;height:44px;display:flex;flex-direction:row-reverse;justify-content:flex-start;padding:0 4px;gap:4px;background:transparent;border:0;box-shadow:none}
  body[data-right=false] .bar{flex-direction:row}
  #toolbar-actions{max-width:none;overflow:visible;gap:3px;padding:4px;background:#fff8e5;border:1.5px solid #594332;border-radius:12px;box-shadow:0 2px 0 #59433220}
  .bar #toolbar-actions button{width:auto;height:25px;padding:0 5px;border:1px solid #947253;border-radius:7px;background:#fffdf3;white-space:nowrap;font:13px "Microsoft YaHei",sans-serif}
  #toolbar-dot{position:relative;left:auto;top:auto;flex:none;width:24px;height:24px;opacity:1;visibility:visible;transform:none;pointer-events:auto}
  body[data-toolbar-revealed=false] .bar{width:40px;height:44px;padding:7px}
  #conversation-header #history,#conversation-header #timer{position:relative;z-index:2;border:0;background:transparent;color:#594332;cursor:pointer}
  </style></head><body>
  ${assistantAvatarHtml(avatarBase64)}
  <div id="conversation" hidden>
  <div id="conversation-header"><button id="history" title="聊天记录">◷</button><button id="timer" title="开始计时">计时</button><button class="drag-handle" id="conversation-drag" aria-label="拖动整个对话" title="拖动整个对话"></button><button id="close-conversation" aria-label="关闭对话" title="关闭对话">×</button></div>
  <div class="reply" id="reply" hidden><div id="text"></div><span id="status" role="status"></span></div>
  <div id="input-panel">
  <form id="form"><input id="message" maxlength="2000" autocomplete="off" aria-label="对小新说或输入命令" placeholder="输入 / 查看命令…" title="输入 / 查看便利贴和知识仓库">${VOICE_TYPING_BUTTON}<button id="send" type="submit" aria-label="发送消息">发送</button></form>
  <div id="voice-status" role="status"></div></div></div>
  <div id="toolbar-panel"><nav class="bar" aria-label="小新快捷操作">
    <button id="toolbar-dot" aria-label="显示小新功能" title="悬停或点击查看小新功能"></button>
    <div id="toolbar-actions">
      <button id="chat">聊天</button><button id="note">便利贴</button>
      <button id="knowledge">知识库</button><button id="screenshot">截图问答</button><button id="menu">菜单</button>
    </div>
  </nav></div><script>
  const api=window.quickChat,form=document.getElementById('form'),input=document.getElementById('message'),
    chat=document.getElementById('chat'),reply=document.getElementById('reply'),text=document.getElementById('text'),
    status=document.getElementById('status'),send=document.getElementById('send');
  const mic=document.getElementById('voice-input'),voiceStatus=document.getElementById('voice-status'),
    inputPanel=document.getElementById('input-panel'),conversation=document.getElementById('conversation');
  let expanded=false,receiving=false,sharedBusy=false,full='',openingVoice=false,commandMenuHeight=0;
  let timerStatus='idle',timerReceived=false,conversationVersion=0,activeVersion=0;
  const timerButton=document.getElementById('timer');
  function updateTimer(state){
    if(!state)return;
    timerStatus=state.status;
    const label=timerStatus==='running'?'暂停计时':timerStatus==='paused'?'继续计时':'开始计时';
    timerButton.setAttribute('aria-label',label);timerButton.title=label;
  }
  api.onTimer?.(state=>{timerReceived=true;updateTimer(state)});
  api.getTimer?.().then(state=>{if(!timerReceived)updateTimer(state)}).catch(()=>{});
  timerButton.onclick=async()=>{updateTimer(await api.toggleTimer())};
  ${chatMessageScript('url => api.openLink(url)')}
  function layout(){
    inputPanel.hidden=!expanded;conversation.hidden=!expanded&&reply.hidden;
    chat.setAttribute('aria-expanded',String(expanded));
    api.layout(expanded,!reply.hidden,Math.min(260,Math.max(48,text.scrollHeight+status.scrollHeight+12)),!!voiceStatus.textContent,commandMenuHeight);
  }
  const slashMenu=${slashMenuScript()}({input,form,menuHost:inputPanel,onHeight:height=>{commandMenuHeight=height;layout()}});
  function expand(){expanded=true;layout();api.focus();requestAnimationFrame(()=>input.focus())}
  document.getElementById('toolbar-dot').onclick=()=>api.revealTools();
  if(mic)mic.onclick=async event=>{
    if(!event.isTrusted||openingVoice)return;
    const voiceVersion=conversationVersion;
    openingVoice=true;mic.disabled=true;api.focus();input.focus();
    voiceStatus.textContent='正在打开 Windows 语音输入…';layout();
    try{const result=await api.voiceTyping();if(voiceVersion===conversationVersion&&expanded)voiceStatus.textContent=result.ok?'说完后可修改，再发送。':result.error||'语音输入未能打开。'}
    catch{if(voiceVersion===conversationVersion&&expanded)voiceStatus.textContent='请在输入框按 Win + H 打开语音输入。'}
    finally{openingVoice=false;mic.disabled=false;layout()}
  };
  function render(value){
    text.replaceChildren(makeMessage({role:'assistant',content:value},0));
    requestAnimationFrame(layout);
  }
  function collapse(){slashMenu.close();conversationVersion++;expanded=false;reply.hidden=true;text.replaceChildren();status.textContent='';voiceStatus.textContent='';layout()}
  chat.onclick=expand;
  for(const id of ['note','knowledge','menu']) document.getElementById(id).onclick=()=>api.action(id);
  document.getElementById('close-conversation').onclick=collapse;
  document.getElementById('history').onclick=()=>{collapse();api.history()};
  document.getElementById('screenshot').onclick=async()=>{
    if(receiving)return;
    collapse();
    try{const result=await api.screenshot();if(!result.ok)throw Error()}
    catch{expand();reply.hidden=false;render('暂时无法打开截图问答，请重试。');layout()}
  };
  api.onExpand(expand);
  api.onGeometry(geometry=>{
    document.body.dataset.right=String(geometry.right);
    document.body.dataset.toolbarRevealed=String(geometry.toolbarRevealed!==false);
    for(const [name,id] of [['toolbar','toolbar-panel'],['panel','conversation']]){
      const rect=geometry[name],element=document.getElementById(id);
      if(rect){element.style.left=rect.x+'px';element.style.top=rect.y+'px';element.style.width=rect.width+'px';element.style.height=rect.height+'px';element.style.right='auto';element.style.bottom='auto'}
    }
  });
  {
    const handle=document.getElementById('conversation-drag');let dragging=false;
    handle.onpointerdown=event=>{
      if(event.button!==0)return;event.preventDefault();dragging=true;
      handle.setPointerCapture(event.pointerId);api.startDrag();
    };
    handle.onpointermove=event=>{if(dragging){if(event.buttons&1)api.moveDrag();else finish()}};
    function finish(){if(dragging){dragging=false;api.endDrag()}}
    handle.onpointerup=finish;handle.onpointercancel=finish;handle.onlostpointercapture=finish;
    window.addEventListener('blur',finish);
  }
  api.onStatus(busy=>{sharedBusy=busy;send.disabled=busy||receiving});
  api.onChunk(delta=>{if(receiving&&activeVersion===conversationVersion&&expanded){full+=delta;render(full);status.textContent=''}});
  form.onsubmit=async event=>{
    event.preventDefault();const message=input.value.trim();if(!message||receiving||sharedBusy)return;
    const turn=++conversationVersion;activeVersion=turn;
    receiving=true;send.disabled=true;input.value='';full='';voiceStatus.textContent='';reply.hidden=false;text.replaceChildren();
    status.textContent='小新想想…';layout();
    try{
      const result=await api.send(message);
      if(turn!==conversationVersion)return;
      if(result.ok){render(result.response||full||'这次没有收到回复，请重试。');status.textContent=''}
      else{render(result.error==='NO_API_KEY'?'请在右键菜单的聊天设置中配置模型和 API Key。':result.error||'聊天失败，请重试。');status.textContent=''}
    }catch{if(turn===conversationVersion){render('聊天失败，请重试。');status.textContent=''}}
    finally{receiving=false;send.disabled=sharedBusy;layout()}
  };
  document.addEventListener('keydown',event=>{if(event.key==='Escape')collapse()});
  </script></body></html>`;
}
