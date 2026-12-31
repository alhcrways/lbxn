import { openNoteEditor, openKnowledgeRepository } from './knowledgeRepository';
import { openMenuWindow } from './desktopRuntime';
import { app, BrowserWindow, ipcMain, screen, shell } from 'electron';
import { join } from 'node:path';
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { PetTimer } from '../shared/petTimer';
import { desktopWindows, htmlDataUrl, setCaptureFriendlyAlwaysOnTop } from './desktopWindows';
import { quickChatHtml } from './quickChatView';
import { quickChatLayout, type ChatOffset } from './quickChatLayout';

let ready = false;
let expanded = false;
let replyHeight = 0;
let voiceHint = false;
let commandMenuHeight = 0;
let lastNearby = 0;
let toolbarRevealed = false;
let toolbarHoldUntil = 0;
let offset: ChatOffset = { x: 0, y: 0 };
let drag: { cursor: Electron.Point; offset: ChatOffset } | undefined;
let geometry: ReturnType<typeof quickChatLayout> | undefined;
let lastGeometry = '';
const timer = new PetTimer(() => performance.now());

// 气泡和计时器会扩展桌宠窗口，人物仍固定在底部中心。
function petFrame(bounds: Electron.Rectangle, scale: number): Electron.Rectangle {
  const width = Math.round(170 * scale), height = Math.round(204 * scale);
  return { x: Math.round(bounds.x + (bounds.width - width) / 2), y: bounds.y + bounds.height - height, width, height };
}

function positionQuickChat() {
  const pet = desktopWindows.pet;
  const bar = desktopWindows.quickChat;
  if (!pet || !bar || bar.isDestroyed()) return;
  if (drag) {
    const cursor = screen.getCursorScreenPoint();
    offset = { x: drag.offset.x + cursor.x - drag.cursor.x, y: drag.offset.y + cursor.y - drag.cursor.y };
  }
  const bounds = petFrame(pet.getBounds(), pet.webContents.getZoomFactor());
  geometry = quickChatLayout(bounds, screen.getDisplayMatching(bounds).workArea, expanded, replyHeight, offset, toolbarRevealed, voiceHint, commandMenuHeight);
  const serialized = JSON.stringify(geometry);
  if (serialized === lastGeometry) return;
  lastGeometry = serialized;
  bar.setBounds(geometry.bounds);
  if (process.platform === 'win32' || process.platform === 'linux') {
    const toolbarHit = !toolbarRevealed && geometry.toolbarDot ? geometry.toolbarDot : geometry.toolbar;
    bar.setShape([toolbarHit, geometry.panel].filter((rect): rect is Electron.Rectangle => !!rect));
  }
  bar.webContents.send('quick-chat:geometry', geometry);
}

function saveOffsets() {
  try {
    const file = join(app.getPath('userData'), 'quick-chat-layout.json');
    writeFileSync(file + '.tmp', JSON.stringify(offset));
    renameSync(file + '.tmp', file);
  }
  catch (error) { console.warn('[quick-chat] layout save failed', error); }
}

