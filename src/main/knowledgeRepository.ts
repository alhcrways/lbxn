import { app, BrowserWindow, screen, ipcMain, dialog } from 'electron';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { getData, setData, appendNote, updateNote, deleteNote, appendKnowledgePage, updateKnowledgePage, deleteKnowledgePage, getKnowledgeTopicSources } from './store';
import { type NoteStickers } from './noteView';
import { noteFolderHtml } from './noteFolderView';
import { knowledgeFolderHtml } from './knowledgeFolderView';
import { type WinBounds, type StickyNote, type KnowledgePage } from '../shared/types';
import { desktopWindows, htmlDataUrl, setCaptureFriendlyAlwaysOnTop } from './desktopWindows';
import { readKnowledgeFolderPrefs, saveKnowledgeFolderPrefs } from './knowledgeFolderPrefs';

export let noteFolderWin: BrowserWindow | null = null;
/** 便利贴窗口池（noteId → BrowserWindow），未固定与已固定共用 */
export const noteWins = new Map<string, BrowserWindow>();
let knowledgeFolderWin: BrowserWindow | null = null;
let knowledgeFolderPinned = false;
let knowledgeFolderQuitting = false;
function knowledgeFolderPrefsFile() { return join(app.getPath('userData'), 'shinchan-pet-data', 'knowledge-folder-window.json'); }
/** 知识页窗口池（pageId → BrowserWindow），未固定与已固定共用 */
const knowledgeWins = new Map<string, BrowserWindow>();
const knowledgeResizeOrigins = new Map<string, { cursorX: number; cursorY: number; direction: string; bounds: WinBounds }>();

// ---------- 便利贴 ----------
const NOTE_W = 300;
const NOTE_H = 340;
const noteCloseAllowed = new WeakSet<BrowserWindow>();
const noteResizeOrigins = new Map<string, { cursorX: number; cursorY: number; direction: string; bounds: WinBounds }>();
let quittingWithSavedNotes = false;
let savingBeforeQuit = false;
function noteStickerSources(): NoteStickers {
  const root = join(__dirname, '../assets/note-decor');
  return {
    shiro: pathToFileURL(join(root, 'shiro.png')).href,
    hero: pathToFileURL(join(root, 'hero-collage.png')).href,
    robot: pathToFileURL(join(root, 'robot.png')).href,
    chocobi: pathToFileURL(join(root, 'chocobi.png')).href,
    pattern: pathToFileURL(join(root, 'chocobi-pattern.png')).href,
  };
}

/** Capture the actual editor value before closing, including an unfinished debounce. */
async function flushNote(nw: BrowserWindow, id: string, unpin = false) {
  if (nw.isDestroyed()) return true;
  try {
    const draft: { content?: unknown; color?: unknown } = await nw.webContents.executeJavaScript('window.getNoteDraft?.() ?? ({ content: null, color: null })');
    const patch: Parameters<typeof updateNote>[1] = { bounds: nw.getBounds() };
    if (typeof draft.content === 'string') patch.content = draft.content;
    if (draft.color === 'yellow' || draft.color === 'green' || draft.color === 'pink') patch.color = draft.color;
    if (unpin) patch.pinned = false;
    return updateNote(id, patch).ok;
  } catch { return false; }
}

