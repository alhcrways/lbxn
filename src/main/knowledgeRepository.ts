import { app, BrowserWindow, screen, ipcMain, dialog } from 'electron';
import { join } from 'node:path';
import { getData, appendKnowledgePage, updateKnowledgePage, deleteKnowledgePage } from './store';
import type { WinBounds, KnowledgePage } from '../shared/types';
import { desktopWindows, htmlDataUrl, setCaptureFriendlyAlwaysOnTop } from './desktopWindows';
import { knowledgeFolderHtml } from './knowledgeFolderView';
import { readKnowledgeFolderPrefs, saveKnowledgeFolderPrefs } from './knowledgeFolderPrefs';

let knowledgeFolderWin: BrowserWindow | null = null;
let knowledgeFolderPinned = false, knowledgeFolderQuitting = false;
let quittingWithSavedNotes = false, savingBeforeQuit = false;
function knowledgeFolderPrefsFile() { return join(app.getPath('userData'), 'shinchan-pet-data', 'knowledge-folder-window.json'); }
const knowledgeWins = new Map<string, BrowserWindow>();
const knowledgeResizeOrigins = new Map<string, { cursorX: number; cursorY: number; direction: string; bounds: WinBounds }>();
// ---------- 知识仓库 ----------
const KNOWLEDGE_W = 420;
const KNOWLEDGE_H = 460;
const knowledgeCloseAllowed = new WeakSet<BrowserWindow>();
/** 关闭知识页前抓取标题和正文，避免最后一次输入还没落盘。 */
async function flushKnowledgePage(pageWin: BrowserWindow, id: string, unpin = false) {
  if (pageWin.isDestroyed()) return true;
  try {
    const draft: { title?: unknown; content?: unknown; contentHtml?: unknown; color?: unknown } = await pageWin.webContents.executeJavaScript('window.getKnowledgeDraft?.() ?? ({ title: null, content: null, color: null })');
    const patch: Parameters<typeof updateKnowledgePage>[1] = { bounds: pageWin.getBounds() };
    if (typeof draft.title === 'string') patch.title = draft.title;
    if (typeof draft.content === 'string') patch.content = draft.content;
    if (typeof draft.contentHtml === 'string') patch.contentHtml = draft.contentHtml;
    if (draft.color === 'yellow' || draft.color === 'green' || draft.color === 'pink') patch.color = draft.color;
    if (unpin) patch.pinned = false;
    return updateKnowledgePage(id, patch).ok;
  } catch { return false; }
}

export function createKnowledgeWindow(page: KnowledgePage, focus = true) {
  const existing = knowledgeWins.get(page.id);
  if (existing && !existing.isDestroyed()) {
    if (existing.isMinimized()) existing.restore();
    existing.show();
    existing.focus();
    return;
  }
  const anchor = page.bounds ?? desktopWindows.pet?.getBounds();
  const wa = anchor ? screen.getDisplayMatching(anchor).workArea : screen.getPrimaryDisplay().workArea;
  const width = Math.min(wa.width, Math.max(260, page.bounds?.width ?? KNOWLEDGE_W));
  const height = Math.min(wa.height, Math.max(150, page.bounds?.height ?? KNOWLEDGE_H));
  const pet = desktopWindows.pet?.getBounds() ?? { x: wa.x + 80, y: wa.y + 80, width: 170, height: 204 };
  const stagger = (knowledgeWins.size % 5) * 22;
  let x = page.bounds?.x ?? pet.x + pet.width + 18 + stagger;
  if (!page.bounds && x + width > wa.x + wa.width) x = pet.x - width - 18 - stagger;
  const y = Math.max(wa.y, Math.min(page.bounds?.y ?? pet.y + stagger, wa.y + wa.height - height));
  x = Math.max(wa.x, Math.min(x, wa.x + wa.width - width));
  const pageWin = new BrowserWindow({
    x, y, width, height, minWidth: Math.min(260, wa.width), minHeight: Math.min(150, wa.height),
    frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: false,
    alwaysOnTop: page.pinned, skipTaskbar: true, resizable: true, focusable: true, show: false,
    webPreferences: { contextIsolation: false, nodeIntegration: true },
  });
  setCaptureFriendlyAlwaysOnTop(pageWin, page.pinned);
  let boundsTimer: ReturnType<typeof setTimeout> | undefined;
  const saveBounds = () => {
    clearTimeout(boundsTimer);
    boundsTimer = setTimeout(() => {
      if (!pageWin.isDestroyed() && !updateKnowledgePage(page.id, { bounds: pageWin.getBounds() }).ok) pageWin.webContents.send('knowledge:save-error');
    }, 250);
  };
  pageWin.on('moved', saveBounds);
  pageWin.on('resized', saveBounds);
  pageWin.on('restore', () => { if (!pageWin.isDestroyed()) pageWin.setSkipTaskbar(true); });
  let closing = false;
  pageWin.on('close', event => {
    if (quittingWithSavedNotes || knowledgeCloseAllowed.has(pageWin)) return;
    event.preventDefault();
    if (closing) return;
    closing = true;
    void flushKnowledgePage(pageWin, page.id, true).then(ok => {
      closing = false;
      if (pageWin.isDestroyed()) return;
      if (ok) { knowledgeCloseAllowed.add(pageWin); pageWin.close(); }
      else pageWin.webContents.send('knowledge:save-error');
    });
  });
  pageWin.on('closed', () => { clearTimeout(boundsTimer); knowledgeResizeOrigins.delete(page.id); knowledgeWins.delete(page.id); });
  knowledgeWins.set(page.id, pageWin);
  const shell = 'knowledge-window.html';
  void pageWin.loadFile(join(__dirname, '../assets', shell)).then(() => {
    if (pageWin.isDestroyed()) return;
    if (focus) { pageWin.show(); pageWin.focus(); } else pageWin.showInactive();
  }).catch(error => {
    console.error('[knowledge] 页面加载失败', page.id, error instanceof Error ? error.message : String(error));
    if (!pageWin.isDestroyed()) { knowledgeCloseAllowed.add(pageWin); pageWin.close(); }
    void dialog.showMessageBox({ type: 'error', message: '知识页窗口未能打开，内容仍保留在知识仓库。请重启应用后重试。' });
  });
}

