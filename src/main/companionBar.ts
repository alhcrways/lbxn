import { BrowserWindow, ipcMain, screen, type Rectangle } from 'electron';
import { desktopWindows, htmlDataUrl, setCaptureFriendlyAlwaysOnTop } from './desktopWindows';

const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><style>
*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;background:transparent;font:12px "Microsoft YaHei UI",sans-serif;color:#594332;overflow:hidden}
body{display:flex;align-items:center;justify-content:flex-start}body[data-left=true]{justify-content:flex-start;flex-direction:row-reverse}
button{font:inherit;color:inherit;cursor:pointer}#dot{flex:none;width:32px;height:32px;border:0;border-radius:50%;background:transparent;display:grid;place-items:center}
#dot:before{content:'';width:11px;height:11px;border-radius:50%;background:#a10b0c;box-shadow:0 1px 4px #59433255}
#tools{display:none;align-items:center;gap:3px;padding:5px 7px;border:1.5px solid #594332;border-radius:12px;background:#fff8df;box-shadow:0 2px 0 #59433230}
body[data-open=true] #tools{display:flex}#tools button{white-space:nowrap;border:1px solid #947253;border-radius:7px;background:#fffdf3;padding:5px 6px}
button:hover,button:focus-visible{background:#f8edc9}button:focus-visible{outline:2px solid #345f72}
</style><body data-open="false" data-left="false"><button id="dot" aria-label="显示小新功能" title="点击显示小新功能"></button>
<nav id="tools" aria-label="小新功能"><button data-action="chat">聊天</button><button data-action="note">便利贴</button><button data-action="knowledge">知识库</button><button data-action="screen">截图问答</button><button data-action="menu">菜单</button></nav>
<script>
const {ipcRenderer}=require('electron');
document.getElementById('dot').onclick=()=>ipcRenderer.send('companion-bar:reveal');
document.querySelectorAll('[data-action]').forEach(b=>b.onclick=()=>ipcRenderer.send('companion-bar:action',b.dataset.action));
ipcRenderer.on('companion-bar:state',(_,state)=>{document.body.dataset.open=String(state.open);document.body.dataset.left=String(state.left);document.getElementById('dot').setAttribute('aria-expanded',String(state.open))});
</script></body></html>`;
type Actions = Record<'chat' | 'note' | 'knowledge' | 'screen' | 'menu', () => void>;
let bar: BrowserWindow | null = null, ready = false, open = false, left = true, holdUntil = 0, lastNear = 0, lastLayout = '';
let blocked = () => false;
function inside(point: Electron.Point, rect: Rectangle, margin = 0) {
  return point.x >= rect.x-margin && point.x <= rect.x+rect.width+margin && point.y >= rect.y-margin && point.y <= rect.y+rect.height+margin;
}
function position() {
  const pet = desktopWindows.pet;
  if (!bar || !pet || bar.isDestroyed() || pet.isDestroyed()) return;
  const bounds = pet.getBounds(), area = screen.getDisplayMatching(bounds).workArea;
  const preferLeft = bounds.x - 36 >= area.x;
  left = preferLeft;
  const dotX = preferLeft ? bounds.x - 36 : bounds.x + bounds.width + 4;
  const width = Math.min(open ? 310 : 32, area.width);
  const x = Math.round(Math.max(area.x, Math.min(preferLeft ? dotX + 32 - width : dotX, area.x + area.width - width)));
  const y = Math.round(Math.max(area.y, Math.min(bounds.y + bounds.height - 66, area.y + area.height - 38)));
  const layout = JSON.stringify([x,y,width,left,open]);
  if (layout !== lastLayout) {
    lastLayout = layout;
    bar.setBounds({ x, y, width, height: 38 });
    if (ready) bar.webContents.send('companion-bar:state', { open, left });
  }
}
export function createCompanionBar(actions: Actions, isBlocked: () => boolean) {
  if (bar) return;
  blocked = isBlocked;
  bar = new BrowserWindow({ width: 32, height: 38, frame: false, transparent: true, hasShadow: false,
    resizable: false, skipTaskbar: true, alwaysOnTop: true, show: false,
    webPreferences: { contextIsolation: false, nodeIntegration: true } });
  const current = bar;
  desktopWindows.quickChat = current;
  setCaptureFriendlyAlwaysOnTop(current, true);
  current.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  current.webContents.on('will-navigate', event => event.preventDefault());
  current.on('closed', () => { if (bar === current) { bar = null; desktopWindows.quickChat = null; ready = false; } });
  void current.loadURL(htmlDataUrl(html)).then(() => { ready = true; lastLayout = ''; position(); });
  ipcMain.on('companion-bar:reveal', event => {
    if (event.sender !== current.webContents) return;
    open = !open; holdUntil = Date.now() + 2500; lastLayout = ''; position();
  });
  ipcMain.on('companion-bar:action', (event, action: unknown) => {
    if (event.sender !== current.webContents || typeof action !== 'string' || !Object.hasOwn(actions, action)) return;
    open = false; holdUntil = 0; current.hide(); lastLayout = '';
    actions[action as keyof Actions]();
  });
}
/** Follow the same system cursor poll that drives the pet's transparent hit testing. */
export function syncCompanionBar() {
  const pet = desktopWindows.pet;
  if (!ready || !bar || !pet || bar.isDestroyed() || pet.isDestroyed()) return;
  if (blocked() || desktopWindows.capturingScreen || !pet.isVisible()) { bar.hide(); open = false; lastLayout = ''; return; }
  position();
  const cursor = screen.getCursorScreenPoint(), nearPet = inside(cursor, pet.getBounds(), 24);
  const nearBar = bar.isVisible() && inside(cursor, bar.getBounds(), 2);
  const time = Date.now();
  if (nearPet || nearBar) lastNear = time;
  if (open && !nearBar && time > holdUntil) { open = false; lastLayout = ''; position(); }
  if (nearPet || nearBar || open || time-lastNear < 700) { if (!bar.isVisible()) bar.showInactive(); }
  else if (bar.isVisible()) bar.hide();
}
