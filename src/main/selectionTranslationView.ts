import { HERO_PANEL_CSS } from './heroTheme';
import { HERO_PALETTE } from './heroPalette';

/** 翻译打开后立即展示流式结果，原文可按需展开。 */
export function selectionTranslationHtml(selected: string) {
  const original = selected.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>选文翻译</title><style>${HERO_PANEL_CSS}
  html,body{overflow:hidden}body{padding:7px}.panel{padding:10px;gap:9px}.heading{margin:0}.heading .close{margin-left:0}
  .collapse{margin-left:auto;width:26px;height:26px;border:1.5px solid #594332;border-radius:8px;background:#fffdf3;-webkit-app-region:no-drag}
  .label,.status,summary{font-size:12px;color:#79634f}.result{flex:1;min-height:45px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;user-select:text;padding:10px;background:${HERO_PALETTE.blue};border:1.5px solid #594332;border-radius:12px 9px 14px 10px;line-height:1.6}
  .original{max-height:110px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;user-select:text;background:#fffdf3;border-radius:8px;padding:7px}
  .tools{display:flex;gap:7px;align-items:center}.status{flex:1}.error{color:#a85e50}
  </style></head><body><section class="panel">
  <header class="heading"><span class="emblem" aria-hidden="true">译</span>选文翻译<button class="collapse" id="collapse" aria-label="收起翻译" title="收起翻译">−</button><button class="close" id="close" aria-label="关闭翻译">×</button></header>
  <div class="label">翻译结果</div><div class="result" id="result" tabindex="0" aria-live="polite">正在翻译…</div>
  <details><summary>查看原文</summary><div class="original">${original}</div></details>
  <div class="tools"><span id="status" class="status" role="status">中文译为英文，其他语言译为简体中文</span><button class="secondary" id="retry" hidden>重试</button><button class="secondary" id="copy" disabled>复制</button></div>
  </section><script>
  const { ipcRenderer, clipboard } = require('electron');
  const result = document.getElementById('result'), status = document.getElementById('status');
  const retry = document.getElementById('retry'), copy = document.getElementById('copy');
  let translated = '', busy = true;
  function reset() { busy = true; translated = ''; result.textContent = '正在翻译…'; copy.disabled = true; retry.hidden = true; status.className = 'status'; status.textContent = '正在翻译'; }
  ipcRenderer.on('qa-start', (_event, mode) => { if (mode === 'translate') reset(); });
  ipcRenderer.on('qa-chunk', (_event, delta) => { if (!busy) return; translated += delta; result.textContent = translated; });
  ipcRenderer.on('qa-done', (_event, mode, full) => {
    if (mode !== 'translate') return;
    busy = false; translated = full; result.textContent = full; copy.disabled = !full; status.textContent = '翻译完成';
  });
  ipcRenderer.on('qa-error', (_event, mode, error) => {
    if (mode !== 'translate') return;
    busy = false; translated = ''; result.textContent = error === 'NO_API_KEY' ? '请先在「设置 → 聊天设置」中填写 API Key。' : error;
    status.className = 'status error'; status.textContent = '翻译失败'; retry.hidden = false;
  });
  retry.onclick = () => { if (!busy) { reset(); ipcRenderer.send('selection-qa:translate'); } };
  copy.onclick = () => { if (translated) { clipboard.writeText(translated); status.textContent = '已复制翻译结果'; } };
  document.getElementById('collapse').onclick = () => ipcRenderer.send('selection-qa:collapse');
  document.getElementById('close').onclick = () => window.close();
  </script></body></html>`;
}
