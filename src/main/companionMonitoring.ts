import { app, ipcMain } from 'electron';
import { join } from 'node:path';
import { readFileSync, writeFileSync } from 'node:fs';
import { desktopWindows } from './desktopWindows';
import { ForegroundWindowMonitor } from './foregroundWindow';
import { WindowActivityTracker } from './windowActivity';
import { closeFolderWindows, FolderWindowMonitor, type FolderWindow } from './folderWindowMonitor';
import type { WindowActivityState } from '../shared/windowActivity';

export const windowActivityState: WindowActivityState = {
  enabled: true, supported: process.platform === 'win32', available: false, activity: 'default',
};
export const folderCleanupState = { enabled: false, supported: process.platform === 'win32', available: false };
const tracker = new WindowActivityTracker(process.pid);
let lastActivity = '', lastFolder = '', closing = false;
const samples = new Map<string, { signature: string; count: number }>();
function publishActivity() {
  const value = JSON.stringify(windowActivityState);
  if (value === lastActivity) return;
  lastActivity = value;
  for (const win of [desktopWindows.pet, desktopWindows.menu]) {
    if (win && !win.isDestroyed()) win.webContents.send('window-activity-state', { ...windowActivityState });
  }
}
function publishFolder() {
  const value = JSON.stringify(folderCleanupState);
  if (value === lastFolder) return;
  lastFolder = value;
  if (desktopWindows.menu && !desktopWindows.menu.isDestroyed()) {
    desktopWindows.menu.webContents.send('folder-cleanup-state', { ...folderCleanupState });
  }
}
const foreground = new ForegroundWindowMonitor(window => {
  if (!windowActivityState.enabled) return;
  windowActivityState.activity = tracker.observe(window);
  publishActivity();
}, available => {
  windowActivityState.available = windowActivityState.enabled && available;
  if (!available) { tracker.reset(); windowActivityState.activity = 'default'; }
  publishActivity();
});

function canonical(path: string) {
  const normalized = path.trim().replace(/[\\/]+$/, '');
  return (/^[a-zA-Z]:$/.test(normalized) ? normalized + '\\' : normalized || path.trim()).toLowerCase();
}
function inspectFolders(windows: FolderWindow[]) {
  if (!folderCleanupState.enabled || closing) return;
  const groups = new Map<string, FolderWindow[]>();
  for (const win of windows) {
    const key = canonical(win.path);
    groups.set(key, [...(groups.get(key) ?? []), win]);
  }
  for (const key of samples.keys()) if (!groups.has(key)) samples.delete(key);
  for (const [key, group] of groups) {
    if (group.length < 3) { samples.delete(key); continue; }
    const ordered = [...group].sort((a,b) => Number(b.foreground)-Number(a.foreground) || a.hwnd-b.hwnd);
    const signature = ordered.map(item => item.hwnd).join(',');
    const previous = samples.get(key);
    const count = previous?.signature === signature ? previous.count + 1 : 1;
    samples.set(key, { signature, count });
    if (count < 2) continue;
    samples.delete(key);
    closing = true;
    void closeFolderWindows(ordered.slice(2).map(item => item.hwnd))
      .catch(error => console.warn('[folder-cleanup] close failed', error))
      .finally(() => { closing = false; });
    break;
  }
}
const folders = new FolderWindowMonitor(inspectFolders, available => {
  folderCleanupState.available = available;
  publishFolder();
});
function settingsFile(name: string) { return join(app.getPath('userData'), name + '.json'); }
function load(name: string, fallback: boolean) {
  try { const value = JSON.parse(readFileSync(settingsFile(name), 'utf8')); return typeof value.enabled === 'boolean' ? value.enabled : fallback; }
  catch { return fallback; }
}
function save(name: string, enabled: boolean) {
  try { writeFileSync(settingsFile(name), JSON.stringify({ enabled }), 'utf8'); return true; }
  catch { return false; }
}
export function configureWindowActivity(enabled: boolean) {
  if (!windowActivityState.supported || !save('pet-window-activity', enabled)) return { ok: false };
  foreground.stop(); tracker.reset();
  Object.assign(windowActivityState, { enabled, available: false, activity: 'default' });
  if (enabled) foreground.start();
  publishActivity();
  return { ok: true };
}
export function configureFolderCleanup(enabled: boolean) {
  if (!folderCleanupState.supported || !save('pet-folder-cleanup', enabled)) return { ok: false };
  folders.stop(); samples.clear();
  Object.assign(folderCleanupState, { enabled, available: false });
  if (enabled) folders.start();
  publishFolder();
  return { ok: true };
}
export function startCompanionMonitoring() {
  windowActivityState.enabled = windowActivityState.supported && load('pet-window-activity', true);
  folderCleanupState.enabled = folderCleanupState.supported && load('pet-folder-cleanup', false);
  if (windowActivityState.enabled) foreground.start();
  if (folderCleanupState.enabled) folders.start();
  ipcMain.handle('pet:getWindowActivity', event =>
    event.sender === desktopWindows.pet?.webContents ? { ...windowActivityState } : null);
  app.once('before-quit', () => { foreground.stop(); folders.stop(); });
}