function newKnowledgePage() {
  const result = appendKnowledgePage({ title: '未命名知识页', content: '', color: 'yellow', pinned: false });
  if (!result.ok || !result.result) {
    void dialog.showMessageBox({ type: 'info', message: result.error || '知识页创建失败，请检查磁盘空间。' });
    return { ok: false, error: result.error || '知识页创建失败' };
  }
  createKnowledgeWindow(result.result);
  return { ok: true };
}
async function deleteKnowledgeFromFolder(id: string) {
  const win = knowledgeWins.get(id);
  if (win && !await flushKnowledgePage(win, id)) return { ok: false, error: '知识页保存失败，暂未删除' };
  const page = (getData('knowledge') as KnowledgePage[]).find(item => item.id === id);
  if (!page) return { ok: false, error: '知识页已不存在' };
  const answer = await dialog.showMessageBox({ type: 'question', message: '删除这页知识内容？',
    detail: page.title || page.content.slice(0, 100) || '未命名知识页', buttons: ['取消', '删除'], defaultId: 0, cancelId: 0 });
  if (answer.response !== 1) return { ok: true };
  const result = deleteKnowledgePage(id);
  if (result.ok && win && !win.isDestroyed()) { knowledgeCloseAllowed.add(win); win.close(); }
  return result;
}
export function openKnowledgeRepository(parent?: BrowserWindow, pin = true, focus = true) {
  if (knowledgeFolderWin && !knowledgeFolderWin.isDestroyed()) {
    if (pin && !knowledgeFolderPinned) {
      saveKnowledgeFolderPrefs(knowledgeFolderPrefsFile(), { pinned: true, bounds: knowledgeFolderWin.getBounds() });
      knowledgeFolderPinned = true;
      setCaptureFriendlyAlwaysOnTop(knowledgeFolderWin, true);
      knowledgeFolderWin.webContents.send('knowledge-folder:pin-state', true);
    }
    if (knowledgeFolderWin.isMinimized()) knowledgeFolderWin.restore();
    if (focus) { knowledgeFolderWin.show(); knowledgeFolderWin.focus(); } else knowledgeFolderWin.showInactive();
    return;
  }
  const prefs = readKnowledgeFolderPrefs(knowledgeFolderPrefsFile());
  const anchor = prefs.bounds ?? (parent ?? desktopWindows.pet)?.getBounds();
  const area = screen.getDisplayMatching(anchor ?? screen.getPrimaryDisplay().workArea).workArea;
  const width = Math.min(Math.max(260, prefs.bounds?.width ?? 430), area.width);
  const height = Math.min(Math.max(240, prefs.bounds?.height ?? 560), area.height);
  const bounds = { x: Math.max(area.x, Math.min(anchor?.x ?? area.x, area.x + area.width - width)),
    y: Math.max(area.y, Math.min(anchor?.y ?? area.y, area.y + area.height - height)), width, height };
  saveKnowledgeFolderPrefs(knowledgeFolderPrefsFile(), { pinned: pin, bounds });
  knowledgeFolderPinned = pin;
  const folder = new BrowserWindow({
    ...bounds, frame: false, transparent: true, backgroundColor: '#00000000',
    alwaysOnTop: pin, skipTaskbar: true, resizable: true, show: false,
    webPreferences: { contextIsolation: false, nodeIntegration: true },
  });
  knowledgeFolderWin = folder;
  setCaptureFriendlyAlwaysOnTop(folder, pin);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const saveBounds = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!folder.isDestroyed()) try { saveKnowledgeFolderPrefs(knowledgeFolderPrefsFile(), { pinned: knowledgeFolderPinned, bounds: folder.getBounds() }); }
      catch (error) { console.warn('[knowledge-folder] 保存窗口位置失败', error); }
    }, 250);
  };
  folder.on('moved', saveBounds); folder.on('resized', saveBounds);
  folder.once('ready-to-show', () => { if (!folder.isDestroyed()) { if (focus) folder.show(); else folder.showInactive(); } });
  folder.on('close', () => {
    clearTimeout(timer);
    try { saveKnowledgeFolderPrefs(knowledgeFolderPrefsFile(), { pinned: knowledgeFolderQuitting && knowledgeFolderPinned, bounds: folder.getBounds() }); }
    catch (error) { console.warn('[knowledge-folder] 保存窗口状态失败', error); }
  });
  folder.on('closed', () => { if (knowledgeFolderWin === folder) knowledgeFolderWin = null; });
  void folder.loadURL(htmlDataUrl(knowledgeFolderHtml(pin)));
}

