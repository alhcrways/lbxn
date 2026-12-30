import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('screenRegion', {
  image: () => ipcRenderer.invoke('screen-region:image'),
  finish: (region: unknown) => ipcRenderer.invoke('screen-region:finish', region),
});
