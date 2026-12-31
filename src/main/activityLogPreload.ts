import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('activityLog', {
  read: (day: string) => ipcRenderer.invoke('activity-log:read', day),
  configure: (settings: unknown) => ipcRenderer.invoke('activity-log:configure', settings),
  remove: (day: string) => ipcRenderer.invoke('activity-log:remove', day),
  openPage: (day: string, url: string) => ipcRenderer.invoke('activity-log:open-page', day, url),
  browserTools: () => ipcRenderer.invoke('activity-log:browser-tools'),
});
