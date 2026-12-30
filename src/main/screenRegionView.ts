export function screenRegionHtml() {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
  <title>框选截图区域</title><style>
    *{box-sizing:border-box}html,body{width:100%;height:100%;margin:0;overflow:hidden;font:14px system-ui,"Microsoft YaHei",sans-serif}
    #stage{position:absolute;inset:0;overflow:hidden;background:#171717;cursor:crosshair;touch-action:none;user-select:none}
    #screen{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;user-select:none}
    #shade{position:absolute;inset:0;background:rgba(0,0,0,.38);pointer-events:none}
    #selection{position:absolute;border:2px solid #ffcf59;box-shadow:0 0 0 9999px rgba(0,0,0,.38);pointer-events:none}
    #tools{position:absolute;bottom:24px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:12px;padding:10px 14px;border-radius:10px;background:#242424;color:white;box-shadow:0 3px 14px #0006;white-space:nowrap}
    button{font:inherit;color:inherit;border:1px solid #777;border-radius:6px;background:#393939;padding:6px 12px;cursor:pointer}
    button:focus-visible{outline:2px solid #ffcf59;outline-offset:2px}#confirm{background:#ffcf59;color:#242424;border-color:#ffcf59;font-weight:700}button:disabled{opacity:.45;cursor:default}
    [hidden]{display:none!important}
  </style></head><body>
  <div id="stage" aria-label="拖动鼠标选择截图区域"><img id="screen" alt="" draggable="false"><div id="shade"></div><div id="selection" hidden></div></div>
  <div id="tools"><span id="hint" role="status">拖动鼠标框选区域，按 Esc 取消</span><button id="cancel" type="button">取消</button><button id="confirm" type="button" disabled>确认截图</button></div>
  <script>
    const api = window.screenRegion;
    const stage = document.getElementById('stage');
    const selection = document.getElementById('selection');
    const shade = document.getElementById('shade');
    const hint = document.getElementById('hint');
    const confirm = document.getElementById('confirm');
    let start, region, pointer, done = false;
    const point = event => ({x: Math.max(0, Math.min(1, event.clientX / stage.clientWidth)), y: Math.max(0, Math.min(1, event.clientY / stage.clientHeight))});
    function draw(end) {
      const x = Math.min(start.x, end.x), y = Math.min(start.y, end.y);
      const width = Math.abs(end.x - start.x), height = Math.abs(end.y - start.y);
      region = {x, y, width, height};
      selection.style.left = x * 100 + '%'; selection.style.top = y * 100 + '%';
      selection.style.width = width * 100 + '%'; selection.style.height = height * 100 + '%';
      selection.hidden = false; shade.hidden = true;
      const w = Math.round(width * stage.clientWidth), h = Math.round(height * stage.clientHeight);
      hint.textContent = w + ' × ' + h + '，可重新框选';
      confirm.disabled = w < 2 || h < 2;
    }
    stage.addEventListener('pointerdown', event => {
      if (done || event.button !== 0 || pointer !== undefined) return;
      event.preventDefault(); pointer = event.pointerId; start = point(event);
      stage.setPointerCapture(pointer); draw(start);
    });
    stage.addEventListener('pointermove', event => { if (event.pointerId === pointer) draw(point(event)); });
    stage.addEventListener('pointerup', event => {
      if (event.pointerId !== pointer) return;
      draw(point(event)); pointer = undefined;
      if (confirm.disabled) { region = undefined; selection.hidden = true; shade.hidden = false; hint.textContent = '拖动鼠标框选区域，按 Esc 取消'; }
    });
    stage.addEventListener('pointercancel', () => { pointer = undefined; region = undefined; selection.hidden = true; shade.hidden = false; confirm.disabled = true; hint.textContent = '拖动鼠标框选区域，按 Esc 取消'; });
    async function finish(value) {
      if (done) return;
      done = true;
      try { if (await api.finish(value)) return; } catch {}
      done = false;
      if (value !== null) { region = undefined; selection.hidden = true; shade.hidden = false; confirm.disabled = true; hint.textContent = '请重新框选区域，按 Esc 取消'; }
    }
    confirm.onclick = () => { if (region && !confirm.disabled) finish(region); };
    document.getElementById('cancel').onclick = () => finish(null);
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); finish(null); }
      if (event.key === 'Enter' && pointer === undefined && region && !confirm.disabled) { event.preventDefault(); finish(region); }
    });
    api.image().then(image => { if (image) document.getElementById('screen').src = image; else finish(null); }).catch(() => finish(null));
  </script></body></html>`;
}