export function createQuickChat() {
  if (desktopWindows.quickChat) return;
  try {
    const stored = JSON.parse(readFileSync(join(app.getPath('userData'), 'quick-chat-layout.json'), 'utf8'));
    // Keep the former input position when migrating independently placed panels.
    const position = Number.isFinite(stored?.x) && Number.isFinite(stored?.y) ? stored : stored?.input;
    if (Number.isFinite(position?.x) && Number.isFinite(position?.y)) offset = { x: position.x, y: position.y };
  } catch { /* First launch uses the default arrangement. */ }
  const bar = new BrowserWindow({
    width: 120, height: 44, frame: false, transparent: true, hasShadow: false,
    resizable: false, skipTaskbar: true, focusable: false, alwaysOnTop: true, show: false,
    webPreferences: { preload: join(__dirname, 'quick-chat-preload.cjs'), contextIsolation: true, sandbox: true },
  });
  desktopWindows.quickChat = bar;
  setCaptureFriendlyAlwaysOnTop(bar, true);
  bar.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  bar.webContents.on('will-navigate', event => event.preventDefault());
  bar.on('closed', () => {
    desktopWindows.quickChat = null;
    ready = false;
    expanded = false;
    replyHeight = 0;
    voiceHint = false;
    commandMenuHeight = 0;
    toolbarRevealed = false;
    toolbarHoldUntil = 0;
    drag = undefined;
    geometry = undefined;
    lastGeometry = '';
  });
  bar.on('blur', () => { if (drag) { drag = undefined; saveOffsets(); } });
  let avatarBase64 = '';
  try { avatarBase64 = readFileSync(join(__dirname, '../assets/icon.png'), 'base64'); }
  catch { /* A missing avatar must not prevent messaging. */ }
  void bar.loadURL(htmlDataUrl(quickChatHtml(avatarBase64))).then(() => { ready = true; }).catch(error => {
    console.error('[quick-chat] load failed', error);
    if (!bar.isDestroyed()) bar.close();
  });
}

/** Called by the pet's existing cursor poll, including while the pet is click-through. */
export function syncQuickChat(blocked: boolean) {
  const pet = desktopWindows.pet;
  const bar = desktopWindows.quickChat;
  if (!ready || !pet || !bar || bar.isDestroyed()) return;
  if (blocked || desktopWindows.capturingScreen || !pet.isVisible()) { bar.hide(); return; }
  positionQuickChat();
  const cursor = screen.getCursorScreenPoint();
  const petBounds = pet.getBounds();
  const scale = pet.webContents.getZoomFactor();
  const body = petFrame(petBounds, scale);
  const inside = (bounds: Electron.Rectangle, margin: number) => cursor.x >= bounds.x - margin &&
    cursor.x <= bounds.x + bounds.width + margin && cursor.y >= bounds.y - margin && cursor.y <= bounds.y + bounds.height + margin;
  const globalRect = (rect: Electron.Rectangle) => ({
    ...rect,
    x: rect.x + geometry!.bounds.x,
    y: rect.y + geometry!.bounds.y,
  });
  const toolbarTarget = toolbarRevealed && geometry ? geometry.toolbar : geometry?.toolbarDot;
  const toolbarHovered = !!geometry && !!toolbarTarget && (!toolbarRevealed || bar.isVisible()) &&
    inside(globalRect(toolbarTarget), 1);
  const bodyNearby = inside(body, 24);
  if (bodyNearby || toolbarHovered) lastNearby = Date.now();

  // 悬停圆点展开功能条，短暂保留以便鼠标移向工具。
  if (toolbarHovered) toolbarHoldUntil = Date.now() + 400;
  const shouldReveal = toolbarHovered || (toolbarRevealed && Date.now() < toolbarHoldUntil);
  if (shouldReveal !== toolbarRevealed) {
    toolbarRevealed = shouldReveal;
    lastGeometry = '';
    positionQuickChat();
  }
  // 对话打开后保持窗口可见，输入时鼠标可以自由移开。
  if (expanded || replyHeight > 0 || drag || toolbarRevealed || Date.now() - lastNearby < 700) {
    if (!bar.isVisible()) bar.showInactive();
  } else if (bar.isVisible()) bar.hide();
}

export function openQuickChat() {
  const bar = desktopWindows.quickChat;
  if (!ready || !bar || bar.isDestroyed()) return { open: false };
  lastNearby = Date.now();
  expanded = true;
  toolbarRevealed = true;
  toolbarHoldUntil = Date.now() + 2_500;
  positionQuickChat();
  if (!bar.isFocusable()) bar.setFocusable(true);
  bar.webContents.send('quick-chat:expand');
  bar.show();
  bar.focus();
  return { open: true };
}

