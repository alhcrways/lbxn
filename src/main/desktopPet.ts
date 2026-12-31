import { app, BrowserWindow, screen, ipcMain, dialog } from 'electron';
import { join } from 'node:path';
import { readFileSync, writeFileSync } from 'node:fs';
import { type TrayCommand, type WinBounds, type CostumeAssets } from '../shared/types';
import { desktopWindows, setCaptureFriendlyAlwaysOnTop, isDev } from './desktopWindows';
import { positionChatWindow } from './chatWindow';
import { loadWalkingSettings, restartWalking, scheduledReminderItems, tickReminders } from './reminderDomain';
import { configWin } from './credentialStore';
import { stopForegroundMonitor } from './desktopMonitoring';
import { scanCostume } from './costumeAssets';
import { syncQuickChat } from './quickChat';

export let passthrough = false;
let transparentPassthrough = false;
let appliedIgnoreMouse: boolean | null = null;
function applyMousePassthrough() {
  if (!desktopWindows.pet) return;
  const ignore = passthrough || (!savedPetBounds && !dragState && transparentPassthrough);
  if (ignore === appliedIgnoreMouse) return;
  desktopWindows.pet.setIgnoreMouseEvents(ignore, { forward: true });
  appliedIgnoreMouse = ignore;
}
/** 打开浮层前桌宠窗口的位置，关闭浮层时据此精确还原 */
let savedPetBounds: WinBounds | null = null;

/** The pet accepts mouse input without activating over the user's current app. */
export function showPetWindow() {
  if (!desktopWindows.pet) return;
  if (savedPetBounds) {
    desktopWindows.pet.show();
    desktopWindows.pet.focus();
  } else {
    desktopWindows.pet.showInactive();
    desktopWindows.pet.moveTop();
  }
}

export function tickWalking(now: number) {
  if (!desktopWindows.pet) return;
  tickReminders(now, {
    canDisplay: desktopWindows.pet.isVisible() && !savedPetBounds,
    blocked: !!(dragState || savedPetBounds || desktopWindows.menu || configWin || desktopWindows.chat || desktopWindows.quickChat?.isVisible()) || !desktopWindows.pet.isVisible(),
    scale: petScale,
  });
}

export let petScale = 1;
export function loadPetScale() {
  try {
    const value = JSON.parse(readFileSync(join(app.getPath('userData'), 'pet-scale.json'), 'utf8'));
    if (typeof value === 'number' && Number.isFinite(value)) petScale = Math.max(0.5, Math.min(2, value));
  } catch { /* 首次启动使用默认大小 */ }
}
export function changePetScale(value: number) {
  if (!desktopWindows.pet || savedPetBounds || dragState) return;
  const previous = petScale;
  const bounds = desktopWindows.pet.getBounds();
  petScale = Math.max(0.5, Math.min(2, value));
  desktopWindows.pet.webContents.setZoomFactor(petScale);
  const width = Math.round(bounds.width / previous * petScale);
  const height = Math.round(bounds.height / previous * petScale);
  moveWindow(bounds.x + (bounds.width - width) / 2, bounds.y + bounds.height - height, { width, height });
  restartWalking();
  try { writeFileSync(join(app.getPath('userData'), 'pet-scale.json'), JSON.stringify(petScale)); }
  catch (error) { console.error('保存桌宠大小失败', error); }
}