export function createNoteWindow(note: StickyNote, focus = true) {
  const existing = noteWins.get(note.id);
  if (existing && !existing.isDestroyed()) {
    if (existing.isMinimized()) existing.restore();
    existing.show();
    existing.focus();
    return;
  }
  const anchor = note.bounds ?? desktopWindows.pet?.getBounds();
  const wa = anchor ? screen.getDisplayMatching(anchor).workArea : screen.getPrimaryDisplay().workArea;
  const width = Math.min(wa.width, Math.max(180, note.bounds?.width ?? NOTE_W));
  const height = Math.min(wa.height, Math.max(96, note.bounds?.height ?? NOTE_H));
  const pet = desktopWindows.pet?.getBounds() ?? { x: wa.x + 80, y: wa.y + 80, width: 170, height: 204 };
  const stagger = (noteWins.size % 5) * 22;
  let x = note.bounds?.x ?? pet.x + pet.width + 12 + stagger;
  if (!note.bounds && x + width > wa.x + wa.width) x = pet.x - width - 12 - stagger;
  const y = Math.max(wa.y, Math.min(note.bounds?.y ?? pet.y + stagger, wa.y + wa.height - height));
  x = Math.max(wa.x, Math.min(x, wa.x + wa.width - width));
  const nw = new BrowserWindow({
    x, y, width, height, minWidth: Math.min(180, wa.width), minHeight: Math.min(96, wa.height),
    frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: false,
    alwaysOnTop: note.pinned, skipTaskbar: true, resizable: true, focusable: true, show: false,
    webPreferences: { contextIsolation: false, nodeIntegration: true },
  });
  setCaptureFriendlyAlwaysOnTop(nw, note.pinned);
  let boundsTimer: ReturnType<typeof setTimeout> | undefined;
  const saveBounds = () => {
    clearTimeout(boundsTimer);
    boundsTimer = setTimeout(() => {
      if (!nw.isDestroyed() && !updateNote(note.id, { bounds: nw.getBounds() }).ok) nw.webContents.send('note:save-error');
    }, 250);
  };
  nw.on('moved', saveBounds);
  nw.on('resized', saveBounds);
  // The taskbar entry exists only while the note is minimized. Once restored,
  // return to the lightweight desktop-note behavior without a permanent taskbar button.
  nw.on('restore', () => {
    if (!nw.isDestroyed()) nw.setSkipTaskbar(true);
  });
  let closing = false;
  nw.on('close', (event) => {
    if (quittingWithSavedNotes || noteCloseAllowed.has(nw)) return;
    event.preventDefault();
    if (closing) return;
    closing = true;
    void flushNote(nw, note.id, true).then((ok) => {
      closing = false;
      if (nw.isDestroyed()) return;
      if (ok) { noteCloseAllowed.add(nw); nw.close(); }
      else nw.webContents.send('note:save-error');
    });
  });
  nw.on('closed', () => { clearTimeout(boundsTimer); noteResizeOrigins.delete(note.id); noteWins.delete(note.id); });
  noteWins.set(note.id, nw);
  // Local HTML + file image URLs avoid Chromium's ~2MB data: URL limit.
  void nw.loadFile(join(__dirname, '../assets/note-window.html')).then(() => {
    if (nw.isDestroyed()) return;
    if (focus) { nw.show(); nw.focus(); } else nw.showInactive();
  }).catch(() => {
    if (!nw.isDestroyed()) { noteCloseAllowed.add(nw); nw.close(); }
    void dialog.showMessageBox({ type: 'error', message: '便利贴窗口未能打开，内容仍保留在便签夹。请重启应用后重试。' });
  });
}

export function newNoteWindow(pinned = false) {
  const result = appendNote({ content: '', pinned, color: 'yellow' });
  if (!result.ok || !result.result) {
    void dialog.showMessageBox({ type: 'info', message: result.error || '便利贴创建失败，请检查磁盘空间。' });
    return { ok: false, error: result.error || '便利贴创建失败' };
  }
  createNoteWindow(result.result);
  return { ok: true };
}

