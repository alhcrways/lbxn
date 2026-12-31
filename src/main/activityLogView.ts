import { HERO_PANEL_CSS } from './heroTheme';

export function activityLogHtml() {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:;">
  <title>小新的活动记录</title><style>${HERO_PANEL_CSS}
  h2{font-size:14px;margin:0 0 6px}p{margin:5px 0}.heading{justify-content:space-between}.toolbar,.filters,.options{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.toolbar{margin:0 0 8px}
  .toolbar>*{flex:none}.toolbar label{margin-left:auto}select,textarea{background:#fffdf3;border:1px solid #947253;border-radius:6px;color:inherit;padding:3px 6px;max-width:100%}
  main{min-height:0;overflow:auto;display:grid;align-content:start;gap:8px}.card{padding:10px}details summary{cursor:pointer;font-weight:bold}
  .settings{margin-top:8px}.settings label{display:flex;align-items:center;gap:4px}.settings .domains{align-items:stretch;flex-direction:column;margin:8px 0}.settings textarea{font:inherit;resize:vertical}
  .sites{display:flex;flex-wrap:wrap;gap:5px}.sites button{padding:2px 7px;border:1px solid #947253;border-radius:8px;background:#e5edcf}.sites button[aria-pressed=true]{background:#f8dd88}
  .filters{justify-content:space-between}table{width:100%;border-collapse:collapse;text-align:left;table-layout:fixed}td,th{padding:6px 4px;border-bottom:1px solid #b9a38955;vertical-align:top}td:nth-child(2){overflow-wrap:anywhere}th:first-child{width:70px}th:last-child{width:62px}
  .page{border:0;background:none;padding:0;text-align:left;color:#345f72;text-decoration:underline;overflow-wrap:anywhere}small,.muted{color:#79634f}#status{min-height:20px;margin:4px 0 0;color:#79634f}#status.error{color:#a85e50}
  </style></head><body><section class="panel">
    <header class="heading">小新的活动记录 <button class="close" id="close" aria-label="关闭">×</button></header>
    <div class="toolbar"><strong id="recording"></strong><button class="primary" id="toggle" type="button" disabled>开启记录</button>
      <label>日期 <select id="day" aria-label="日期"></select></label><button class="danger" id="remove" type="button" disabled>删除这天</button></div>
    <main>
      <details class="card" id="settings"><summary>记录设置</summary>
        <form id="config" class="settings"><div class="options">
          <label><input type="checkbox" id="web"> 记录 Chrome / Edge 网页</label>
          <label><input type="checkbox" id="login"> 登录 Windows 时启动小新</label></div>
          <label class="domains">排除的网站，每行一个域名<textarea id="excluded" rows="2" placeholder="example.com"></textarea></label>
          <div class="options"><button class="primary" type="submit">保存设置</button></div>
          <p class="muted">记录保存在本机，保留最近 30 天。网页记录还需在扩展中授权。</p>
        </form>
      </details>
      <section class="card"><h2 id="first-heading">最先使用的应用</h2><p id="first"></p></section>
      <section class="card"><h2>活跃网站</h2><div class="sites" id="sites"></div></section>
      <section class="card"><div class="filters"><h2>当天时间线</h2><label>查看 <select id="filter"><option value="all">全部</option><option value="app">应用</option><option value="web">网页</option></select></label></div>
        <p class="muted" id="empty" hidden></p><table id="timeline"><thead><tr><th>开始</th><th>活动</th><th>停留</th></tr></thead><tbody id="rows"></tbody></table>
      </section>
    </main><p id="status" role="status"></p>
  </section><script>
  const byId = id => document.getElementById(id);
  const clock = new Intl.DateTimeFormat('zh-CN', { hour:'2-digit', minute:'2-digit', hour12:false });
  const duration = ms => ms >= 3600000 ? Math.floor(ms / 3600000) + '小时' + Math.floor(ms / 60000 % 60) + '分' :
    ms >= 60000 ? Math.floor(ms / 60000) + '分钟' : ms >= 1000 ? Math.floor(ms / 1000) + '秒' : '不足1秒';
  let data, activeSite = '', revision = 0, busy = false;
  const say = (message, error = false) => { byId('status').textContent = message; byId('status').classList.toggle('error', error); };
  function renderRows() {
    if (!data) return;
    const filter = byId('filter').value;
    const entries = data.entries.filter(item => (filter === 'all' || item.kind === filter) && (!activeSite || item.domain === activeSite));
    byId('timeline').hidden = !entries.length;
    byId('empty').hidden = !!entries.length;
    byId('empty').textContent = activeSite ? '这天没有该网站的记录。' : '这个日期还没有符合条件的记录。';
    byId('rows').replaceChildren(...entries.reverse().map(entry => {
      const tr = document.createElement('tr');
      tr.insertCell().textContent = clock.format(entry.start);
      const label = tr.insertCell();
      if (entry.kind === 'app') label.textContent = entry.app;
      else {
        const link = document.createElement('button'); link.type = 'button'; link.className = 'page'; link.textContent = entry.title; link.title = entry.url;
        link.onclick = async () => { if (!await window.activityLog.openPage(data.day, entry.url)) say('网页未能打开。', true); };
        const domain = document.createElement('small'); domain.textContent = ' · ' + entry.domain;
        label.append(link, domain);
      }
      tr.insertCell().textContent = duration(entry.end - entry.start);
      return tr;
    }));
  }
  function renderSites() {
    byId('sites').replaceChildren(...data.sites.slice(0, 12).map(site => {
      const button = document.createElement('button'); button.type = 'button';
      button.textContent = site.domain + ' · ' + duration(site.duration) + ' · ' + site.visits + '次';
      button.setAttribute('aria-pressed', String(activeSite === site.domain));
      button.onclick = () => {
        activeSite = activeSite === site.domain ? '' : site.domain;
        byId('filter').value = activeSite ? 'web' : 'all';
        renderSites(); renderRows();
      };
      return button;
    }));
    if (!data.sites.length) byId('sites').textContent = '这天还没有网页记录。';
  }
  async function refresh(loadSettings = false) {
    const check = ++revision;
    try {
      const next = await window.activityLog.read(byId('day').value);
      if (!next || check !== revision) return;
      data = next;
      byId('recording').textContent = data.settings.enabled ? '正在记录' : '已暂停';
      byId('toggle').textContent = data.settings.enabled ? '暂停记录' : '开启记录';
      byId('toggle').disabled = busy;
      byId('remove').disabled = busy || !data.entries.length;
      byId('day').replaceChildren(...data.available.map(key => new Option(key, key)));
      byId('day').value = data.day;
      if (loadSettings) {
        byId('web').checked = data.settings.web;
        byId('login').checked = data.autoStart;
        byId('excluded').value = data.settings.excluded.join('\\n');
      }
      byId('first-heading').textContent = data.fromLogin ? '登录后最先使用的应用' : '当天最先记录的应用';
      byId('first').textContent = data.firstApps.length ? data.firstApps.join(' → ') : '这天还没有应用记录。';
      if (!data.sites.some(site => site.domain === activeSite)) activeSite = '';
      renderSites(); renderRows();
    } catch { say('活动记录暂时无法读取。', true); }
  }
  async function change(action, message, loadSettings = false) {
    if (busy || !data) return;
    busy = true; byId('toggle').disabled = true; byId('remove').disabled = true;
    try {
      const result = await action();
      say(result?.cancelled ? '' : result?.ok ? message : result?.error || '操作未能完成。', !result?.ok);
    } catch { say('操作未能完成。', true); }
    finally { busy = false; await refresh(loadSettings); }
  }
  byId('toggle').onclick = () => change(() => window.activityLog.configure({ ...data.settings, enabled: !data.settings.enabled }), data.settings.enabled ? '已暂停记录。' : '已开启记录。');
  byId('config').onsubmit = event => {
    event.preventDefault();
    change(() => window.activityLog.configure({ ...data.settings, web: byId('web').checked,
      excluded: byId('excluded').value.split(/[\\s,，;；]+/).filter(Boolean), autoStart: byId('login').checked }), '设置已保存。', true);
  };
  byId('remove').onclick = () => change(() => window.activityLog.remove(data.day), '已删除当天记录。');
  byId('day').onchange = () => { activeSite = ''; void refresh(); };
  byId('filter').onchange = () => { activeSite = ''; renderSites(); renderRows(); };
  byId('close').onclick = () => window.close();
  void refresh(true);
  setInterval(() => { if (!busy && document.hasFocus() && document.activeElement !== byId('day')) void refresh(); }, 15000);
  </script></body></html>`;
}