export function restorePinnedKnowledgeFolder() {
  if (readKnowledgeFolderPrefs(knowledgeFolderPrefsFile()).pinned) openKnowledgeRepository(undefined, true, false);
}

export function restorePinnedKnowledge() {
  for (const page of getData('knowledge') as KnowledgePage[]) if (page.pinned) createKnowledgeWindow(page, false);
}

export function registerKnowledgeIpc() {
  app.on('before-quit', event => {
    knowledgeFolderQuitting = true;
    if (quittingWithSavedNotes || !knowledgeWins.size) return;
    event.preventDefault();
    if (savingBeforeQuit) return;
    savingBeforeQuit = true;
    void Promise.all([...knowledgeWins].map(([id, win]) => flushKnowledgePage(win, id))).then(results => {
      savingBeforeQuit = false;
      if (results.every(Boolean)) { quittingWithSavedNotes = true; app.quit(); }
      else { knowledgeFolderQuitting = false; void dialog.showMessageBox({ type: 'error', message: '知识页未能保存，暂未退出。' }); }
    });
  });
  ipcMain.handle('knowledge-folder:pin', (event, pinned: unknown) => {
    if (event.sender !== knowledgeFolderWin?.webContents || typeof pinned !== 'boolean') return { ok: false };
    try { saveKnowledgeFolderPrefs(knowledgeFolderPrefsFile(), { pinned, bounds: knowledgeFolderWin!.getBounds() });
      knowledgeFolderPinned = pinned; setCaptureFriendlyAlwaysOnTop(knowledgeFolderWin!, pinned); return { ok: true };
    } catch { return { ok: false }; }
  });
  ipcMain.handle('knowledge-folder:list', event => {
    if (event.sender !== knowledgeFolderWin?.webContents) return [];
    return [...getData('knowledge') as KnowledgePage[]].sort((a,b) => b.updatedAt-a.updatedAt)
      .map(page => ({ id: page.id, title: page.title, preview: page.content.slice(0, 300), updatedAt: page.updatedAt, pinned: page.pinned, open: knowledgeWins.has(page.id) }));
  });
  ipcMain.handle('knowledge-folder:action', async (event, action: string, id?: string) => {
    if (event.sender !== knowledgeFolderWin?.webContents) return { ok: false };
    if (action === 'new') return newKnowledgePage();
    const page = (getData('knowledge') as KnowledgePage[]).find(item => item.id === id);
    if (!page) return { ok: false, error: '这页知识内容已不存在' };
    if (action === 'open') { createKnowledgeWindow(page); return { ok: true }; }
    if (action === 'delete') return deleteKnowledgeFromFolder(page.id);
    return { ok: false };
  });
  // ---------- 知识仓库 IPC（只允许知识页窗口修改自己的记录） ----------
  const ownKnowledge = (sender: Electron.WebContents, id: unknown) => typeof id === 'string' && knowledgeWins.get(id)?.webContents === sender;
  ipcMain.on('knowledge:resize-start', (event, id: string, direction = 'bottom') => {
    if (!ownKnowledge(event.sender, id) || !['bottom', 'left', 'right'].includes(direction)) return;
    const cursor = screen.getCursorScreenPoint();
    knowledgeResizeOrigins.set(id, { cursorX: cursor.x, cursorY: cursor.y, direction, bounds: knowledgeWins.get(id)!.getBounds() });
  });
  ipcMain.on('knowledge:resize-move', (event, id: string) => {
    if (!ownKnowledge(event.sender, id)) return;
    const origin = knowledgeResizeOrigins.get(id);
    if (!origin) return;
    const pageWin = knowledgeWins.get(id)!;
    const area = screen.getDisplayMatching(origin.bounds).workArea;
    const cursor = screen.getCursorScreenPoint();
    if (origin.direction === 'bottom') {
      const maximum = Math.max(150, area.y + area.height - origin.bounds.y);
      pageWin.setBounds({ ...origin.bounds, height: Math.round(Math.max(150, Math.min(maximum, origin.bounds.height + cursor.y - origin.cursorY))) });
    } else {
      const left = origin.direction === 'left';
      const right = origin.bounds.x + origin.bounds.width;
      const maximumWidth = left ? right - area.x : area.x + area.width - origin.bounds.x;
      const delta = cursor.x - origin.cursorX;
      const width = Math.round(Math.max(260, Math.min(maximumWidth, origin.bounds.width + (left ? -delta : delta))));
      pageWin.setBounds({ ...origin.bounds, width, x: left ? right - width : origin.bounds.x });
    }
  });
  ipcMain.on('knowledge:resize-end', (event, id: string) => {
    if (!ownKnowledge(event.sender, id)) return;
    knowledgeResizeOrigins.delete(id);
    const pageWin = knowledgeWins.get(id)!;
    if (!updateKnowledgePage(id, { bounds: pageWin.getBounds() }).ok) pageWin.webContents.send('knowledge:save-error');
  });
  ipcMain.handle('knowledge:initial', (event) => {
    const entry = [...knowledgeWins].find(([, pageWin]) => pageWin.webContents === event.sender);
    const page = entry && (getData('knowledge') as KnowledgePage[]).find(item => item.id === entry[0]);
    if (!page) throw new Error('找不到这页知识内容');
    return { page };
  });
  ipcMain.handle('knowledge:update', (event, id: string, patch: { title?: unknown; content?: unknown; contentHtml?: unknown; color?: unknown }) => {
    if (!ownKnowledge(event.sender, id) || !patch || typeof patch !== 'object') return { ok: false };
    const next: Parameters<typeof updateKnowledgePage>[1] = {};
    if (typeof patch.title === 'string') next.title = patch.title;
    if (typeof patch.content === 'string') next.content = patch.content;
    if (typeof patch.contentHtml === 'string') next.contentHtml = patch.contentHtml;
    if (patch.color === 'yellow' || patch.color === 'green' || patch.color === 'pink') next.color = patch.color;
    const result = updateKnowledgePage(id, next);
    return result;
  });
  ipcMain.handle('knowledge:pin', (event, id: string, pinned: boolean) => {
    if (!ownKnowledge(event.sender, id) || typeof pinned !== 'boolean') return { ok: false };
    const pageWin = knowledgeWins.get(id)!;
    const result = updateKnowledgePage(id, { pinned, bounds: pageWin.getBounds() });
    if (result.ok) setCaptureFriendlyAlwaysOnTop(pageWin, pinned);
    return result;
  });
  ipcMain.on('knowledge:minimize', (event, id: string) => {
    if (!ownKnowledge(event.sender, id)) return;
    const pageWin = knowledgeWins.get(id)!;
    knowledgeResizeOrigins.delete(id);
    const result = updateKnowledgePage(id, { bounds: pageWin.getBounds() });
    if (!result.ok) { pageWin.webContents.send('knowledge:save-error'); return; }
    pageWin.setSkipTaskbar(false);
    pageWin.minimize();
  });
  ipcMain.on('knowledge:folder', (event, id: string) => { if (ownKnowledge(event.sender, id)) openKnowledgeRepository(knowledgeWins.get(id)); });
  ipcMain.on('knowledge:close', (event, id: string) => {
    if (!ownKnowledge(event.sender, id)) return;
    const pageWin = knowledgeWins.get(id)!;
    const result = updateKnowledgePage(id, { pinned: false, bounds: pageWin.getBounds() });
    if (result.ok) { knowledgeCloseAllowed.add(pageWin); pageWin.close(); }
    else pageWin.webContents.send('knowledge:save-error');
  });
}
