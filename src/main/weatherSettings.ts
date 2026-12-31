import { BrowserWindow, ipcMain } from 'electron';
import { htmlDataUrl, setCaptureFriendlyAlwaysOnTop } from './desktopWindows';
import { configureWeatherMonitor, weatherMonitorSettings } from './weatherMonitorRuntime';
let panel: BrowserWindow | null = null;
export function openWeatherSettings() {
  if (panel && !panel.isDestroyed()) { panel.focus(); return; }
  panel = new BrowserWindow({width:340,height:300,frame:false,transparent:true,alwaysOnTop:true,
    skipTaskbar:true,resizable:false,webPreferences:{contextIsolation:false,nodeIntegration:true}});
  const current=panel;
  setCaptureFriendlyAlwaysOnTop(current,true);
  const settings=weatherMonitorSettings();
  const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><style>
    *{box-sizing:border-box}body{margin:5px;background:#d5e7ee;color:#594332;font:14px "Microsoft YaHei",sans-serif;border:2px solid #594332;border-radius:16px;padding:14px}
    header{display:flex;justify-content:space-between;font-weight:bold;-webkit-app-region:drag}button,input{-webkit-app-region:no-drag;font:inherit;color:inherit}
    label{display:flex;align-items:center;justify-content:space-between;margin:12px 0}input{max-width:145px}button{background:#fffdf3;border:1px solid #947253;border-radius:6px;padding:4px 10px;cursor:pointer}#status{color:#a84d3c}
  </style><header>天气提醒设置<button id="close">×</button></header><form id="form">
    <label>启用提醒<input id="enabled" type="checkbox"></label>
    <label>城市或地区<input id="location" required minlength="2" maxlength="60"></label>
    <label>检查时间<input id="time" type="time" required></label>
    <label>温差阈值 °C<input id="threshold" type="number" min="1" max="15" required></label>
    <button type="submit">保存</button><span id="status"></span></form><script>
    const {ipcRenderer}=require('electron'),get=id=>document.getElementById(id);
    const initial=${JSON.stringify(settings).replace(/</g,String.fromCharCode(92)+'u003c')};
    get('enabled').checked=initial.enabled;get('location').value=initial.location;
    get('time').value=initial.time;get('threshold').value=initial.threshold;
    get('close').onclick=()=>window.close();
    get('form').onsubmit=async e=>{e.preventDefault();const result=await ipcRenderer.invoke('weather:save',{
      enabled:get('enabled').checked,location:get('location').value,time:get('time').value,threshold:Number(get('threshold').value)});
      if(result.ok)window.close();else get('status').textContent=result.error||'保存失败';};
  </script></html>`;
  void current.loadURL(htmlDataUrl(html));
  current.on('closed',()=>{if(panel===current)panel=null;});
}
export function registerWeatherSettingsIpc() {
  ipcMain.handle('weather:save',(event,value:unknown)=>{
    if(event.sender!==panel?.webContents || event.senderFrame!==event.sender.mainFrame) return {ok:false};
    return configureWeatherMonitor(value);
  });
}
