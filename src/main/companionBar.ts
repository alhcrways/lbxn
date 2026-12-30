import { BrowserWindow, ipcMain, screen, type Rectangle } from 'electron';
import { desktopWindows, htmlDataUrl, setCaptureFriendlyAlwaysOnTop } from './desktopWindows';

const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<style>
*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden;background:transparent;color:#594332;font:14px "Microsoft YaHei UI","Microsoft YaHei",sans-serif}
[hidden]{display:none!important}button{font:inherit;color:inherit;cursor:pointer}
#dot{position:absolute;border:0;border-radius:50%;background:transparent;display:grid;place-items:center;padding:0}
#dot::before{content:"";width:12px;height:12px;border-radius:50%;background:#a10b0c;box-shadow:0 1px 4px #59433255}
#tools{position:absolute;display:flex;align-items:center;justify-content:center;gap:3px;padding:4px 6px;background:#fff8df;border:2px solid #594332;border-radius:14px;box-shadow:0 2px 0 #59433230;white-space:nowrap}
#tools button{height:28px;padding:2px 6px;border:1px solid #947253;border-radius:8px;background:#fffdf3}
#tools button:hover,#tools button:focus-visible{background:#f8edc9}
</style></head><body>
<button id="dot" aria-label="小新功能" title="悬浮显示功能"></button>
<nav id="tools" aria-label="小新快捷功能" hidden>
<button data-action="chat">聊天</button><button data-action="note">便利贴</button><button data-action="knowledge">知识库</button><button data-action="screen">截图问答</button><button data-action="menu">菜单</button>
</nav>
<script>
const {ipcRenderer}=require('electron');
const dot=document.getElementById('dot'),tools=document.getElementById('tools');
function place(element,rect){if(!rect)return;Object.assign(element.style,{left:rect.x+'px',top:rect.y+'px',width:rect.width+'px',height:rect.height+'px'})}
dot.addEventListener('mouseenter',()=>ipcRenderer.send('companion-bar:reveal'));
dot.addEventListener('click',()=>ipcRenderer.send('companion-bar:reveal'));
tools.querySelectorAll('[data-action]').forEach(button=>button.addEventListener('click',()=>ipcRenderer.send('companion-bar:action',button.dataset.action)));
ipcRenderer.on('companion-bar:layout',(_,layout)=>{place(dot,layout.dot);place(tools,layout.tools);tools.hidden=!layout.tools;dot.setAttribute('aria-expanded',String(!!layout.tools))});
</script></body></html>`;
type Actions = Record<'chat' | 'note' | 'knowledge' | 'screen' | 'menu', () => void>;
type Layout = { bounds: Rectangle; dot: Rectangle; tools: Rectangle | null };
let bar: BrowserWindow | null = null, ready = false, open = false;
let lastNear = 0, lastToolbarHover = 0, lastLayout = '';
let blocked = () => false;
let geometry: Layout | null = null;

function inside(point: Electron.Point, rect: Rectangle, margin = 0) {
  return point.x >= rect.x - margin && point.x <= rect.x + rect.width + margin &&
    point.y >= rect.y - margin && point.y <= rect.y + rect.height + margin;
}

function petFrame(bounds: Rectangle, scale: number): Rectangle {
  const width = Math.round(170 * scale), height = Math.round(204 * scale);
  return { x: Math.round(bounds.x + (bounds.width - width) / 2), y: bounds.y + bounds.height - height, width, height };
}

function position() {
  const pet = desktopWindows.pet;
  if (!bar || !pet || bar.isDestroyed() || pet.isDestroyed()) return;
  const body = petFrame(pet.getBounds(), pet.webContents.getZoomFactor());
  const area = screen.getDisplayMatching(body).workArea;
  const toolsWidth = Math.min(300, Math.max(0, area.width - 40));
  const left = body.x - 20 - toolsWidth >= area.x;
  const clampX = (x: number, width: number) => Math.round(Math.max(area.x, Math.min(x, area.x + area.width - width)));
  const y = Math.round(Math.max(area.y, Math.min(body.y + body.height - 66, area.y + area.height - 44)));
  const dot: Rectangle = { x: clampX(left ? body.x - 20 : body.x + body.width - 20, 40), y, width: 40, height: 44 };
  const tools: Rectangle | null = open && toolsWidth > 0
    ? { x: clampX(left ? dot.x - toolsWidth : dot.x + dot.width, toolsWidth), y: y + 2, width: toolsWidth, height: 40 }
    : null;
  const rects = tools ? [dot, tools] : [dot];
  const x = Math.min(...rects.map(r => r.x)), top = Math.min(...rects.map(r => r.y));
  const bounds = { x, y: top, width: Math.max(...rects.map(r => r.x + r.width)) - x,
    height: Math.max(...rects.map(r => r.y + r.height)) - top };
  geometry = { bounds, dot, tools };
  const serialized = JSON.stringify(geometry);
  if (serialized === lastLayout) return;
  lastLayout = serialized;
  bar.setBounds(bounds);
  const local = (r: Rectangle): Rectangle => ({ ...r, x: r.x - x, y: r.y - top });
  if (process.platform === 'win32' || process.platform === 'linux') bar.setShape(rects.map(local));
  if (ready) bar.webContents.send('companion-bar:layout', { dot: local(dot), tools: tools ? local(tools) : null });
}

export function createCompanionBar(actions: Actions, isBlocked: () => boolean) {
  if (bar) return;
  blocked = isBlocked;
  bar = new BrowserWindow({ width: 40, height: 44, frame: false, transparent: true, hasShadow: false,
    resizable: false, skipTaskbar: true, focusable: false, alwaysOnTop: true, show: false,
    webPreferences: { contextIsolation: false, nodeIntegration: true } });
  const current = bar;
  desktopWindows.quickChat = current;
  setCaptureFriendlyAlwaysOnTop(current, true);
  current.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  current.webContents.on('will-navigate', event => event.preventDefault());
  current.on('closed', () => {
    if (bar === current) { bar = null; desktopWindows.quickChat = null; ready = false; geometry = null; lastLayout = ''; }
  });
  void current.loadURL(htmlDataUrl(html)).then(() => { if (!current.isDestroyed()) { ready = true; lastLayout = ''; position(); } });
  const owns = (event: Electron.IpcMainEvent) => event.sender === current.webContents && event.senderFrame === event.sender.mainFrame;
  ipcMain.on('companion-bar:reveal', event => {
    if (!owns(event) || blocked()) return;
    open = true; lastToolbarHover = Date.now(); position();
  });
  ipcMain.on('companion-bar:action', (event, action: unknown) => {
    if (!owns(event) || typeof action !== 'string' || !Object.hasOwn(actions, action)) return;
    open = false; current.hide(); lastLayout = '';
    actions[action as keyof Actions]();
  });
}

/** Keep the dot and its toolbar available while the pointer moves between them. */
export function syncCompanionBar() {
  const pet = desktopWindows.pet;
  if (!ready || !bar || !pet || bar.isDestroyed() || pet.isDestroyed()) return;
  if (blocked() || desktopWindows.capturingScreen || !pet.isVisible()) {
    bar.hide(); open = false; lastLayout = ''; return;
  }
  position();
  if (!geometry) return;
  const cursor = screen.getCursorScreenPoint(), now = Date.now();
  const body = petFrame(pet.getBounds(), pet.webContents.getZoomFactor());
  const overDot = bar.isVisible() && inside(cursor, geometry.dot, 1);
  const overTools = bar.isVisible() && !!geometry.tools && inside(cursor, geometry.tools, 3);
  if (overDot || overTools) {
    lastToolbarHover = now;
    if (!open) { open = true; position(); }
  } else if (open && now - lastToolbarHover > 450) {
    open = false; position();
  }
  const nearPet = inside(cursor, body, 24);
  if (nearPet || overDot || overTools) lastNear = now;
  if (nearPet || open || now - lastNear < 700) { if (!bar.isVisible()) bar.showInactive(); }
  else if (bar.isVisible()) bar.hide();
}
