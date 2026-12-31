import { BrowserWindow, screen, ipcMain } from 'electron';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { chatWindowHtml, chatWindowScript } from './chatView';
import { type WinBounds, type ScheduledReminderItem } from '../shared/types';
import { desktopWindows, htmlDataUrl, setCaptureFriendlyAlwaysOnTop, ensureChromiumRuntimeAssets } from './desktopWindows';

// 留出足够的固定空间，避免 Windows 字体放大或不同 DPI 下输入区被裁切。
const CHAT_WINDOW_SIZE = { width: 276, height: 252 };
const CHAT_WINDOW_MIN_SIZE = { width: 240, height: 220 };
let chatResizeOrigin: { cursorX: number; cursorY: number; direction: 'left' | 'right' | 'top' | 'bottom'; bounds: WinBounds } | null = null;

/** 将聊天小窗贴在小新侧边，并在屏幕边缘自动翻到另一侧。 */
export function positionChatWindow(reminders: ScheduledReminderItem[]) {
  if (!desktopWindows.pet || !desktopWindows.chat || desktopWindows.chat.isDestroyed()) return;
  const pet = desktopWindows.pet.getBounds();
  const area = screen.getDisplayMatching(pet).workArea;
  const { width } = CHAT_WINDOW_SIZE;
  const height = Math.min(area.height, CHAT_WINDOW_SIZE.height + (reminders.length > 0 ? 96 : 0));
  let x = pet.x + pet.width - 24;
  if (x + width > area.x + area.width) x = pet.x - width + 24;
  const y = pet.y + pet.height - height + 12;
  desktopWindows.chat.setBounds({
    x: Math.max(area.x, Math.min(Math.round(x), area.x + area.width - width)),
    y: Math.max(area.y, Math.min(Math.round(y), area.y + area.height - height)),
    width, height,
  });
}

export function openChatWindow(getFollowUps: () => ScheduledReminderItem[]) {
  if (!desktopWindows.pet) return false;
  if (desktopWindows.chat && !desktopWindows.chat.isDestroyed()) {
    showReminderFollowUps(getFollowUps());
    desktopWindows.chat.show();
    desktopWindows.chat.focus();
    return true;
  }
  ensureChromiumRuntimeAssets();
  desktopWindows.chat = new BrowserWindow({
    width: CHAT_WINDOW_SIZE.width,
    height: CHAT_WINDOW_SIZE.height,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    minWidth: CHAT_WINDOW_MIN_SIZE.width,
    minHeight: CHAT_WINDOW_MIN_SIZE.height,
    resizable: true,
    focusable: true,
    show: false,
    webPreferences: { contextIsolation: false, nodeIntegration: true },
  });
  setCaptureFriendlyAlwaysOnTop(desktopWindows.chat, true);
  positionChatWindow(getFollowUps());
  const current = desktopWindows.chat;
  current.on('closed', () => {
    chatResizeOrigin = null;
    if (desktopWindows.chat === current) desktopWindows.chat = null;
    desktopWindows.pet?.webContents.send('chat-window-state', false);
  });
  let avatarBase64 = '';
  try {
    avatarBase64 = readFileSync(join(__dirname, '../assets/icon.png'), 'base64');
  } catch { /* A missing decorative image should not prevent opening chat. */ }
  void current.loadURL(htmlDataUrl(chatWindowHtml(avatarBase64))).then(async () => {
    if (current.isDestroyed()) return;
    try {
      await current.webContents.executeJavaScript(chatWindowScript());
    } catch (error) {
      console.error('[chat-window] failed to initialize', error);
    }
    if (current.isDestroyed()) return;
    showReminderFollowUps(getFollowUps());
    current.show();
    current.focus();
  });
  return true;
}

function closeChatWindow() {
  if (desktopWindows.chat && !desktopWindows.chat.isDestroyed()) desktopWindows.chat.close();
}

export function showReminderFollowUps(reminders: ScheduledReminderItem[]) {
  if (desktopWindows.chat && !desktopWindows.chat.isDestroyed()) {
    positionChatWindow(reminders);
    desktopWindows.chat.webContents.send('chat-reminder-follow-ups', reminders);
  }
}

export function sendChatWindowEvent(channel: string, ...args: unknown[]) {
  desktopWindows.pet?.webContents.send(channel, ...args);
  if (desktopWindows.chat && !desktopWindows.chat.isDestroyed()) desktopWindows.chat.webContents.send(channel, ...args);
  if (desktopWindows.quickChat && !desktopWindows.quickChat.isDestroyed()) desktopWindows.quickChat.webContents.send(channel, ...args);
}

export function registerChatWindowIpc(getFollowUps: () => ScheduledReminderItem[]) {
  ipcMain.handle('pet:setChatWindowOpen', (event, open: boolean) => {
    if (event.sender !== desktopWindows.pet?.webContents) return { open: false };
    if (open) return { open: openChatWindow(getFollowUps) };
    closeChatWindow();
    return { open: false };
  });
  ipcMain.on('chat:resize-start', (event, direction: unknown) => {
    if (event.sender !== desktopWindows.chat?.webContents || !desktopWindows.chat || desktopWindows.chat.isDestroyed()) return;
    if (direction !== 'left' && direction !== 'right' && direction !== 'top' && direction !== 'bottom') return;
    const cursor = screen.getCursorScreenPoint();
    chatResizeOrigin = { cursorX: cursor.x, cursorY: cursor.y, direction, bounds: desktopWindows.chat.getBounds() };
  });
  ipcMain.on('chat:resize-move', (event) => {
    if (event.sender !== desktopWindows.chat?.webContents || !desktopWindows.chat || desktopWindows.chat.isDestroyed() || !chatResizeOrigin) return;
    const origin = chatResizeOrigin;
    const area = screen.getDisplayMatching(origin.bounds).workArea;
    const cursor = screen.getCursorScreenPoint();
    const minWidth = Math.min(CHAT_WINDOW_MIN_SIZE.width, area.width);
    const minHeight = Math.min(CHAT_WINDOW_MIN_SIZE.height, area.height);
    const right = origin.bounds.x + origin.bounds.width;
    const bottom = origin.bounds.y + origin.bounds.height;
    if (origin.direction === 'left' || origin.direction === 'right') {
      const left = origin.direction === 'left';
      const delta = cursor.x - origin.cursorX;
      const maximumWidth = left ? right - area.x : area.x + area.width - origin.bounds.x;
      const width = Math.round(Math.max(minWidth, Math.min(maximumWidth, origin.bounds.width + (left ? -delta : delta))));
      desktopWindows.chat.setBounds({ ...origin.bounds, width, x: left ? right - width : origin.bounds.x });
    } else {
      const top = origin.direction === 'top';
      const delta = cursor.y - origin.cursorY;
      const maximumHeight = top ? bottom - area.y : area.y + area.height - origin.bounds.y;
      const height = Math.round(Math.max(minHeight, Math.min(maximumHeight, origin.bounds.height + (top ? -delta : delta))));
      desktopWindows.chat.setBounds({ ...origin.bounds, height, y: top ? bottom - height : origin.bounds.y });
    }
  });
  ipcMain.on('chat:resize-end', (event) => {
    if (event.sender === desktopWindows.chat?.webContents) chatResizeOrigin = null;
  });
}
