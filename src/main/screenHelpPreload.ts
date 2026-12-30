import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('screenHelp', {
  preview: () => ipcRenderer.invoke('screen-help:preview'),
  retake: () => ipcRenderer.invoke('screen-help:retake'),
  analyze: (question: string) => ipcRenderer.invoke('screen-help:analyze', question),
  onChunk: (callback: (delta: string) => void) => {
    ipcRenderer.on('screen-help:chunk', (_event, delta: string) => callback(delta));
  },
});