/** The chat command reopens the same note, including its saved text and position. */
export function openCommandNote() {
  const id = 'chat-command-note';
  let note = (getData('notes') as StickyNote[]).find(item => item.id === id);
  if (!note) {
    const result = appendNote({ id, content: '', pinned: true, color: 'yellow' });
    if (!result.ok || !result.result) throw new Error(result.error || '便利贴创建失败。');
    note = result.result;
  } else if (!note.pinned) {
    const result = updateNote(id, { pinned: true });
    if (!result.ok) throw new Error(result.error || '便利贴固定失败。');
    note = { ...note, pinned: true };
  }
  const existing = noteWins.get(id);
  if (existing && !existing.isDestroyed()) {
    setCaptureFriendlyAlwaysOnTop(existing, true);
    existing.webContents.send('note:pin-state', true);
  }
  createNoteWindow(note);
  if (noteFolderWin && !noteFolderWin.isDestroyed()) noteFolderWin.webContents.send('note-folder:refresh');
}

async function deleteNoteFromFolder(id: string) {
  const nw = noteWins.get(id);
  if (nw && !await flushNote(nw, id)) { nw.webContents.send('note:save-error'); return { ok: false, error: '便签保存失败，暂未删除' }; }
  const note = (getData('notes') as StickyNote[]).find((n) => n.id === id);
  if (!note) return { ok: false, error: '便签已不存在' };
  const answer = await dialog.showMessageBox({ type: 'question',
    message: '删除这张便利贴？', detail: note.content.trim().slice(0, 100) || '空白便利贴',
    buttons: ['取消', '删除'], defaultId: 0, cancelId: 0,
  });
  if (answer.response !== 1) return { ok: true };
  const result = deleteNote(id);
  if (result.ok && nw && !nw.isDestroyed()) { noteCloseAllowed.add(nw); nw.close(); }
  return result;
}

// ---------- 知识仓库 ----------
const KNOWLEDGE_W = 420;
const KNOWLEDGE_H = 460;
const knowledgeCloseAllowed = new WeakSet<BrowserWindow>();

export function refreshKnowledgeTopics(sourceId?: string) {
  for (const page of getData('knowledge') as KnowledgePage[]) {
    if (!page.topicSourceIds || (sourceId && !page.topicSourceIds.includes(sourceId))) continue;
    const pageWin = knowledgeWins.get(page.id);
    if (pageWin && !pageWin.isDestroyed()) pageWin.webContents.send('knowledge:topic-refresh');
  }
}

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
  const shell = page.topicSourceIds ? 'knowledge-topic-window.html' : 'knowledge-window.html';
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
  const pageWin = knowledgeWins.get(id);
  if (pageWin && !await flushKnowledgePage(pageWin, id)) { pageWin.webContents.send('knowledge:save-error'); return { ok: false, error: '知识页保存失败，暂未删除' }; }
  const page = (getData('knowledge') as KnowledgePage[]).find(item => item.id === id);
  if (!page) return { ok: false, error: '知识页已不存在' };
  const topic = !!page.topicSourceIds;
  const answer = await dialog.showMessageBox({
    type: 'question', message: topic ? '取消这个主题的归类？' : '删除这页知识内容？',
    detail: topic ? '其中的原文会回到知识仓库列表。' : page.title || page.content.trim().slice(0, 100) || '未命名知识页',
    buttons: ['取消', topic ? '取消归类' : '删除'], defaultId: 0, cancelId: 0,
  });
  if (answer.response !== 1) return { ok: true };
  const result = deleteKnowledgePage(id);
  for (const removedId of result.removedIds) {
    const removed = knowledgeWins.get(removedId);
    if (removed && !removed.isDestroyed()) { knowledgeCloseAllowed.add(removed); removed.close(); }
  }
  if (result.ok) refreshKnowledgeTopics();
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

