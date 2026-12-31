import { CHAT_MESSAGE_CSS, assistantAvatarHtml, chatMessageScript } from './chatMessageView';
import { HERO_PANEL_CSS } from './heroTheme';
import { HERO_PALETTE } from './heroPalette';
import { VOICE_TYPING_BUTTON, VOICE_TYPING_CSS, VOICE_TYPING_SCRIPT } from './voiceTypingView';
import { SLASH_MENU_CSS, slashMenuScript } from './slashCommandMenu';

/** 独立聊天小窗，支持时间线翻阅与本地历史搜索。 */
export function chatWindowHtml(avatarBase64 = '') {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>和小新聊聊</title><style>${HERO_PANEL_CSS}
  html,body{overflow:hidden}body{padding:7px}.panel{padding:10px}.heading{margin-bottom:7px;flex:none}.emblem svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
  .resize-handle{position:fixed;z-index:20;-webkit-app-region:no-drag;touch-action:none}.resize-handle.left,.resize-handle.right{top:8px;bottom:8px;width:10px;cursor:ew-resize}.resize-handle.left{left:0}.resize-handle.right{right:0}.resize-handle.top,.resize-handle.bottom{left:8px;right:8px;height:10px;cursor:ns-resize}.resize-handle.top{top:0}.resize-handle.bottom{bottom:0}
  .search-toggle{display:grid;place-items:center;flex:none;width:26px;height:26px;padding:0;border:1px solid transparent;border-radius:8px;background:transparent;-webkit-app-region:no-drag}
  .search-toggle:hover,.search-toggle[aria-expanded="true"]{border-color:#947253;background:#fffdf3}
  .search-toggle svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round}
  .history-tools:not([hidden]){display:flex;gap:5px;flex:none;margin-bottom:6px}.history-tools input{min-width:0;flex:1;padding:5px 8px;background:#fffdf3;border:1px solid #947253;border-radius:7px;color:#594332;font:inherit;font-size:11px;-webkit-app-region:no-drag}.history-tools button{flex:none;padding:3px 7px;font-size:11px}
  .reply{position:relative;display:flex;flex:1;min-height:72px;flex-direction:column;gap:7px;overflow:auto;padding:9px;background:#fffdf3;background-image:linear-gradient(#8d76650d 1px,transparent 1px),linear-gradient(90deg,#8d76650d 1px,transparent 1px);background-size:20px 20px;border:1.5px solid #594332;border-radius:12px 9px 14px 10px;user-select:text}
  #messages:not([hidden]){display:flex;flex:none;flex-direction:column;gap:8px}
  .thinking-indicator{align-self:flex-start;padding:0 2px;color:#806950;font-size:11px}
  ${CHAT_MESSAGE_CSS}
  .conversation-time{align-self:center;margin-top:6px;padding:2px 8px;border-radius:8px;background:#fffaf0;color:#806950;font-size:10px;line-height:1.4}
  .conversation-time:first-child{margin-top:0}
  .history-hint,.empty{align-self:center;color:#9a8261;font-size:10px}.search-results{flex:1;min-height:0;overflow:auto}.search-result{display:block;width:100%;margin:0 0 5px;padding:6px 8px;text-align:left;background:#fffaf0;border:1px solid #94725380;border-radius:7px;color:#594332;font:inherit;font-size:11px;white-space:pre-wrap;overflow-wrap:anywhere;cursor:pointer}.search-result time{display:block;color:#8b765f;font-size:9px}.search-result mark{background:#ffe18b;color:inherit}
  .composer{display:flex;flex:none;gap:5px;margin-top:7px;-webkit-app-region:no-drag}.composer input{min-width:0;flex:1;padding:7px 8px;background:#fffdf3;border:1.5px solid #594332;border-radius:9px 7px 10px 7px;color:#594332;-webkit-app-region:no-drag}.composer .primary{padding:6px 9px;-webkit-app-region:no-drag}.status{min-height:15px;flex:none;margin:3px 2px 0;color:#9a8261;font-size:10px}.status.error-text{color:#a85e50}
  .follow-ups{flex:none;max-height:112px;overflow:auto;margin-bottom:7px;padding:6px 8px;border:1px solid #947253;border-radius:8px;background:#fff8df;font-size:12px}.follow-ups p,.follow-ups ul{margin:0;padding:0}.follow-ups li{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:4px;overflow-wrap:anywhere}.follow-ups time{display:block;font-size:10px;color:#79634f}.follow-ups .secondary{flex:none;padding:2px 7px}.follow-ups .error-text{margin-top:4px}
  .follow-ups{--shiro-scrollbar-size:28px;--shiro-scrollbar-inset:6px}${VOICE_TYPING_CSS}
  ${SLASH_MENU_CSS}
  </style></head><body><div class="resize-handle left" data-resize="left" role="separator" aria-label="向左调整聊天框宽度"></div><div class="resize-handle right" data-resize="right" role="separator" aria-label="向右调整聊天框宽度"></div><div class="resize-handle top" data-resize="top" role="separator" aria-label="向上调整聊天框高度"></div><div class="resize-handle bottom" data-resize="bottom" role="separator" aria-label="向下调整聊天框高度"></div><section class="panel"><header class="heading"><span class="emblem" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 5h16v12H9l-5 3z"/><path d="M8 9h8M8 13h5"/></svg></span><span>和小新聊聊</span>
  <button type="button" class="search-toggle" id="search-toggle" title="搜索聊天记录" aria-label="搜索聊天记录" aria-expanded="false" aria-controls="history-tools"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4 4"/></svg></button>
  <button type="button" class="search-toggle" id="screen-help" title="截图问答" aria-label="截图问答"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8V4h4m10 0h4v4m0 8v4h-4M7 20H3v-4"/><circle cx="12" cy="12" r="4"/></svg></button>
  <button class="close" id="close" aria-label="关闭聊天">×</button></header>
  <section class="follow-ups" id="follow-ups" aria-labelledby="follow-up-heading" hidden><p id="follow-up-heading">之前提醒你的这些事，做完了吗？</p><ul id="follow-up-list"></ul><p class="error-text" id="follow-up-error" role="status"></p></section>
  <div class="history-tools" id="history-tools" hidden><input id="search" type="search" placeholder="搜索以前的聊天内容" aria-label="搜索聊天记录"><button class="secondary" id="close-search" type="button">返回聊天</button></div>
  <div class="reply" id="reply"><div class="history-hint" id="history-hint">正在读取聊天记录…</div><div class="search-results" id="search-results" hidden></div><div id="messages"></div><div class="thinking-indicator" id="thinking" role="status" hidden>小新想想</div></div>
  ${assistantAvatarHtml(avatarBase64)}
  <form class="composer" id="form"><input id="message" maxlength="200" autocomplete="off" placeholder="输入消息或 / 查看命令" aria-label="和小新聊天或输入桌面命令" title="输入 / 查看便利贴和知识仓库">${VOICE_TYPING_BUTTON}<button class="primary" id="send" type="submit">发送</button></form><div class="status" id="status" role="status"></div></section>
  </body></html>`;
}

/** 页面脚本由主进程在加载完成后执行，避免脚本文本被透明 data URL 窗口误绘制。 */
export function chatWindowScript() {
  return `
  (() => {
  const{ipcRenderer}=require('electron');const form=document.getElementById('form'),input=document.getElementById('message'),send=document.getElementById('send'),reply=document.getElementById('reply'),messagesNode=document.getElementById('messages'),hint=document.getElementById('history-hint'),search=document.getElementById('search'),results=document.getElementById('search-results'),status=document.getElementById('status');let busy=false,streamed='',history=[],visibleStart=0,pageSize=30,activeAssistant=-1;
  ${slashMenuScript()}({input,form});
  ${VOICE_TYPING_SCRIPT}
  const screenshot = document.getElementById('screen-help');
  screenshot.onclick = async () => {
    screenshot.disabled = true;
    try {
      const result = await ipcRenderer.invoke('screen-help:open');
      if (!result.ok) status.textContent = '小新暂时无法打开截图问答。';
    } catch { status.textContent = '小新暂时无法打开截图问答。'; }
    finally { screenshot.disabled = false; }
  };
  const timeFormat=new Intl.DateTimeFormat('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
  const clockFormat = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const dateFormat = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric' });
  const yearDateFormat = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' });
  const conversationGap = 5 * 60 * 1000;

  function sameDay(a, b) {
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  }

  function makeConversationTime(date, today, yesterday) {
    const time = document.createElement('time');
    time.className = 'conversation-time';
    time.dateTime = date.toISOString();
    const clock = clockFormat.format(date);
    if (sameDay(date, today)) {
      time.textContent = clock;
    } else {
      const format = date.getFullYear() === today.getFullYear() ? dateFormat : yearDateFormat;
      const day = sameDay(date, yesterday) ? '昨天' : format.format(date);
      time.textContent = day + ' ' + clock;
    }
    return time;
  }
  ${chatMessageScript(`async url => { const channel = 'quick-chat:openLink'; const opened = await ipcRenderer.invoke(channel,url).catch(()=>false); if(!opened)status.textContent='这条链接没能打开。'; }`)}
  const thinking = document.getElementById('thinking');
  function render(scrollBottom = false) {
    messagesNode.replaceChildren();
    if (!history.length) {
      hint.textContent = '想和我说什么呀？';
      hint.hidden = false;
      return;
    }
    hint.hidden = true;
    const today = new Date();
    const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
    let previousDate;
    for (let i = visibleStart; i < history.length; i++) {
      const item = history[i];
      if (i === activeAssistant && !item.content) continue;
      const date = typeof item.ts === 'number' && item.ts > 0 ? new Date(item.ts) : null;
      if (date && Number.isFinite(date.getTime())) {
        if (!previousDate || !sameDay(date, previousDate) || date - previousDate >= conversationGap) {
          messagesNode.append(makeConversationTime(date, today, yesterday));
        }
        previousDate = date;
      }
      messagesNode.append(makeMessage(item, i));
    }
    if (scrollBottom) requestAnimationFrame(() => reply.scrollTop = reply.scrollHeight);
  }
  const searchToggle = document.getElementById('search-toggle');
  const historyTools = document.getElementById('history-tools');
  let timelineScrollTop = null;

  function setSearchOpen(open) {
    const wasAtBottom = reply.scrollHeight - reply.clientHeight - reply.scrollTop < 3;
    historyTools.hidden = !open;
    searchToggle.setAttribute('aria-expanded', String(open));
    if (open) {
      if (wasAtBottom) reply.scrollTop = reply.scrollHeight;
      search.focus();
      return;
    }
    search.value = '';
    searchHistory();
    searchToggle.focus({ preventScroll: true });
  }

  function searchHistory(scrollBottom = false) {
    const query = search.value.trim().toLocaleLowerCase();
    if (query && !messagesNode.hidden) timelineScrollTop = reply.scrollTop;
    results.hidden = !query;
    messagesNode.hidden = !!query;
    thinking.hidden = !!query || !busy || !!history[activeAssistant]?.content;
    hint.hidden = !!history.length || !!query;
    if (!query) {
      render(scrollBottom);
      if (!scrollBottom && timelineScrollTop !== null) reply.scrollTop = timelineScrollTop;
      timelineScrollTop = null;
      return;
    }
    results.replaceChildren();
    const found = [];
    for (let i = history.length - 1; i >= 0; i--) {
      if (history[i].content.toLocaleLowerCase().includes(query)) found.push(i);
    }
    for (const index of found.slice(0, 100)) {
      const item = history[index];
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'search-result';
      const when = document.createElement('time');
      when.textContent = (item.role === 'user' ? '我 · ' : '小新 · ') + (item.ts ? timeFormat.format(new Date(item.ts)) : '');
      button.append(when, document.createTextNode(item.content.slice(0, 240)));
      button.onclick = () => {
        visibleStart = Math.max(0, index - pageSize + 1);
        setSearchOpen(false);
        requestAnimationFrame(() => {
          messagesNode.querySelector('[data-index="' + index + '"]')?.scrollIntoView({ block: 'center' });
        });
      };
      results.append(button);
    }
    if (!found.length || found.length > 100) {
      const summary = document.createElement('div');
      summary.className = 'empty';
      summary.textContent = found.length ? '显示最近 100 条匹配结果' : '没有找到相关聊天记录。';
      results.append(summary);
    }
    results.scrollTop = 0;
  }
  function friendly(error){if(error==='NO_API_KEY')return '先在右键菜单的“聊天设置”里填写 API Key 哦。';if(error==='BUSY')return '我还在想上一句话，等一下嘛。';return error||'聊天失败了，请重试。'}
  function minThinkTime(message){const knowledge=/(为什么|是什么|怎么|哪里|哪个|多少|介绍|解释|区别|原因|历史|地理|科学|计算|[？?])/;const emotion=/(难过|伤心|委屈|焦虑|害怕|失落|孤独|压力|生气|哭|不开心)/;if(message.length>60)return 1800;if(knowledge.test(message))return 1500;if(emotion.test(message))return 1200;return 1000}
  const followUps=document.getElementById('follow-ups'),followUpList=document.getElementById('follow-up-list'),followUpError=document.getElementById('follow-up-error');
  ipcRenderer.on('chat-reminder-follow-ups',(_event,reminders)=>{followUps.hidden=reminders.length===0;followUpError.textContent='';followUpList.replaceChildren();for(const reminder of reminders){const row=document.createElement('li'),title=document.createElement('span'),time=document.createElement('time'),done=document.createElement('button');title.textContent=reminder.title;time.textContent=timeFormat.format(new Date(reminder.dueAt));title.append(time);done.type='button';done.className='secondary';done.textContent='完成了';done.setAttribute('aria-label','标记「'+reminder.title+'」完成');done.onclick=async()=>{done.disabled=true;try{const result=await ipcRenderer.invoke('pet:completeScheduledReminder',reminder.id);if(result.ok)return;followUpError.textContent=result.error;}catch{followUpError.textContent='提醒状态保存失败，请重试。';}done.disabled=false;};row.append(title,done);followUpList.append(row);}});
  function updateAssistant(value, error = false) {
    const item = history[activeAssistant];
    if (!busy || !item || !value.trim()) return;
    item.content = value;
    thinking.hidden = true;
    let node = messagesNode.querySelector('[data-index="' + activeAssistant + '"]');
    if (!node && !messagesNode.hidden) {
      render();
      node = messagesNode.querySelector('[data-index="' + activeAssistant + '"]');
    }
    if (node) {
      node.classList.toggle('error-text', error);
      const body = node.querySelector('.message-text');
      body.replaceChildren();
      appendRich(body, value);
    }
    if (!messagesNode.hidden) reply.scrollTop = reply.scrollHeight;
  }
  ipcRenderer.on('chat-chunk', (_event, delta) => {
    if (!busy) return;
    streamed += delta;
    updateAssistant(streamed);
  });
  ipcRenderer.on('chat-done', (_event, full) => {
    if (!busy) return;
    streamed = full;
    updateAssistant(full);
  });
  ipcRenderer.on('chat-error', (_event, error) => {
    if (busy) status.textContent = friendly(error);
  });
  const resizeHandles=document.querySelectorAll('[data-resize]');let resizing=false;function endResize(){if(resizing){resizing=false;ipcRenderer.send('chat:resize-end')}}resizeHandles.forEach(edge=>{edge.addEventListener('pointerdown',event=>{if(event.button!==0)return;event.preventDefault();resizing=true;edge.setPointerCapture(event.pointerId);ipcRenderer.send('chat:resize-start',edge.dataset.resize)});edge.addEventListener('pointermove',event=>{if(resizing&&(event.buttons&1))ipcRenderer.send('chat:resize-move')});for(const name of ['pointerup','pointercancel','lostpointercapture'])edge.addEventListener(name,endResize)});window.addEventListener('blur',endResize);
  ipcRenderer.invoke('pet:getChatHistory').then(value=>{history=Array.isArray(value)?value.filter(item=>item&&typeof item.content==='string'):[];visibleStart=Math.max(0,history.length-pageSize);searchHistory(true)}).catch(()=>{hint.textContent='聊天记录读取失败。'});
  reply.onscroll = () => {
    if (search.value || reply.scrollTop >= 28 || visibleStart === 0) return;
    const oldTop = reply.scrollTop;
    const oldHeight = reply.scrollHeight;
    visibleStart = Math.max(0, visibleStart - pageSize);
    render();
    requestAnimationFrame(() => reply.scrollTop = oldTop + reply.scrollHeight - oldHeight);
  };
  searchToggle.onclick = () => setSearchOpen(historyTools.hidden);
  document.getElementById('close-search').onclick = () => setSearchOpen(false);
  search.oninput = () => searchHistory();
  window.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || historyTools.hidden) return;
    event.preventDefault();
    setSearchOpen(false);
  });
  async function sendMessage(message, minimum) {
    busy = true;
    streamed = '';
    send.disabled = true;
    input.disabled = true;
    syncVoiceInput();
    status.textContent = '';
    const start = Date.now();
    history.push(
      { role: 'user', content: message, ts: start },
      { role: 'assistant', content: '', ts: start },
    );
    activeAssistant = history.length - 1;
    visibleStart = Math.max(0, history.length - pageSize);
    searchHistory(true);
    let result;
    try {
      result = await ipcRenderer.invoke('pet:chat', message);
    } catch (error) {
      result = { ok: false, error: error?.message || '聊天异常，请重试' };
    }
    const wait = minimum - (Date.now() - start);
    if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
    if (result?.ok) {
      updateAssistant(streamed.trim() ? streamed : result.response?.trim() || '我想好啦，可是刚才忘记说什么了。');
      history[activeAssistant].ts = Date.now();
    } else {
      const message = friendly(result?.error);
      updateAssistant(message, true);
      status.textContent = message;
    }
    busy = false;
    activeAssistant = -1;
    send.disabled = false;
    input.disabled = false;
    syncVoiceInput();
    input.focus();
    searchHistory(true);
  }
  form.onsubmit=e=>{e.preventDefault();const message=input.value.trim();if(!message||busy)return;input.value='';void sendMessage(message,minThinkTime(message));};
  document.getElementById('close').onclick=()=>window.close();requestAnimationFrame(()=>input.focus());
  })();`;
}
