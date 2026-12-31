/** 选中文本后的轻量操作浮条，选文仅在主进程暂存。 */
export function askBarHtml(canTranslate = true) {
  const icon = (paths: string) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
  const button = (id: string, label: string, paths: string, disabled = false) =>
    `<button class="action ${id}" id="${id}" type="button" title="${label}" aria-label="${label}"${disabled ? ' disabled' : ''}>${icon(paths)}</button>`;
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>小新选文工具</title><style>
  *{box-sizing:border-box}html,body{width:100%;height:100%;margin:0;background:transparent}
  body{padding:6px;font:13px/1.4 "Microsoft YaHei UI","Microsoft YaHei",sans-serif;color:#594332}
  .bar{height:100%;display:flex;align-items:center;justify-content:center;gap:6px;padding:5px 8px;background:#fffdf3;border:2px solid #594332;border-radius:13px 10px 14px 10px;box-shadow:2px 3px 0 #59433235}
  .action{display:grid;place-items:center;flex:1;min-width:0;height:30px;border:1.5px solid #594332;border-radius:8px;background:#f8edc9;color:#594332;cursor:pointer;padding:4px}
  .action svg{width:19px;height:19px;display:block}.action:hover{background:#f2dfaa}.add{background:#e5edcf}.add:hover{background:#d8e5ba}
  .translate{background:#d5e7ee}.translate:hover{background:#bcd8e4}.action:disabled{opacity:.45;cursor:default}
  button:focus-visible{outline:2px solid #694907;outline-offset:2px}
  .close{flex:none;width:25px;height:28px;border:0;background:transparent;color:#866b57;padding:3px}.close:hover{color:#594332;background:#f8edc9}
  </style><body><div class="bar" role="group" aria-label="小新选文工具">
    ${button('ask', '选文问答', '<path d="M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-7l-5 3v-3H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/><path d="M9.5 9a2.5 2.5 0 1 1 4 2c-1 .7-1.5 1.2-1.5 2.5M12 16h.01"/>')}
    ${button('summary', '生成摘要', '<path d="M14 3v4a1 1 0 0 0 1 1h4M17 21H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2zM9 13h6M9 17h6"/>')}
    ${button('translate', '翻译选文', '<path d="M4 6h7M8 3l1 1M9 6c0 4-2 7-5 8M5 9c0 2 3 4 6 5M12 20l4-9 4 9M13 18h6"/>', !canTranslate)}
    ${button('add', '添加到知识库', '<path d="M12 17l-6 4V7a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v5M16 19h6M19 16v6"/>')}
    ${button('close', '关闭', '<path d="M18 6 6 18M6 6l12 12"/>')}
  </div><script>
  const { ipcRenderer } = require('electron');
  for (const action of ['ask', 'summary', 'translate', 'add', 'close']) {
    document.getElementById(action).onclick = () => ipcRenderer.send('selection-bar:' + action);
  }
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') ipcRenderer.send('selection-bar:close');
  });
  </script></body></html>`;
}
