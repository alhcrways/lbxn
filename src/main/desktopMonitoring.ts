import { app, ipcMain, shell } from 'electron';
import { join } from 'node:path';
import { readFileSync, writeFileSync } from 'node:fs';
import { ForegroundWindowMonitor } from './foregroundWindow';
import { closeFolderWindows, FolderWindowMonitor, type FolderWindow } from './folderWindowMonitor';
import { WindowActivityTracker } from './windowActivity';
import { type WindowActivityState } from '../shared/windowActivity';
import { desktopWindows } from './desktopWindows';
import { activityLog, observeForegroundActivity } from './activityLogRuntime';
import { observeBreakForeground } from './breakReminderRuntime';

const activityTracker = new WindowActivityTracker(process.pid);
export const windowActivityState: WindowActivityState = {
  enabled: true, supported: process.platform === 'win32', available: false, activity: 'default',
};
let lastWindowActivityState = '';
function publishWindowActivity() {
  const serialized = JSON.stringify(windowActivityState);
  if (serialized === lastWindowActivityState) return;
  lastWindowActivityState = serialized;
  desktopWindows.pet?.webContents.send('window-activity-state', { ...windowActivityState });
  desktopWindows.menu?.webContents.send('window-activity-state', { ...windowActivityState });
}
const windowMonitor = new ForegroundWindowMonitor(window => {
  if (windowActivityState.enabled) {
    windowActivityState.activity = activityTracker.observe(window);
    publishWindowActivity();
  }
  observeForegroundActivity(window);
  observeBreakForeground(window && window.processId !== process.pid ? window.processName : null);
}, available => {
  windowActivityState.available = windowActivityState.enabled && available;
  if (!available) { activityTracker.reset(); windowActivityState.activity = 'default'; }
  if (!available) { activityLog?.interrupt(); observeBreakForeground(null); }
  publishWindowActivity();
});

export function syncForegroundMonitor() {
  if (windowActivityState.enabled || activityLog?.settings.enabled) windowMonitor.start();
  else windowMonitor.stop();
}
export const folderCleanupState = {
  enabled: false,
  supported: process.platform === 'win32',
  available: false,
};

let folderCleanupBusy = false;
const duplicateFolderSamples = new Map<string, { signature: string; count: number }>();
let lastFolderCleanupState = '';
function publishFolderCleanupState() {
  const serialized = JSON.stringify(folderCleanupState);
  if (serialized === lastFolderCleanupState) return;
  lastFolderCleanupState = serialized;
  desktopWindows.menu?.webContents.send('folder-cleanup-state', { ...folderCleanupState });
}
function canonicalFolderPath(path: string) {
  const normalized = path.trim().replace(/[\\/]+$/, '');
  if (/^[a-zA-Z]:$/.test(normalized)) return `${normalized}\\`.toLowerCase();
  return (normalized || path.trim()).toLowerCase();
}
function inspectDuplicateFolders(windows: FolderWindow[]) {
  if (!folderCleanupState.enabled || folderCleanupBusy) return;
  const groups = new Map<string, FolderWindow[]>();
  for (const window of windows) {
    const key = canonicalFolderPath(window.path);
    const group = groups.get(key) || [];
    group.push(window);
    groups.set(key, group);
  }
  for (const [path, group] of groups) {
    if (group.length < 3) {
      duplicateFolderSamples.delete(path);
      continue;
    }
    const ordered = [...group].sort((a, b) => Number(b.foreground) - Number(a.foreground) || a.hwnd - b.hwnd);
    const signature = ordered.map(item => item.hwnd).join(',');
    const previous = duplicateFolderSamples.get(path);
    const sample = previous && previous.signature === signature ? { signature, count: previous.count + 1 } : { signature, count: 1 };
    duplicateFolderSamples.set(path, sample);
    if (sample.count < 2) continue;
    duplicateFolderSamples.delete(path);
    const closing = ordered.slice(2).map(item => item.hwnd);
    folderCleanupBusy = true;
    void closeFolderWindows(closing).catch(error => console.warn('[folder-cleanup] close failed', error)).finally(() => { folderCleanupBusy = false; });
    break;
  }
}
const folderWindowMonitor = new FolderWindowMonitor(inspectDuplicateFolders, available => {
  folderCleanupState.available = available;
  publishFolderCleanupState();
});
function loadWindowActivitySettings() {
  try {
    const value = JSON.parse(readFileSync(join(app.getPath('userData'), 'pet-window-activity.json'), 'utf8'));
    if (typeof value.enabled === 'boolean') windowActivityState.enabled = value.enabled;
  } catch { /* 默认开启；窗口标题不写入设置或日记。 */ }
}
export function configureWindowActivity(enabled: boolean, onChange: () => void) {
  if (typeof enabled !== 'boolean' || !windowActivityState.supported) return { ok: false, error: '当前系统暂不支持窗口联动' };
  try { writeFileSync(join(app.getPath('userData'), 'pet-window-activity.json'), JSON.stringify({ enabled })); }
  catch { return { ok: false, error: '窗口联动设置保存失败，请重试' }; }
  activityTracker.reset();
  Object.assign(windowActivityState, { enabled, available: false, activity: 'default' });
  publishWindowActivity();
  onChange();
  syncForegroundMonitor();
  return { ok: true };
}
function loadFolderCleanupSettings() {
  try {
    const value = JSON.parse(readFileSync(join(app.getPath('userData'), 'pet-folder-cleanup.json'), 'utf8'));
    if (typeof value.enabled === 'boolean') folderCleanupState.enabled = value.enabled;
  } catch { /* 首次使用默认关闭，避免升级后突然关闭用户窗口。 */ }
}
export function configureFolderCleanup(enabled: boolean, onChange: () => void) {
  if (typeof enabled !== 'boolean' || !folderCleanupState.supported) return { ok: false, error: '当前系统不支持文件夹整理' };
  try { writeFileSync(join(app.getPath('userData'), 'pet-folder-cleanup.json'), JSON.stringify({ enabled })); }
  catch { return { ok: false, error: '文件夹整理设置保存失败，请重试' }; }
  folderCleanupState.enabled = enabled;
  duplicateFolderSamples.clear();
  folderWindowMonitor.stop();
  publishFolderCleanupState();
  onChange();
  if (enabled) folderWindowMonitor.start();
  return { ok: true };
}

export function stopForegroundMonitor() { windowMonitor.stop(); }


export function initDesktopMonitoring() {
  loadWindowActivitySettings();
  loadFolderCleanupSettings();

}

export function startDesktopMonitoring() {
  syncForegroundMonitor();
  if (folderCleanupState.enabled) folderWindowMonitor.start();
}

export function stopDesktopMonitoring() {
  windowMonitor.stop();
  folderWindowMonitor.stop();
}

export function registerMonitorIpc(rebuildTrayMenu: () => void) {
  ipcMain.handle('pet:getWindowActivity', event => event.sender === desktopWindows.pet?.webContents ? { ...windowActivityState } : null);
  ipcMain.handle('window-activity:configure', (event, enabled: boolean) => {
    if (event.sender !== desktopWindows.menu?.webContents) return { ok: false, error: '无效的设置窗口' };
    return configureWindowActivity(enabled, rebuildTrayMenu);
  });
  ipcMain.handle('folder-cleanup:configure', (event, enabled: boolean) => {
    if (event.sender !== desktopWindows.menu?.webContents) return { ok: false, error: '无效的设置窗口' };
    return configureFolderCleanup(enabled, rebuildTrayMenu);
  });
}
