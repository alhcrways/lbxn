import { HERO_PANEL_CSS } from './heroTheme';

export function screenHelpHtml() {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
  <title>截图问答</title><style>${HERO_PANEL_CSS}
    .panel{gap:12px}.heading{margin:0;flex:none}.heading svg{width:18px;fill:none;stroke:currentColor;stroke-width:1.8}
    .workspace{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:12px;flex:1;min-height:0}
    .card{display:flex;flex-direction:column;gap:8px;min-width:0;padding:12px}
    h2{margin:0;font-size:14px}p{margin:0}.preview-header{display:flex;justify-content:space-between;align-items:center;gap:8px}
    .preview{display:flex;align-items:center;justify-content:center;flex:1;min-height:0;background:#ece7d8;border-radius:7px;overflow:hidden}
    .preview img{display:block;width:100%;height:100%;object-fit:contain}
    .preview img[hidden]{display:none}
    form{display:grid;gap:7px;flex:none}label{font-weight:700}
    textarea{font:inherit;color:inherit;background:white;border:1px solid #947253;border-radius:7px;padding:7px;resize:vertical;min-height:52px;max-height:105px}
    textarea:focus-visible{outline:2px solid #345f72;outline-offset:2px}.hint,#status{font-size:12px;color:#6f5946}
    .primary{justify-self:start}#answer{flex:1;min-height:0;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;border-top:1px solid #94725360;padding-top:9px;user-select:text}
    #status[data-error]{color:#a04a36}
    @media(max-width:760px){.workspace{grid-template-columns:1fr;grid-template-rows:minmax(105px,.75fr) minmax(0,1fr)}.workspace>section:last-child{overflow:auto}#answer{flex:none}}
  </style></head><body><main class="panel">
  <header class="heading"><span class="emblem" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 8V4h4m10 0h4v4m0 8v4h-4M7 20H3v-4"/><circle cx="12" cy="12" r="4"/></svg></span>截图问答<button type="button" class="close" id="close" aria-label="关闭截图问答">×</button></header>
  <div class="workspace">
    <section class="card" aria-labelledby="preview-heading">
      <div class="preview-header"><h2 id="preview-heading">截图预览</h2><button type="button" class="secondary" id="retake">重新截图</button></div>
      <div class="preview"><img id="image" alt="即将发送给模型的屏幕截图" hidden><p id="empty">正在读取截图…</p></div>
    </section>
    <section class="card" aria-label="提问和分析结果">
      <form id="form">
        <label for="question">想让小新帮你看什么？</label>
        <textarea id="question" rows="2" maxlength="800" placeholder="可留空，让小新先看看。也可以问：这份简历怎么改？"></textarea>
        <p class="hint">点击分析后，截图和问题会发送给聊天设置中的模型。</p>
        <button type="submit" class="primary" id="analyze" disabled>分析截图</button>
      </form>
      <p role="status" id="status" hidden></p>
      <div id="answer" tabindex="0" aria-label="小新的分析" hidden></div>
    </section>
  </div></main><script>
    const api = window.screenHelp;
    const image = document.getElementById('image');
    const empty = document.getElementById('empty');
    const question = document.getElementById('question');
    const analyze = document.getElementById('analyze');
    const retake = document.getElementById('retake');
    const status = document.getElementById('status');
    const answer = document.getElementById('answer');
    let busy = false;
    let hasImage = false;
    let receiving = false;

    function setStatus(message, error = false) {
      status.textContent = message;
      status.hidden = !message;
      status.toggleAttribute('data-error', error);
    }

    function setBusy(value) {
      busy = value;
      analyze.disabled = busy || !hasImage;
      retake.disabled = busy;
    }

    function showCapture(capture) {
      hasImage = Boolean(capture?.image);
      if (hasImage) image.src = capture.image;
      else image.removeAttribute('src');
      image.hidden = !hasImage;
      empty.hidden = hasImage;
      empty.textContent = capture?.error || '暂时没有截图。';
    }

    async function loadCapture(capture) {
      setBusy(true);
      try {
        const result = await capture();
        if (result) {
          setStatus('');
          answer.textContent = '';
          answer.hidden = true;
          showCapture(result);
        }
      }
      catch { setStatus('未能读取截图，请重试。', true); }
      finally { setBusy(false); }
    }

    api.onChunk(delta => {
      if (!receiving) return;
      answer.hidden = false;
      answer.append(delta);
    });
    retake.onclick = () => { if (!busy) void loadCapture(api.retake); };
    document.getElementById('close').onclick = () => window.close();
    document.addEventListener('keydown', event => { if (event.key === 'Escape') window.close(); });
    document.getElementById('form').onsubmit = async event => {
      event.preventDefault();
      if (busy || !hasImage) return;
      setBusy(true);
      receiving = true;
      answer.textContent = '';
      answer.hidden = true;
      setStatus('小新正在看截图…');
      try {
        const result = await api.analyze(question.value);
        if (result.ok) {
          answer.textContent = result.response;
          answer.hidden = false;
          setStatus('');
        } else setStatus(result.error || '分析失败，请重试。', true);
      } catch { setStatus('分析失败，请重试。', true); }
      finally { receiving = false; setBusy(false); }
    };
    void loadCapture(api.preview);
  </script></body></html>`;
}
