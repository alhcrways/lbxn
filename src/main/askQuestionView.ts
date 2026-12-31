import { HERO_PANEL_CSS } from './heroTheme';
import { HERO_PALETTE } from './heroPalette';
import { VOICE_TYPING_BUTTON, VOICE_TYPING_CSS, VOICE_TYPING_SCRIPT } from './voiceTypingView';

function escapeHtml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** 独立的选文问答与摘要窗口。 */
export function askQuestionHtml(selected: string) {
  const context = escapeHtml(selected);
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>询问小新</title><style>${HERO_PANEL_CSS}
  html,body{overflow:hidden}body{padding:7px}.panel{padding:10px;gap:8px}.heading{margin-bottom:0}.heading .close{margin-left:0}
  .collapse{margin-left:auto;width:26px;height:26px;border:1.5px solid #594332;border-radius:8px;background:#fffdf3;cursor:pointer;-webkit-app-region:no-drag}.collapse:hover{background:#f8edc9}
  .context-label{font-size:11px;color:#79634f}
  .context{flex:none;max-height:145px;overflow:auto;padding:9px;background:#fffdf3;border:1.5px solid #9a8261;border-radius:10px 8px 12px 9px;white-space:pre-wrap;overflow-wrap:anywhere;color:#665446;line-height:1.5;user-select:text}
  .question{display:flex;gap:6px;flex:none;margin-top:2px}.question input{min-width:0;flex:1;padding:8px;background:#fffdf3;border:1.5px solid #594332;border-radius:9px 7px 10px 7px;color:#594332;-webkit-app-region:no-drag}.question button{padding:6px 9px;flex:none}
  .answer{flex:1;min-height:48px;overflow:auto;padding:10px;background:${HERO_PALETTE.blue};border:1.5px solid #594332;border-radius:12px 9px 14px 10px;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.6;user-select:text}
  .answer.empty{color:#79634f}.actions{display:flex;align-items:center;flex:none;gap:8px}.actions[hidden]{display:none}
  .status,.save-status{color:#79634f;font-size:11px}.status{flex:none;min-height:16px;margin:0 2px}.error-text{color:#a85e50}
  ${VOICE_TYPING_CSS}
  </style></head><body><section class="panel">
    <header class="heading"><span class="emblem" aria-hidden="true">？</span>询问小新<button class="collapse" id="collapse" aria-label="收起问答面板" title="收起面板">−</button><button class="close" id="close" aria-label="关闭问答">×</button></header>
    <div class="context-label">你选中的内容（作为参考）</div>
    <div class="context" id="context">${context}</div>
    <div class="answer empty" id="answer">输入任何问题，小新都会尽力回答，也会结合上面的内容。</div>
    <div class="actions" id="actions" hidden>
      <button class="secondary" id="retry-summary" type="button" hidden>重试摘要</button>
      <button class="secondary" id="save-summary" type="button" hidden>保存原文和摘要</button>
      <span class="save-status" id="save-status" role="status"></span>
    </div>
    <form class="question" id="form"><input id="question" maxlength="500" autocomplete="off" placeholder="例如：这段内容的核心观点是什么？也可以问其他问题" aria-label="向小新提问">${VOICE_TYPING_BUTTON}<button class="primary" id="send" type="submit">询问</button></form>
    <div class="status" id="status" role="status"></div>
  </section><script>
  const { ipcRenderer } = require('electron');
  const form = document.getElementById('form');
  const input = document.getElementById('question');
  const send = document.getElementById('send');
  const answer = document.getElementById('answer');
  const status = document.getElementById('status');
  const actions = document.getElementById('actions');
  const retrySummary = document.getElementById('retry-summary');
  const saveSummary = document.getElementById('save-summary');
  const saveStatus = document.getElementById('save-status');
  let busy = false;
  let streamed = '';
  ${VOICE_TYPING_SCRIPT}

  function show(value, className = 'answer') {
    answer.textContent = value;
    answer.className = className;
    answer.scrollTop = answer.scrollHeight;
  }

  function setBusy(value) {
    busy = send.disabled = input.disabled = retrySummary.disabled = value;
    syncVoiceInput();
  }

  ipcRenderer.on('qa-start', (_event, mode) => {
    setBusy(true);
    streamed = '';
    show(mode === 'summary' ? '小新正在整理摘要…' : '小新正在思考…', 'answer empty');
    status.textContent = '';
  });
  ipcRenderer.on('qa-chunk', (_event, delta) => {
    streamed += delta;
    show(streamed);
  });
  ipcRenderer.on('qa-done', (_event, mode, full) => {
    show(full);
    setBusy(false);
    if (mode === 'summary') {
      actions.hidden = false;
      retrySummary.hidden = true;
      saveSummary.hidden = false;
    }
    status.textContent = mode === 'summary' ? '摘要已生成，可以继续提问。' : '还可以继续追问。';
  });
  ipcRenderer.on('qa-error', (_event, mode, error) => {
    setBusy(false);
    show(error === 'NO_API_KEY' ? '请先在“设置 → 聊天设置”中填写 API Key。' : error, 'answer error-text');
    if (mode === 'summary') {
      actions.hidden = false;
      retrySummary.hidden = false;
    }
    status.textContent = mode === 'summary' ? '摘要生成失败。' : '问答失败。';
  });

  form.onsubmit = event => {
    event.preventDefault();
    const question = input.value.trim();
    if (!question || busy) return;
    setBusy(true);
    ipcRenderer.send('selection-qa:submit', question);
  };
  retrySummary.onclick = () => {
    if (busy) return;
    setBusy(true);
    ipcRenderer.send('selection-qa:summary');
  };
  saveSummary.onclick = async () => {
    saveSummary.disabled = true;
    try {
      const result = await ipcRenderer.invoke('selection-qa:save-summary');
      if (result.ok) {
        saveSummary.hidden = true;
        saveStatus.textContent = '原文和摘要已存入知识库';
        return;
      }
      saveStatus.textContent = result.error;
    } catch {
      saveStatus.textContent = '保存失败，请重试。';
    }
    saveSummary.disabled = false;
  };
  document.getElementById('collapse').onclick = () => ipcRenderer.send('selection-qa:collapse');
  document.getElementById('close').onclick = () => window.close();
  requestAnimationFrame(() => { if (!busy) input.focus(); });
  </script></body></html>`;
}
