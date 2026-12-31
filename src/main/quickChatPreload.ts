import { contextBridge, ipcRenderer } from 'electron';
import type { PetTimerState } from '../shared/petTimer';

contextBridge.exposeInMainWorld('quickChat', {
  getTimer: () => ipcRenderer.invoke('pet:getTimer') as Promise<PetTimerState | null>,
  toggleTimer: () => ipcRenderer.invoke('quick-chat:toggle-timer') as Promise<PetTimerState | null>,
  onTimer: (callback: (state: PetTimerState) => void) => {
    const listener = (_event: unknown, state: PetTimerState) => callback(state);
    ipcRenderer.on('pet-timer-state', listener);
  },
  send: (message: string) => ipcRenderer.invoke('pet:chat', message),
  action: (action: string) => ipcRenderer.send('quick-chat:action', action),
  history: () => ipcRenderer.send('quick-chat:history'),
  screenshot: () => ipcRenderer.invoke('screen-help:open'),
  layout: (expanded: boolean, reply: boolean, height: number, voiceHint: boolean, menuHeight: number) => ipcRenderer.send('quick-chat:layout', expanded, reply, height, voiceHint, menuHeight),
  voiceTyping: () => ipcRenderer.invoke('pet:startVoiceTyping'),
  focus: () => ipcRenderer.send('quick-chat:focus'),
  revealTools: () => ipcRenderer.send('quick-chat:reveal-tools'),
  openLink: (url: string) => ipcRenderer.invoke('quick-chat:openLink', url),
  onExpand: (callback: () => void) => ipcRenderer.on('quick-chat:expand', callback),
  onGeometry: (callback: (geometry: unknown) => void) => ipcRenderer.on('quick-chat:geometry', (_event, geometry: unknown) => callback(geometry)),
  startDrag: () => ipcRenderer.send('quick-chat:drag-start'),
  moveDrag: () => ipcRenderer.send('quick-chat:drag-move'),
  endDrag: () => ipcRenderer.send('quick-chat:drag-end'),
  onChunk: (callback: (text: string) => void) => ipcRenderer.on('chat-chunk', (_event, text: string) => callback(text)),
  onStatus: (callback: (busy: boolean) => void) => ipcRenderer.on('chat-status', (_event, busy: boolean) => callback(busy)),
});