/** 便利贴文件夹：展示所有桌面便利贴。 */
export function openNoteEditor(parent?: BrowserWindow) {
  if (noteFolderWin && !noteFolderWin.isDestroyed()) { noteFolderWin.show(); noteFolderWin.focus(); return; }
  const anchor = (parent ?? desktopWindows.pet)?.getBounds();
  const area = screen.getDisplayMatching(anchor ?? screen.getPrimaryDisplay().workArea).workArea;
  const width = Math.min(360, area.width), height = Math.min(430, area.height);
  const folder = new BrowserWindow({
    x: Math.max(area.x, Math.min(anchor?.x ?? area.x, area.x + area.width - width)),
    y: Math.max(area.y, Math.min(anchor?.y ?? area.y, area.y + area.height - height)),
    width, height, frame: false, transparent: true, backgroundColor: '#00000000',
    alwaysOnTop: true, skipTaskbar: true, resizable: false, show: false,
    webPreferences: { contextIsolation: false, nodeIntegration: true },
  });
  noteFolderWin = folder;
  setCaptureFriendlyAlwaysOnTop(folder, true);
  folder.once('ready-to-show', () => { if (!folder.isDestroyed()) folder.show(); });
  folder.on('closed', () => { if (noteFolderWin === folder) noteFolderWin = null; });
  void folder.loadURL(htmlDataUrl(noteFolderHtml()));
}
export function restorePinnedNotes() {
  for (const note of getData('notes') as StickyNote[]) if (note.pinned) createNoteWindow(note, false);
}


export function refreshKnowledgeFolder() {
  knowledgeFolderWin?.webContents.send('knowledge-folder:refresh');
}

export function registerKnowledgeQuitGuard() {
  // Wait for the final keystrokes before app quit; keep pin state for next launch.
  app.on('before-quit', (event) => {
    knowledgeFolderQuitting = true;
    if (quittingWithSavedNotes || (noteWins.size === 0 && knowledgeWins.size === 0)) return;
    event.preventDefault();
    if (savingBeforeQuit) return;
    savingBeforeQuit = true;
    void Promise.all([
      ...[...noteWins].map(([id, noteWin]) => flushNote(noteWin, id)),
      ...[...knowledgeWins].map(([id, pageWin]) => flushKnowledgePage(pageWin, id)),
    ]).then((results) => {
      savingBeforeQuit = false;
      if (results.every(Boolean)) { quittingWithSavedNotes = true; app.quit(); }
      else {
        knowledgeFolderQuitting = false;
        void dialog.showMessageBox({ type: 'error', message: '部分桌面内容未能保存，暂未退出。请检查磁盘空间后重试。' });
      }
    });
  });
}

