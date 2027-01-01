// preload：通过 contextBridge 暴露安全 API 给渲染进程
import { contextBridge, ipcRenderer } from 'electron';
import type { StoreKey, TrayCommand, WinBounds, LogEntry, ChatMessage, CostumeAssets, WalkingState } from '../shared/types';
import type { WindowActivityState } from '../shared/windowActivity';
import type { PetTimerState } from '../shared/petTimer';

const api = {
  openFriends: () => ipcRenderer.invoke('pet:openFriends'),
  friendsUnread: () => ipcRenderer.invoke('pet:friendsUnread') as Promise<number>,
  onFriendsUnread: (cb: (count: number) => void) => {
    const listener = (_event: unknown, count: number) => cb(count);
    ipcRenderer.on('friends-unread', listener);
    return () => { ipcRenderer.off('friends-unread', listener); };
  },
  getPetTimer: () => ipcRenderer.invoke('pet:getTimer') as Promise<PetTimerState | null>,
  togglePetTimer: () => ipcRenderer.invoke('quick-chat:toggle-timer') as Promise<PetTimerState | null>,
  resetPetTimer: () => ipcRenderer.invoke('quick-chat:reset-timer') as Promise<PetTimerState | null>,
  onPetTimer: (cb: (state: PetTimerState) => void) => {
    const listener = (_event: unknown, state: PetTimerState) => cb(state);
    ipcRenderer.on('pet-timer-state', listener);
    return () => { ipcRenderer.off('pet-timer-state', listener); };
  },
  getWindowActivity: () => ipcRenderer.invoke('pet:getWindowActivity') as Promise<WindowActivityState | null>,
  onWindowActivity: (cb: (state: WindowActivityState) => void) => {
    const listener = (_event: unknown, state: WindowActivityState) => cb(state);
    ipcRenderer.on('window-activity-state', listener);
    return () => { ipcRenderer.off('window-activity-state', listener); };
  },
  // ---- 数据 ----
  getData: (key: StoreKey) => ipcRenderer.invoke('pet:getData', key) as Promise<unknown>,
  setData: (key: StoreKey, value: unknown) =>
    ipcRenderer.invoke('pet:setData', key, value) as Promise<{ ok: boolean; error?: string }>,
  appendLog: (entry: { type: LogEntry['type']; text: string; note?: string }) =>
    ipcRenderer.invoke('pet:appendLog', entry) as Promise<{ result: LogEntry; ok: boolean; error?: string }>,
  updateLogNote: (id: string, note: string) =>
    ipcRenderer.invoke('pet:updateLogNote', id, note) as Promise<{ ok: boolean; error?: string }>,
  dismissWalkingReminder: () => ipcRenderer.invoke('pet:dismissWalkingReminder') as Promise<WalkingState>,
  snoozeBreakReminder: () => ipcRenderer.invoke('pet:snoozeBreakReminder') as Promise<WalkingState | null>,
  completeScheduledReminder: (id: string) =>
    ipcRenderer.invoke('pet:completeScheduledReminder', id) as Promise<{ ok: boolean; error?: string }>,
  recommendSpeakingCourse: (key: string) =>
    ipcRenderer.invoke('pet:speaking-practice', key, 'recommend') as Promise<{ ok: boolean; error?: string }>,
  getWalkingState: () => ipcRenderer.invoke('pet:getWalkingState') as Promise<WalkingState>,
  setPetPointerHeld: (held: boolean) => ipcRenderer.send('pet:pointerHeld', held),
  setWalkingReady: (ready: boolean) => ipcRenderer.send('pet:walkingReady', ready),
  onWalkingState: (cb: (state: WalkingState) => void) => {
    const listener = (_event: unknown, state: WalkingState) => cb(state);
    ipcRenderer.on('walking-state', listener);
    return () => { ipcRenderer.off('walking-state', listener); };
  },
  // ---- 窗口 ----
  dragStart: () => ipcRenderer.invoke('pet:dragStart') as Promise<{ ok: boolean }>,
  dragEnd: () =>
    ipcRenderer.invoke('pet:dragEnd') as Promise<{ bounds: WinBounds | null; speed: number } | null>,
  setWindowSize: (width: number, height: number) =>
    ipcRenderer.invoke('pet:setWindowSize', width, height) as Promise<WinBounds | null>,
  /** 打开或关闭独立聊天小窗；主桌宠窗口不再因聊天而伸缩。 */
  setChatWindowOpen: (open: boolean) =>
    ipcRenderer.invoke('pet:setChatWindowOpen', open) as Promise<{ open: boolean }>,
  openQuickChat: () => ipcRenderer.invoke('pet:openQuickChat') as Promise<{ open: boolean }>,
  onChatWindowState: (cb: (open: boolean) => void) => {
    const listener = (_e: unknown, open: boolean) => cb(open);
    ipcRenderer.on('chat-window-state', listener);
    return () => { ipcRenderer.off('chat-window-state', listener); };
  },
  onChatStatus: (cb: (busy: boolean) => void) => {
    const listener = (_e: unknown, busy: boolean) => cb(busy);
    ipcRenderer.on('chat-status', listener);
    return () => { ipcRenderer.off('chat-status', listener); };
  },
  setTransparentPassthrough: (flag: boolean) => ipcRenderer.send('pet:transparentPassthrough', flag),
  onCursorPosition: (cb: (point: { x: number; y: number }) => void) => {
    const listener = (_event: unknown, point: { x: number; y: number }) => cb(point);
    ipcRenderer.on('pet-cursor-position', listener);
    return () => { ipcRenderer.off('pet-cursor-position', listener); };
  },
  setIgnoreMouseEvents: (flag: boolean) => ipcRenderer.invoke('pet:setIgnoreMouseEvents', flag),
  /** 打开浮层：记住桌宠位置并把窗口移到屏幕内完整可见处 */
  openOverlay: () => ipcRenderer.invoke('pet:openOverlay') as Promise<WinBounds | null>,
  /** 关闭浮层：精确还原桌宠位置 */
  closeOverlay: () => ipcRenderer.invoke('pet:closeOverlay'),
  /** 右键菜单指令转发（穿透切换 / 退出） */
  command: (cmd: TrayCommand) => ipcRenderer.invoke('pet:command', cmd),
  /** 右键 → 弹出独立菜单窗口 */
  openMenu: () => ipcRenderer.invoke('pet:openMenu'),
  listCostumeAssets: (costume: string) => ipcRenderer.invoke('pet:listCostumeAssets', costume) as Promise<CostumeAssets>,
  // ---- 聊天（DeepSeek 流式） ----
  /** 发送聊天消息，流式 chunk 通过 onChatChunk 回调推送 */
  chat: (message: string) =>
    ipcRenderer.invoke('pet:chat', message) as Promise<{ ok: boolean; response?: string; error?: string }>,
  /** 流式 chunk 回调，返回取消订阅函数 */
  onChatChunk: (cb: (delta: string) => void) => {
    const listener = (_e: unknown, delta: string) => cb(delta);
    ipcRenderer.on('chat-chunk', listener);
    return () => { ipcRenderer.off('chat-chunk', listener); };
  },
  /** 聊天完成回调，返回取消订阅函数 */
  onChatDone: (cb: (fullText: string) => void) => {
    const listener = (_e: unknown, text: string) => cb(text);
    ipcRenderer.on('chat-done', listener);
    return () => { ipcRenderer.off('chat-done', listener); };
  },
  /** 聊天错误回调，返回取消订阅函数 */
  onChatError: (cb: (error: string) => void) => {
    const listener = (_e: unknown, error: string) => cb(error);
    ipcRenderer.on('chat-error', listener);
    return () => { ipcRenderer.off('chat-error', listener); };
  },
  /** 手机端消息回调（手机网页发来的留言），返回取消订阅函数 */
  onMobileMessage: (cb: (message: string) => void) => {
    const listener = (_e: unknown, message: string) => cb(message);
    ipcRenderer.on('mobile-message', listener);
    return () => { ipcRenderer.off('mobile-message', listener); };
  },
  /** 获取 LLM 配置（API Key 脱敏） */
  getLlmConfig: () =>
    ipcRenderer.invoke('pet:getLlmConfig') as Promise<{ baseUrl: string; model: string; hasApiKey: boolean }>,
  /** 获取聊天历史 */
  getChatHistory: () => ipcRenderer.invoke('pet:getChatHistory') as Promise<ChatMessage[]>,
  // ---- 托盘事件 ----
  onTrayCommand: (cb: (cmd: TrayCommand) => void) => {
    const listener = (_e: unknown, cmd: TrayCommand) => cb(cmd);
    ipcRenderer.on('tray-command', listener);
    // 返回取消订阅函数，供 effect 清理，避免 StrictMode 重复挂载叠加监听
    return () => {
      ipcRenderer.off('tray-command', listener);
    };
  },
};

contextBridge.exposeInMainWorld('petAPI', api);

export type PetAPI = typeof api;