export function registerQuickChatIpc(openHistory: () => void) {
  const owns = (event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent) =>
    event.sender === desktopWindows.quickChat?.webContents && event.senderFrame === event.sender.mainFrame;
  const isPet = (event: Electron.IpcMainInvokeEvent) =>
    event.sender === desktopWindows.pet?.webContents && event.senderFrame === event.sender.mainFrame;
  ipcMain.on('quick-chat:reveal-tools', event => {
    if (!owns(event)) return;
    toolbarHoldUntil = Date.now() + 2_500;
    toolbarRevealed = true;
    lastGeometry = '';
    positionQuickChat();
  });
  ipcMain.handle('pet:getTimer', event => owns(event) || isPet(event) ? timer.snapshot() : null);
  const publishTimer = () => {
    const state = timer.snapshot();
    for (const window of [desktopWindows.pet, desktopWindows.quickChat]) {
      if (window && !window.isDestroyed()) window.webContents.send('pet-timer-state', state);
    }
    positionQuickChat();
    return state;
  };
  ipcMain.handle('quick-chat:toggle-timer', event => {
    if (!owns(event) && !isPet(event)) return null;
    timer.toggle();
    return publishTimer();
  });
  ipcMain.handle('quick-chat:reset-timer', event => {
    if (!owns(event) && !isPet(event)) return null;
    timer.reset();
    return publishTimer();
  });
  ipcMain.handle('pet:openQuickChat', event => event.sender === desktopWindows.pet?.webContents ? openQuickChat() : { open: false });
  ipcMain.on('quick-chat:layout', (event, showInput: unknown, reply: unknown, contentHeight: unknown, showVoiceHint: unknown, menuHeight: unknown) => {
    if (!owns(event) || typeof showInput !== 'boolean' || typeof reply !== 'boolean') return;
    expanded = showInput;
    voiceHint = showVoiceHint === true;
    commandMenuHeight = showInput && typeof menuHeight === 'number' && Number.isFinite(menuHeight) ? Math.max(0, Math.min(160, Math.ceil(menuHeight))) : 0;
    replyHeight = reply ? typeof contentHeight === 'number' && Number.isFinite(contentHeight) ? Math.max(48, Math.min(260, contentHeight)) : 100 : 0;
    const bar = desktopWindows.quickChat;
    const focusable = showInput || reply;
    // Reapplying this on Windows can deactivate the window and blur the input.
    if (bar && bar.isFocusable() !== focusable) bar.setFocusable(focusable);
    positionQuickChat();
  });
  ipcMain.on('quick-chat:drag-start', event => {
    if (!owns(event) || !geometry?.panel) return;
    drag = { cursor: screen.getCursorScreenPoint(), offset: { ...offset } };
  });
  ipcMain.on('quick-chat:drag-move', event => { if (owns(event) && drag) positionQuickChat(); });
  ipcMain.on('quick-chat:drag-end', event => {
    if (!owns(event) || !drag) return;
    positionQuickChat(); drag = undefined; lastNearby = Date.now(); saveOffsets();
  });
  ipcMain.on('quick-chat:focus', event => {
    if (!owns(event)) return;
    const bar = desktopWindows.quickChat;
    if (bar && !bar.isFocusable()) bar.setFocusable(true);
    bar?.focus();
  });
  ipcMain.on('quick-chat:action', (event, action: unknown) => {
    if (!owns(event)) return;
    if (action === 'note') openNoteEditor();
    else if (action === 'knowledge') openKnowledgeRepository();
    else if (action === 'menu') openMenuWindow();
  });
  ipcMain.on('quick-chat:history', event => {
    if (!owns(event)) return;
    openHistory();
  });
  ipcMain.handle('quick-chat:openLink', async (event, value: unknown) => {
    const fromHistory = event.sender === desktopWindows.chat?.webContents && event.senderFrame === event.sender.mainFrame;
    if ((!owns(event) && !fromHistory) || typeof value !== 'string') return false;
    try {
      const url = new URL(value);
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return false;
      await shell.openExternal(url.href);
      return true;
    } catch { return false; }
  });
}