export function registerKnowledgeIpc() {
  ipcMain.handle('knowledge-folder:pin', (event, pinned: unknown) => {
    if (event.sender !== knowledgeFolderWin?.webContents || event.senderFrame !== event.sender.mainFrame || typeof pinned !== 'boolean') return { ok: false };
    try {
      saveKnowledgeFolderPrefs(knowledgeFolderPrefsFile(), { pinned, bounds: knowledgeFolderWin!.getBounds() });
      knowledgeFolderPinned = pinned;
      setCaptureFriendlyAlwaysOnTop(knowledgeFolderWin!, pinned);
      return { ok: true };
    } catch { return { ok: false }; }
  });
  ipcMain.handle('note-folder:list', (event) => {
    if (event.sender !== noteFolderWin?.webContents) return [];
    return [...getData('notes') as StickyNote[]].sort((a, b) => b.updatedAt - a.updatedAt)
      .map(note => ({ ...note, open: noteWins.has(note.id) }));
  });
  ipcMain.handle('note-folder:action', async (event, action: string, id?: string) => {
    if (event.sender !== noteFolderWin?.webContents) return { ok: false, error: '无效的便签夹窗口' };
    if (action === 'new') return newNoteWindow();
    const note = (getData('notes') as StickyNote[]).find(item => item.id === id);
    if (!note) return { ok: false, error: '这张便签已不存在' };
    if (action === 'open') createNoteWindow(note);
    else if (action === 'delete') return deleteNoteFromFolder(note.id);
    else return { ok: false, error: '未知操作' };
    return { ok: true };
  });
  ipcMain.handle('knowledge-folder:list', (event) => {
    if (event.sender !== knowledgeFolderWin?.webContents) return null;
    const pages = getData('knowledge') as KnowledgePage[];
    const assigned = new Set(pages.flatMap(page => page.topicSourceIds ?? []));
    const enabled = false, lastCheckedAt = 0;
    return { enabled, lastCheckedAt, pages: [...pages].sort((a, b) => Number(!!b.topicSourceIds) - Number(!!a.topicSourceIds) || b.updatedAt - a.updatedAt)
      .map(page => ({
        id: page.id, title: page.title, updatedAt: page.updatedAt, pinned: page.pinned, open: knowledgeWins.has(page.id),
        grouped: assigned.has(page.id), sourceCount: page.topicSourceIds?.length,
        preview: (page.topicSourceIds ? getKnowledgeTopicSources(page).slice(0, 2).map(source => source.content.trim().slice(0, 140)).join('\n') : page.content.trim().slice(0, 300)),
      })) };
  });
  ipcMain.handle('knowledge-folder:action', async (event, action: string, id?: string) => {
    if (event.sender !== knowledgeFolderWin?.webContents) return { ok: false, error: '无效的知识仓库窗口' };
    if (action === 'new') return newKnowledgePage();
    const page = (getData('knowledge') as KnowledgePage[]).find(item => item.id === id);
    if (!page) return { ok: false, error: '这页知识内容已不存在' };
    if (action === 'open') createKnowledgeWindow(page);
    else if (action === 'delete') return deleteKnowledgeFromFolder(page.id);
    else return { ok: false, error: '未知操作' };
    return { ok: true };
  });
  // ---------- 便利贴 IPC（只允许窗口修改自己的记录） ----------
  const ownNote = (sender: Electron.WebContents, id: unknown) => typeof id === 'string' && noteWins.get(id)?.webContents === sender;
  ipcMain.on('note:resize-start', (event, id: string, direction = 'bottom') => {
    if (!ownNote(event.sender, id) || !['bottom', 'left', 'right'].includes(direction)) return;
    const cursor = screen.getCursorScreenPoint();
    noteResizeOrigins.set(id, { cursorX: cursor.x, cursorY: cursor.y, direction, bounds: noteWins.get(id)!.getBounds() });
  });
  ipcMain.on('note:resize-move', (event, id: string) => {
    if (!ownNote(event.sender, id)) return;
    const origin = noteResizeOrigins.get(id);
    if (!origin) return;
    const nw = noteWins.get(id)!;
    const area = screen.getDisplayMatching(origin.bounds).workArea;
    const maximum = Math.max(96, area.y + area.height - origin.bounds.y);
    const height = Math.round(Math.max(96, Math.min(maximum, origin.bounds.height + screen.getCursorScreenPoint().y - origin.cursorY)));
    const cursor = screen.getCursorScreenPoint();
    if (origin.direction === 'bottom') nw.setBounds({ ...origin.bounds, height });
    else {
      const left = origin.direction === 'left';
      const right = origin.bounds.x + origin.bounds.width;
      const maximumWidth = left ? right - area.x : area.x + area.width - origin.bounds.x;
      const delta = cursor.x - origin.cursorX;
      const width = Math.round(Math.max(180, Math.min(maximumWidth, origin.bounds.width + (left ? -delta : delta))));
      nw.setBounds({ ...origin.bounds, width, x: left ? right - width : origin.bounds.x });
    }
  });
  ipcMain.on('note:resize-end', (event, id: string) => {
    if (!ownNote(event.sender, id)) return;
    noteResizeOrigins.delete(id);
    const nw = noteWins.get(id)!;
    if (!updateNote(id, { bounds: nw.getBounds() }).ok) nw.webContents.send('note:save-error');
  });
  ipcMain.handle('note:initial', (event) => {
    const entry = [...noteWins].find(([, nw]) => nw.webContents === event.sender);
    const note = entry && (getData('notes') as StickyNote[]).find((n) => n.id === entry[0]);
    if (!note) throw new Error('找不到这张便利贴');
    return { note, stickers: noteStickerSources() };
  });
  ipcMain.handle('note:update', (event, id: string, patch: { content?: unknown; color?: unknown }) => {
    if (!ownNote(event.sender, id) || !patch || typeof patch !== 'object') return { ok: false };
    const next: Parameters<typeof updateNote>[1] = {};
    if (typeof patch.content === 'string') next.content = patch.content;
    if (patch.color === 'yellow' || patch.color === 'green' || patch.color === 'pink') next.color = patch.color;
    const result = updateNote(id, next);
    return result;
  });
  ipcMain.handle('note:pin', (event, id: string, pinned: boolean) => {
    if (!ownNote(event.sender, id) || typeof pinned !== 'boolean') return { ok: false };
    const nw = noteWins.get(id)!;
    const result = updateNote(id, { pinned, bounds: nw.getBounds() });
    if (result.ok) setCaptureFriendlyAlwaysOnTop(nw, pinned);
    return result;
  });
  ipcMain.on('note:new', (event, id: string) => { if (ownNote(event.sender, id)) newNoteWindow(); });
  ipcMain.on('note:folder', (event, id: string) => { if (ownNote(event.sender, id)) openNoteEditor(noteWins.get(id)); });
  ipcMain.on('note:minimize', (event, id: string) => {
    if (!ownNote(event.sender, id)) return;
    const nw = noteWins.get(id)!;
    noteResizeOrigins.delete(id);
    const result = updateNote(id, { bounds: nw.getBounds() });
    if (!result.ok) { nw.webContents.send('note:save-error'); return; }
    // Expose the frameless note in the Windows taskbar before minimizing it so
    // the user has a native button that restores the same live note window.
    nw.setSkipTaskbar(false);
    nw.minimize();
  });
  ipcMain.on('note:close', (event, id: string, content?: string) => {
    if (!ownNote(event.sender, id)) return;
    const nw = noteWins.get(id)!;
    const result = updateNote(id, { ...(typeof content === 'string' ? { content } : {}), pinned: false, bounds: nw.getBounds() });
    if (result.ok) { noteCloseAllowed.add(nw); nw.close(); }
    else nw.webContents.send('note:save-error');
  });
  ipcMain.on('note:delete', (event, id: string) => {
    if (!ownNote(event.sender, id)) return;
    const nw = noteWins.get(id)!;
    if (deleteNote(id).ok) { noteCloseAllowed.add(nw); nw.close(); }
    else nw.webContents.send('note:save-error');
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
    return { page, sources: getKnowledgeTopicSources(page).map(({ id, title, content, contentHtml }) => ({ id, title, content, contentHtml })) };
  });
  ipcMain.on('knowledge:open-source', (event, id: string, sourceId: string) => {
    if (!ownKnowledge(event.sender, id) || typeof sourceId !== 'string') return;
    const page = (getData('knowledge') as KnowledgePage[]).find(item => item.id === id);
    const source = page && getKnowledgeTopicSources(page).find(item => item.id === sourceId);
    if (source) createKnowledgeWindow(source);
  });
  ipcMain.handle('knowledge:update', (event, id: string, patch: { title?: unknown; content?: unknown; contentHtml?: unknown; color?: unknown }) => {
    if (!ownKnowledge(event.sender, id) || !patch || typeof patch !== 'object') return { ok: false };
    const next: Parameters<typeof updateKnowledgePage>[1] = {};
    if (typeof patch.title === 'string') next.title = patch.title;
    if (typeof patch.content === 'string') next.content = patch.content;
    if (typeof patch.contentHtml === 'string') next.contentHtml = patch.contentHtml;
    if (patch.color === 'yellow' || patch.color === 'green' || patch.color === 'pink') next.color = patch.color;
    const result = updateKnowledgePage(id, next);
    if (result.ok && (next.content !== undefined || next.title !== undefined)) refreshKnowledgeTopics(id);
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
