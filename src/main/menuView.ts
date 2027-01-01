import { HERO_PALETTE } from './heroPalette';
import { RELEASE_FEATURES } from '../shared/releaseFeatures';
import { ACTIVITY_LABELS, type WindowActivityState } from '../shared/windowActivity';

type MenuItem = [command: string, icon: string, label: string];

export const CONTROL_MENU_SIZE = { width: 224, height: 530 };

export function controlMenuHtml(walkingEnabled = true, intervalMinutes = 60, activity: WindowActivityState = {
  enabled: true, supported: true, available: false, activity: 'default',
}, folderCleanupEnabled = false, selectionShortcuts: readonly string[] = ['Ctrl+Q']) {
  const activitySummary = !activity.supported ? '当前系统暂不支持' : !activity.enabled ? '已关闭' :
    activity.available ? ACTIVITY_LABELS[activity.activity] : '等待窗口识别…';
  const icons = {
    friends: '<svg viewBox="0 0 24 24"><path d="M3 6h18v14H3zM3 6l9 7 9-7"/></svg>',
    note: '<svg viewBox="0 0 24 24"><path d="M5 4h11l3 3v13H5z"/><path d="M15 4v4h4M8 12h8M8 16h6"/></svg>',
    knowledge: '<svg viewBox="0 0 24 24"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21z"/><path d="M4 5.5v15M8 7h8M8 11h8M8 15h5"/></svg>',
    passthrough: '<svg viewBox="0 0 24 24"><path d="M5 4l13 8-6 2-3 6z"/><path d="M14 14l4 5"/></svg>',
    settings: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 3v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2.1 2.1m8.6 8.6 2.1 2.1m0-12.8-2.1 2.1M7.7 16.3l-2.1 2.1"/></svg>',
    walking: '<svg viewBox="0 0 24 24"><path d="M8 4l3 3-2 5 5 2 2 6M9 12l-4 7M11 7l5 3 4-2"/></svg>',
    chat: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M8 10h8M8 14h5"/></svg>',
    screenshot: '<svg viewBox="0 0 24 24"><path d="M3 8V4h4m10 0h4v4m0 8v4h-4M7 20H3v-4"/><circle cx="12" cy="12" r="4"/></svg>',
    activity: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4M4.9 4.9l2.8 2.8m8.6 8.6 2.8 2.8m0-14.2-2.8 2.8m-8.6 8.6-2.8 2.8"/></svg>',
    quit: '<svg viewBox="0 0 24 24"><path d="M12 20S4 15.6 4 9.5A4.5 4.5 0 0 1 12 6a4.5 4.5 0 0 1 8 3.5C20 15.6 12 20 12 20z"/></svg>',
  };
  const primary: MenuItem[] = [
    ...(RELEASE_FEATURES.growth ? [['growth', '<svg viewBox="0 0 24 24"><path d="M8 8h8v10H8zM9 8c-2-3 2-5 3 0m3 0c2-3-2-5-3 0M6 11h12"/></svg>', '养成系统'] as MenuItem] : []),
  ];
  const button = ([command, icon, label]: MenuItem, extra = '') => `<button class="item ${extra}" data-command="${command}"><span class="icon" aria-hidden="true">${icon}</span>${label}</button>`;
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>春日部控制台</title><style>
    head,head *,style,script,title,meta,link{display:none!important}*[hidden]{display:none!important}*{box-sizing:border-box;margin:0;padding:0}html,body{width:100%;height:100%;overflow:auto}body{padding:6px;background:transparent;color:#594332;font:13px/1.5 "Microsoft YaHei UI","Microsoft YaHei",sans-serif;cursor:default}
    .menu{padding:8px;background:${HERO_PALETTE.blue};border:2.5px solid #594332;border-radius:18px 14px 20px 16px;box-shadow:0 3px 0 #59433230}.view{display:flex;flex-direction:column}header{display:flex;align-items:center;gap:7px;margin:0 0 5px;font-weight:700;letter-spacing:1px;color:#594332;user-select:none;-webkit-app-region:drag;cursor:move}.close{margin-left:auto;flex:none;width:26px;height:26px;border:1.5px solid #594332;border-radius:8px;background:#fffdf3;color:#594332;font-size:20px;line-height:1;cursor:pointer;-webkit-app-region:no-drag}.close:hover{background:#f8edc9}.close:focus-visible{outline:2px solid ${HERO_PALETTE.focus};outline-offset:2px}
    .badge{display:grid;place-items:center;flex:none;width:28px;height:28px;background:${HERO_PALETTE.yellow};border:1.5px solid #594332;border-radius:10px 7px 11px 8px;transform:rotate(-5deg)}.badge svg{width:25px;height:25px}.item{display:flex;align-items:center;gap:8px;min-height:36px;padding:5px 7px;margin-top:5px;border-radius:10px 8px 12px 8px;font:inherit;color:#594332;cursor:pointer;border:1.5px solid #594332;background:#fffdf3;width:100%;text-align:left;box-shadow:0 2px 0 #59433220}.item:hover{background:#f8edc9}.item:focus-visible{background:#f8edc9;outline:2px solid ${HERO_PALETTE.focus};outline-offset:2px}.icon{display:grid;place-items:center;flex:none;width:21px;height:21px;background:${HERO_PALETTE.yellow};color:#594332;border:1.5px solid #594332;border-radius:7px 5px 8px 6px}.icon svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}.item:nth-of-type(2n) .icon{background:${HERO_PALETTE.green};color:#594332}
    .size-row{display:flex;gap:4px;margin-top:6px;align-items:center}.size-row>span{white-space:nowrap}.size-row button{flex:1;border:1.5px solid #594332;border-radius:5px;background:#fffdf3;height:26px;font:inherit;color:#594332;cursor:pointer}.size-row button:hover{background:#f8edc9}.size-row button:nth-of-type(2){flex:2}.back{border:1.5px solid #594332;border-radius:7px;background:#fffdf3;width:26px;height:26px;font-size:17px;cursor:pointer;-webkit-app-region:no-drag}.back:hover{background:#f8edc9}
    .reminder-item{cursor:default;gap:8px;align-items:flex-start}.reminder-body{flex:1;min-width:0}.reminder-heading{display:flex;align-items:center;justify-content:space-between;gap:4px;font-size:12px;white-space:nowrap}.reminder-switch{position:relative;flex:none;width:28px;height:16px;border:1px solid #947253;border-radius:12px;background:#d8cec0;cursor:pointer}.reminder-switch::after{content:'';position:absolute;top:2px;left:2px;width:10px;height:10px;border-radius:50%;background:#fffdf3;box-shadow:0 1px 2px #59433240;transition:transform .15s}.reminder-switch[aria-checked=true]{background:#72955f}.reminder-switch[aria-checked=true]::after{transform:translateX(12px)}.reminder-switch:focus-visible{outline:2px solid ${HERO_PALETTE.focus};outline-offset:2px}.reminder-interval{display:flex;align-items:center;gap:4px;margin-top:5px;font-size:11px;white-space:nowrap}.reminder-interval input{width:52px;min-width:0;padding:2px 3px;border:1px solid #b8a48c;border-radius:4px;color:inherit;background:#fff;font:inherit}.reminder-status{font-size:10px;color:#a84d3c;white-space:normal}.reminder-status:empty{display:none} .activity-status{font-size:10px;line-height:1.4;color:#79634f;margin-top:2px}.reminder-switch:disabled{opacity:.5;cursor:default}.shortcuts{display:grid;grid-template-columns:1fr auto;gap:2px 8px;margin-top:7px;padding:5px 3px 0;border-top:1px solid #9bb8be;color:#594332;font-size:11px;line-height:1.4}.shortcuts kbd{font:inherit;white-space:nowrap}.danger{margin-top:5px;background:#fff1ed;color:#a85e50}.danger .icon{background:${HERO_PALETTE.red}!important;color:#594332}.danger:hover{background:#f5dfd6}
    .connection-row{display:flex;gap:4px}.connection-row .item{flex:1;min-width:0;gap:4px;padding-inline:5px;white-space:nowrap}
    #context-view{overflow-y:auto;max-height:calc(100vh - 42px);padding-right:2px}.context-description{padding:6px 3px;color:#79634f;font-size:10px;line-height:1.5}.context-label{display:block;padding:4px 3px 2px;font-size:11px}.context-excluded{width:100%;height:76px;resize:vertical;border:1.5px solid #b8a48c;border-radius:8px;background:#fffdf3;color:#594332;padding:6px;font:11px/1.45 "Microsoft YaHei UI","Microsoft YaHei",sans-serif}.context-excluded:focus-visible{outline:2px solid ${HERO_PALETTE.focus};outline-offset:1px}.context-actions{display:flex;align-items:center;gap:8px;margin-top:6px}.context-actions .item{width:auto;min-width:65px;justify-content:center;margin:0;padding:3px 8px}.context-state{flex:1;min-width:0;color:#79634f;font-size:10px;line-height:1.4}
    @media (max-height: 355px){
      body{padding:4px}.menu{padding:6px}header{margin-bottom:3px}
      .item{margin-top:3px;padding-block:3px}.icon{width:20px;height:20px}
      .size-row{margin-top:4px}.shortcuts{margin-top:5px;padding-top:3px}
    }
  </style></head><body><div class="menu">
  <section id="main-view" class="view"><header><span class="badge" aria-hidden="true"><svg viewBox="0 0 32 32" fill="none"><path d="M16 3l4 9 10 3-8 6-1 9-8-6-9 1 3-9-4-6 10 1z" fill="${HERO_PALETTE.blue}" stroke="#594332" stroke-width="1.6" stroke-linejoin="round"/><path d="M21 10l4-7" stroke="#594332" stroke-width="4" stroke-linecap="round"/><path d="M21 10l4-7" stroke="${HERO_PALETTE.red}" stroke-width="2" stroke-linecap="round"/><ellipse cx="12" cy="15" rx="3.5" ry="4.5" fill="${HERO_PALETTE.yellow}" stroke="#594332" stroke-width="1.4"/><ellipse cx="20" cy="18" rx="4.5" ry="3.5" fill="${HERO_PALETTE.yellow}" stroke="#594332" stroke-width="1.4"/></svg></span><span>春日部控制台</span><button class="close" data-command="close-menu" aria-label="关闭面板" title="关闭面板">×</button></header>
    ${button(['friends', icons.friends, '好友消息'])}
    ${button(['knowledge', icons.knowledge, '知识仓库'])}
    ${button(['screen-help', icons.screenshot, '截图问答'])}
    <section class="item reminder-item" aria-label="窗口联动设置"><span class="icon">${icons.activity}</span><div class="reminder-body"><div class="reminder-heading"><span>随窗口切换姿态</span><button id="activity-toggle" class="reminder-switch" type="button" role="switch" aria-label="随窗口切换姿态" aria-checked="${activity.enabled}" ${activity.supported ? '' : 'disabled'} title="仅在本机读取应用名和窗口标题"></button></div><div id="activity-status" class="activity-status" role="status">${activitySummary}</div><div id="activity-error" class="reminder-status" role="alert"></div></div></section>
    <section class="item reminder-item" aria-label="重复文件夹整理"><span class="icon">⌘</span><div class="reminder-body"><div class="reminder-heading"><span>自动整理重复文件夹</span><button id="folder-cleanup-toggle" class="reminder-switch" type="button" role="switch" aria-label="自动整理重复文件夹" aria-checked="${folderCleanupEnabled}" title="同一路径超过 2 个资源管理器窗口时关闭多余窗口"></button></div><div id="folder-cleanup-status" class="activity-status" role="status">${folderCleanupEnabled ? '已开启' : '已关闭'}</div><div id="folder-cleanup-error" class="reminder-status" role="alert"></div></div></section>
    ${button(['note', icons.note, '便利贴'])}
    ${button(['llmconfig', icons.chat, '聊天设置'])}
    <form id="reminder-settings" class="item reminder-item" aria-label="护眼走动提醒"><span class="icon">${icons.walking}</span><div class="reminder-body"><div class="reminder-heading"><span>护眼走动提醒</span><button class="reminder-switch" type="button" role="switch" aria-label="护眼走动提醒" aria-checked="${walkingEnabled}" data-command="toggle-walking" title="开启或关闭护眼提醒"></button></div><label class="reminder-interval" for="reminder-minutes">累计使用<input id="reminder-minutes" aria-label="提醒间隔（分钟）" title="空闲满 2 分钟、锁屏和休眠时暂停计时。修改后自动保存" type="number" min="1" max="1440" step="1" required value="${intervalMinutes}">分钟</label><div id="reminder-status" class="reminder-status" role="status"></div></div></form>
    ${button(['passthrough', icons.passthrough, '鼠标穿透'])}
    <button class="item danger" data-command="quit"><span class="icon">${icons.quit}</span>退出</button>
    <div class="size-row" aria-label="桌宠大小"><span>桌宠大小</span><button data-command="size-smaller" aria-label="缩小桌宠">−</button><button data-command="size-reset">默认</button><button data-command="size-larger" aria-label="放大桌宠">＋</button></div>
</section><section id="settings-view" hidden></section></div></body></html>`;
}

export function controlMenuScript() {
  return `(() => {
    const { ipcRenderer } = require('electron');
    const mainView = document.getElementById('main-view'), settingsView = document.getElementById('settings-view');
    const showView = () => {};
    document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => showView(button.dataset.view)));
    const input = document.getElementById('reminder-minutes'), status = document.getElementById('reminder-status');
    const activityToggle = document.getElementById('activity-toggle'), activityStatus = document.getElementById('activity-status'), activityError = document.getElementById('activity-error');
    const folderToggle = document.getElementById('folder-cleanup-toggle'), folderStatus = document.getElementById('folder-cleanup-status'), folderError = document.getElementById('folder-cleanup-error');
    const activityLabels = ${JSON.stringify(ACTIVITY_LABELS)}; let activitySupported = !activityToggle.disabled;
    ipcRenderer.on('window-activity-state', (_event, state) => { activitySupported = state.supported; activityToggle.setAttribute('aria-checked', String(state.enabled)); activityToggle.disabled = !state.supported; activityStatus.textContent = !state.supported ? '当前系统暂不支持' : !state.enabled ? '已关闭' : state.available ? activityLabels[state.activity] : '等待窗口识别…'; });
    activityToggle.addEventListener('click', async () => { activityToggle.disabled = true; activityError.textContent = ''; try { const result = await ipcRenderer.invoke('window-activity:configure', activityToggle.getAttribute('aria-checked') !== 'true'); if (!result.ok) activityError.textContent = result.error || '保存失败，请重试'; } catch { activityError.textContent = '保存失败，请重试'; } finally { activityToggle.disabled = !activitySupported; } });
    ipcRenderer.on('folder-cleanup-state', (_event, state) => { folderToggle.setAttribute('aria-checked', String(state.enabled)); folderToggle.disabled = !state.supported; folderStatus.textContent = !state.supported ? '当前系统不支持' : !state.enabled ? '已关闭' : state.available ? '已开启，正在监控' : '已开启，等待监控'; });
    folderToggle.addEventListener('click', async () => { folderToggle.disabled = true; folderError.textContent = ''; try { const result = await ipcRenderer.invoke('folder-cleanup:configure', folderToggle.getAttribute('aria-checked') !== 'true'); if (!result.ok) folderError.textContent = result.error || '保存失败，请重试'; } catch { folderError.textContent = '保存失败，请重试'; } finally { folderToggle.disabled = false; } });
    document.querySelectorAll('[data-command]').forEach(button => button.addEventListener('click', () => ipcRenderer.send('menu-cmd', button.dataset.command)));
    ipcRenderer.on('walking-state', (_event, state) => document.querySelector('[data-command="toggle-walking"]').setAttribute('aria-checked', String(state.enabled)));
    let savedValue = Number(input.value), revision = 0;
    async function saveInterval() { if (!input.checkValidity()) { input.reportValidity(); return; } const minutes = Number(input.value); if (minutes === savedValue) return; const current = ++revision; try { const result = await ipcRenderer.invoke('walking:configure', minutes); if (current !== revision) return; if (result.ok) { savedValue = minutes; status.textContent = ''; } else status.textContent = result.error || '保存失败，请重试'; } catch { if (current === revision) status.textContent = '保存失败，请重试'; } }
    input.addEventListener('change', saveInterval); document.getElementById('reminder-settings').addEventListener('submit', event => { event.preventDefault(); void saveInterval(); });
    document.addEventListener('keydown', event => { if (event.key === 'Escape') { ipcRenderer.send('menu-cmd', 'close-menu'); } });
  })();`;
}