export function createWindow() {
  loadPetScale();
  loadWalkingSettings();
  const { workArea } = screen.getPrimaryDisplay();
  // 桌宠窗口默认只有人物大小；气泡/浮层出现时由渲染进程动态调整尺寸
  const width = Math.round(170 * petScale);
  const height = Math.round(204 * petScale);

  desktopWindows.pet = new BrowserWindow({
    width,
    height,
    x: workArea.x + workArea.width - width - 60,
    y: workArea.y + workArea.height - height - 40,
    transparent: true,
    frame: false,
    resizable: false,
    movable: false, // 位置由渲染进程拖拽逻辑控制
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    // Do not deactivate/minimize the foreground application when the pet is
    // clicked. Chat and menus have their own focusable windows for text input.
    focusable: process.platform !== 'win32',
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    show: false,
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  desktopWindows.pet.webContents.on('did-finish-load', () => desktopWindows.pet?.webContents.setZoomFactor(petScale));
  setCaptureFriendlyAlwaysOnTop(desktopWindows.pet, true);

  if (isDev) {
    desktopWindows.pet.loadURL(process.env.ELECTRON_START_URL!);
    desktopWindows.pet.webContents.openDevTools({ mode: 'detach' });
  } else {
    desktopWindows.pet.loadFile(join(__dirname, '../dist/index.html'));
  }

  desktopWindows.pet.once('ready-to-show', () => {
    const w = desktopWindows.pet;
    if (!w) return;
    showPetWindow();
    // 置顶失败降级提示（PRD 边界情况：权限不足）
    if (!w.isAlwaysOnTop()) {
      dialog.showMessageBox(w, {
        type: 'info',
        message: '小新需要置顶权限才能陪你哦～请在系统设置中启用',
      });
    }
  });

  // 系统坐标轮询不依赖窗口收到鼠标事件，穿透后仍能恢复人物交互。
  appliedIgnoreMouse = null;
  transparentPassthrough = false;
  const cursorTimer = setInterval(() => {
    const pet = desktopWindows.pet;
    if (!pet || pet.isDestroyed()) return;
    tickWalking(Date.now());
    syncQuickChat(!!(dragState || savedPetBounds || desktopWindows.menu || configWin || desktopWindows.chat));
    const cursor = screen.getCursorScreenPoint(), bounds = pet.getBounds();
    const zoom = pet.webContents.getZoomFactor();
    pet.webContents.send('pet-cursor-position', { x: (cursor.x - bounds.x) / zoom, y: (cursor.y - bounds.y) / zoom });
  }, 16);
  cursorTimer.unref();
  desktopWindows.pet.on('closed', () => {
    clearInterval(cursorTimer);
    stopForegroundMonitor();
    if (desktopWindows.chat && !desktopWindows.chat.isDestroyed()) desktopWindows.chat.close();
    desktopWindows.quickChat?.close();
    desktopWindows.pet = null;
  });
}

/** 拖拽移动窗口，并限制在显示器工作区内 */
function moveWindow(x: number, y: number, size: { width: number; height: number }) {
  if (!desktopWindows.pet) return;
  const displays = screen.getAllDisplays();
  // 找到距离最近的显示器，取其工作区做夹取
  let target = screen.getPrimaryDisplay().workArea;
  let bestDist = Infinity;
  for (const d of displays) {
    const wa = d.workArea;
    const cx = Math.max(wa.x, Math.min(x, wa.x + wa.width));
    const cy = Math.max(wa.y, Math.min(y, wa.y + wa.height));
    const dist = (cx - x) ** 2 + (cy - y) ** 2;
    if (dist < bestDist) {
      bestDist = dist;
      target = wa;
    }
  }
  const nx = Math.round(Math.min(Math.max(x, target.x), target.x + target.width - size.width));
  const ny = Math.round(Math.min(Math.max(y, target.y), target.y + target.height - size.height));
  // 必须用 setBounds 显式钉死尺寸：Windows 上 transparent 窗口调用 setPosition
  // 在 DPI 缩放下会引发尺寸持续漂移（表现为鼠标停住后小新还在自己移动）
  desktopWindows.pet.setBounds({ x: nx, y: ny, width: size.width, height: size.height });
  positionChatWindow(scheduledReminderItems());
}

/**
 * 主进程接管拖拽：轮询系统光标位置来移动窗口。
 * getCursorScreenPoint() 与 getBounds()/setPosition() 同处 DIP 坐标系，
 * 彻底规避渲染进程 clientX/Y 的 DPI 换算误差，以及拖拽途中窗口
 * 因气泡出现/消失而伸缩导致的抓取基准失效（表现为"一拖就往上飘"）。
 */
let dragState: {
  cursor: { x: number; y: number };
  origin: { x: number; y: number };
  /** 拖拽开始时的窗口尺寸快照：tick 中 setBounds 显式保持，防 DPI 漂移 */
  size: { width: number; height: number };
  prev: { t: number; x: number; y: number };
  speed: number;
  timer: ReturnType<typeof setInterval>;
} | null = null;

export function startDrag() {
  if (!desktopWindows.pet) return { ok: false };
  const b = desktopWindows.pet.getBounds();
  const c = screen.getCursorScreenPoint();
  // 若上一次拖拽未正常结束（松手事件丢失导致卡死），先清理旧轮询，
  // 避免多个定时器叠加、窗口被旧基准拖走
  if (dragState) clearInterval(dragState.timer);
  dragState = {
    cursor: { x: c.x, y: c.y },
    origin: { x: b.x, y: b.y },
    size: { width: b.width, height: b.height },
    prev: { t: Date.now(), x: c.x, y: c.y },
    speed: 0,
    timer: setInterval(() => {
      const ds = dragState;
      if (!ds || !desktopWindows.pet) return;
      const cur = screen.getCursorScreenPoint();
      const now = Date.now();
      const dt = now - ds.prev.t;
      if (dt > 0) {
        // 记录最近一次光标瞬时速度（px/s），用于松手时的"甩飞"判定
        ds.speed = (Math.hypot(cur.x - ds.prev.x, cur.y - ds.prev.y) / dt) * 1000;
      }
      ds.prev = { t: now, x: cur.x, y: cur.y };
      moveWindow(ds.origin.x + (cur.x - ds.cursor.x), ds.origin.y + (cur.y - ds.cursor.y), ds.size);
    }, 10),
  };
  applyMousePassthrough();
  return { ok: true };
}

export function endDrag() {
  const speed = dragState?.speed ?? 0;
  if (dragState) {
    clearInterval(dragState.timer);
    dragState = null;
    restartWalking();
  }
  applyMousePassthrough();
  return { bounds: desktopWindows.pet?.getBounds() ?? null, speed };
}

/**
 * 调整窗口尺寸：保持「底部中心」（人物所在处）锚点绝对不动。
 * 工作区空间不足时按可用空间「收缩」窗口，而不是把窗口平移进来——
 * 平移会连带人物一起位移（表现为：贴边时每弹一次气泡/菜单，小新就跳一段）。
 */
export function setWindowSize(width: number, height: number) {
  if (!desktopWindows.pet) return null;
  // 拖拽进行中冻结尺寸：伸缩会改变窗口原点，破坏拖拽的抓取基准
  if (dragState) return desktopWindows.pet.getBounds();
  const b = desktopWindows.pet.getBounds();
  const cx = b.x + b.width / 2;
  const by = b.y + b.height;
  // 找到锚点所在（或最近）显示器的工作区
  let target = screen.getPrimaryDisplay().workArea;
  let bestDist = Infinity;
  for (const d of screen.getAllDisplays()) {
    const wa = d.workArea;
    const px = Math.max(wa.x, Math.min(cx, wa.x + wa.width));
    const py = Math.max(wa.y, Math.min(by, wa.y + wa.height));
    const dist = (px - cx) ** 2 + (py - by) ** 2;
    if (dist < bestDist) {
      bestDist = dist;
      target = wa;
    }
  }
  // 人物中心到工作区左/右/上边缘的可用空间（拖拽夹取保证窗口始终完整落在工作区内，
  // 因此可用空间至少能容纳人物本体 170×204）
  const availW = Math.min(2 * (cx - target.x), 2 * (target.x + target.width - cx));
  const availH = by - target.y;
  const w = Math.round(Math.max(Math.min(width * petScale, availW), 170 * petScale));
  const h = Math.round(Math.max(Math.min(height * petScale, availH), 204 * petScale));
  if (b.width === w && b.height === h) return b;
  desktopWindows.pet.setBounds({ x: Math.round(cx - w / 2), y: Math.round(by - h), width: w, height: h });
  restartWalking();
  return desktopWindows.pet.getBounds();
}

export function sendTrayCommand(cmd: TrayCommand) {
  desktopWindows.pet?.webContents.send('tray-command', cmd);
  if (cmd === 'quit') {
    app.quit();
  } else if (cmd === 'toggle-passthrough') {
    passthrough = !passthrough;
    applyMousePassthrough();
  } else if (cmd === 'toggle-top') {
    if (desktopWindows.pet) setCaptureFriendlyAlwaysOnTop(desktopWindows.pet, !desktopWindows.pet.isAlwaysOnTop());
  } else if (cmd === 'show-hide') {
    if (desktopWindows.pet?.isVisible()) desktopWindows.pet.hide();
    else showPetWindow();
  }
}

export function registerPetWindowIpc() {
  ipcMain.handle('pet:dragStart', () => startDrag());
  ipcMain.handle('pet:dragEnd', () => endDrag());
  ipcMain.handle('pet:setWindowSize', (_e, w: number, h: number) => setWindowSize(w, h));
  ipcMain.handle('pet:setIgnoreMouseEvents', (event, flag: boolean) => {
    if (event.sender !== desktopWindows.pet?.webContents || typeof flag !== 'boolean') return;
    passthrough = flag;
    applyMousePassthrough();
  });
  ipcMain.on('pet:transparentPassthrough', (event, flag: boolean) => {
    if (event.sender !== desktopWindows.pet?.webContents || typeof flag !== 'boolean') return;
    transparentPassthrough = flag;
    applyMousePassthrough();
  });
  // 浮层（养成 / 日记）打开：记住桌宠当前位置，把窗口移动到「屏幕工作区内、
  // 完整可见」的位置（居中）。这样即使桌宠贴在屏幕顶部/边缘，浮层也不会被裁切。
  ipcMain.handle('pet:openOverlay', () => {
    if (!desktopWindows.pet) {
      return null;
    }
    if (!savedPetBounds) savedPetBounds = desktopWindows.pet.getBounds();
    applyMousePassthrough();
    const { workArea } = screen.getPrimaryDisplay();
    desktopWindows.pet.webContents.setZoomFactor(1);
    const w = 380;
    const h = 560;
    const x = Math.max(
      workArea.x,
      Math.min(Math.round(workArea.x + (workArea.width - w) / 2), workArea.x + workArea.width - w),
    );
    const y = Math.max(
      workArea.y,
      Math.min(Math.round(workArea.y + (workArea.height - h) / 2), workArea.y + workArea.height - h),
    );
    desktopWindows.pet.setBounds({ x, y, width: w, height: h });
    desktopWindows.pet.setFocusable(true);
    // 右键菜单是独立 BrowserWindow 且 focusable，关闭后焦点会跑到桌面/其他应用，
    // 主窗口虽 alwaysOnTop 但未激活会被遮挡——这里显式 show + focus + moveTop 强制置顶
    setCaptureFriendlyAlwaysOnTop(desktopWindows.pet, true);
    desktopWindows.pet.show();
    desktopWindows.pet.focus();
    desktopWindows.pet.moveTop();
    return savedPetBounds;
  });

  // 浮层关闭：精确还原回桌宠原来的位置与尺寸，小新原地复现
  ipcMain.handle('pet:closeOverlay', () => {
    if (!desktopWindows.pet) return;
    const b = savedPetBounds ?? { x: 0, y: 0, width: 170, height: 204 };
    desktopWindows.pet.setBounds(b);
    desktopWindows.pet.webContents.setZoomFactor(petScale);
    savedPetBounds = null;
    desktopWindows.pet.setFocusable(process.platform !== 'win32');
    applyMousePassthrough();
  });

  // 渲染进程右键菜单里的指令转发（鼠标穿透切换 / 退出等），复用托盘逻辑
  ipcMain.handle('pet:command', (_e, cmd: TrayCommand) => {
    sendTrayCommand(cmd);
  });
  ipcMain.handle('pet:quit', () => app.quit());

  // 扫描 character/{costume}/ 目录，返回该形象的完整资源清单（姿态单图/动画 + 随机池 + 时段池）
  // 形象资产清单：电脑端换装预览 / 渲染与手机端 /assets 共用同一套扫描
  ipcMain.handle('pet:listCostumeAssets', (_e, costume: string): CostumeAssets => scanCostume(costume));
}

export function isPetDragging() { return !!dragState; }
