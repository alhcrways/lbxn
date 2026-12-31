import { app, BrowserWindow, ipcMain, dialog, shell, powerMonitor } from 'electron';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { ActivityLog } from './activityLog';
import { activityLogHtml } from './activityLogView';
import { ACTIVITY_IDLE_SECONDS, activityPage, validActivityDay } from '../shared/activityLog';
import { htmlDataUrl } from './desktopWindows';

export let activityLog: ActivityLog | undefined;
let activityLogWin: BrowserWindow | undefined;
let activityScreenLocked = false;
let activitySuspended = false;

export function initActivityLog() {
  if (process.platform === 'win32') {
    const loginUntil = process.argv.includes('--activity-login') ? Date.now() + 10 * 60_000 : 0;
    activityLog = new ActivityLog(join(app.getPath('userData'), 'shinchan-pet-data', 'activity'), loginUntil);
    activityLog.flush();
    const maintenance = setInterval(() => activityLog?.flush(), 60 * 60_000);
    maintenance.unref();
    app.once('will-quit', () => clearInterval(maintenance));
    powerMonitor.on('lock-screen', () => { activityScreenLocked = true; activityLog?.interrupt(); activityLog?.flush(); });
    powerMonitor.on('unlock-screen', () => { activityScreenLocked = false; });
    powerMonitor.on('suspend', () => { activitySuspended = true; activityLog?.interrupt(); activityLog?.flush(); });
    powerMonitor.on('resume', () => { activitySuspended = false; });
  }
}

export function flushActivityLog() { activityLog?.flush(); }

export function observeForegroundActivity(window: { processId: number; processName: string } | null) {
  if (activityLog?.settings.enabled) {
    const active = !activityScreenLocked && !activitySuspended && powerMonitor.getSystemIdleState(ACTIVITY_IDLE_SECONDS) === 'active';
    activityLog.observe(active && window?.processId !== process.pid ? window?.processName ?? null : null);
  }
}

function activityLoginOptions() {
  const portable = process.env.PORTABLE_EXECUTABLE_FILE;
  const path = portable && existsSync(portable) ? portable : process.execPath;
  const args = app.isPackaged ? ['--activity-login'] : [`"${app.getAppPath()}"`, '--activity-login'];
  return { path, args };
}

export function openActivityLog() {
  if (!activityLog) return;
  if (activityLogWin && !activityLogWin.isDestroyed()) { activityLogWin.focus(); return; }
  const panel = new BrowserWindow({ width: 660, height: 630, minWidth: 430, minHeight: 380, frame: false,
    show: false, backgroundColor: '#d5e9f0',
    webPreferences: { preload: join(__dirname, 'activity-log-preload.cjs'), contextIsolation: true, sandbox: true } });
  activityLogWin = panel;
  panel.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  panel.webContents.on('will-navigate', event => event.preventDefault());
  panel.on('closed', () => { if (activityLogWin === panel) activityLogWin = undefined; });
  panel.once('ready-to-show', () => { if (!panel.isDestroyed()) panel.show(); });
  void panel.loadURL(htmlDataUrl(activityLogHtml())).catch(() => { if (!panel.isDestroyed()) panel.close(); });
}

export function registerActivityLogIpc(syncForegroundMonitor: () => void) {
  const ownsActivityLog = (event: Electron.IpcMainInvokeEvent) => event.sender === activityLogWin?.webContents && event.senderFrame === event.sender.mainFrame;
  ipcMain.handle('activity-log:read', (event, day: unknown) => {
    if (!activityLog || !ownsActivityLog(event)) return null;
    return { ...activityLog.snapshot(typeof day === 'string' ? day : ''), settings: activityLog.settings,
      autoStart: app.getLoginItemSettings(activityLoginOptions()).openAtLogin };
  });
  ipcMain.handle('activity-log:configure', (event, settings: unknown) => {
    if (!activityLog || !ownsActivityLog(event)) return { ok: false, error: '请从活动记录窗口修改设置。' };
    const result = activityLog.configure(settings);
    if (!result.ok) return result;
    syncForegroundMonitor();
    const autoStart = (settings as { autoStart?: unknown }).autoStart;
    if (typeof autoStart === 'boolean') {
      try {
        const login = activityLoginOptions();
        if (app.getLoginItemSettings(login).openAtLogin !== autoStart) app.setLoginItemSettings({ ...login, openAtLogin: autoStart });
        if (app.getLoginItemSettings(login).openAtLogin !== autoStart) throw new Error('Startup setting did not stick');
      } catch { return { ok: false, error: '记录设置已保存，登录启动设置未能保存。' }; }
    }
    return result;
  });
  ipcMain.handle('activity-log:remove', async (event, day: unknown) => {
    const panel = activityLogWin;
    if (!panel || !activityLog || !ownsActivityLog(event) || !validActivityDay(day)) return { ok: false };
    const answer = await dialog.showMessageBox(panel, { type: 'question', message: `删除 ${day} 的活动记录？`,
      detail: '如果记录已开启，之后的活动会继续计入对应日期。', buttons: ['取消', '删除'], defaultId: 0, cancelId: 0 });
    if (answer.response !== 1) return { ok: true, cancelled: true };
    return { ok: activityLog.removeDay(day), error: '当天记录未能删除。' };
  });
  ipcMain.handle('activity-log:open-page', async (event, day: unknown, url: unknown) => {
    if (!activityLog || !ownsActivityLog(event) || !validActivityDay(day)) return false;
    const page = activityPage(url, '', []);
    const snapshot = activityLog.snapshot(day);
    if (!page || snapshot.day !== day || !snapshot.entries.some(item => item.kind === 'web' && item.url === page.url)) return false;
    try { await shell.openExternal(page.url); return true; } catch { return false; }
  });
}
