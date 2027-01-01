import { app, BrowserWindow, Tray, Menu, screen, ipcMain, nativeImage, dialog, type Rectangle } from 'electron';
import { join } from 'node:path';
import { CONTROL_MENU_SIZE, controlMenuHtml, controlMenuScript } from './menuView';
import { desktopWindows, htmlDataUrl, setCaptureFriendlyAlwaysOnTop, ensureChromiumRuntimeAssets } from './desktopWindows';
import { passthrough, petScale, changePetScale, sendTrayCommand, isPetDragging } from './desktopPet';
import { breakReminder, toggleWalking } from './reminderDomain';
import { openKnowledgeRepository, openNoteEditor } from './knowledgeRepository';
import { availableSelectionShortcuts } from './selectionKnowledge';
import { openScreenHelp, isScreenHelpCommand } from './screenHelp';
import { openLlmConfigWindow } from './credentialStore';
import { openActivityLog, activityLog } from './activityLogRuntime';
import { windowActivityState, folderCleanupState, configureWindowActivity, configureFolderCleanup } from './desktopMonitoring';
import { openWeatherSettings } from './weatherSettings';
import { toggleMobileServer } from './mobileServer';
import { getData, setData, appendLog } from './store';
import { runChatTurn } from './chatService';
import type { PetState, ChatMessage } from '../shared/types';
import { setupSocial } from './socialWindow';
let tray: Tray | null = null;
let social: ReturnType<typeof setupSocial> | null = null;
let rebuildTrayMenu: (() => void) | null = null;
let compactMenuBounds: Rectangle | null = null;
export function openMenuWindow() {
  if (!desktopWindows.pet) return;
  if (isPetDragging()) return; // 拖拽中不弹
  if (desktopWindows.menu) {
    desktopWindows.menu.close(); // 已打开 → 再次右键关闭
    return;
  }

  ensureChromiumRuntimeAssets();
  const b = desktopWindows.pet.getBounds();
  const { workArea } = screen.getDisplayMatching(b);
  const menuW = CONTROL_MENU_SIZE.width;
  const menuH = Math.min(workArea.height, CONTROL_MENU_SIZE.height);
  // 菜单锚定在小新头顶上方居中
  let mx = Math.round(b.x + (b.width - menuW) / 2);
  let my = Math.round(b.y - menuH - 8);
  // 上方空间不足 → 翻到小新下方
  if (my < workArea.y) {
    my = Math.round(b.y + b.height + 8);
  }
  // 水平夹取到工作区内
  mx = Math.max(workArea.x, Math.min(mx, workArea.x + workArea.width - menuW));
  my = Math.max(workArea.y, Math.min(my, workArea.y + workArea.height - menuH));

  const html = controlMenuHtml(breakReminder.enabled, breakReminder.intervalMinutes, windowActivityState, folderCleanupState.enabled, availableSelectionShortcuts);

  desktopWindows.menu = new BrowserWindow({
    x: mx,
    y: my,
    width: menuW,
    height: menuH,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    focusable: true,
    show: false,
    webPreferences: {
      contextIsolation: false,
      nodeIntegration: true,
    },
  });
  setCaptureFriendlyAlwaysOnTop(desktopWindows.menu, true);

  const currentMenu = desktopWindows.menu;
  void currentMenu.loadURL(htmlDataUrl(html)).then(async () => {
    if (currentMenu.isDestroyed()) return;
    try {
      await currentMenu.webContents.executeJavaScript(controlMenuScript());
      currentMenu.webContents.send('window-activity-state', { ...windowActivityState });
      currentMenu.webContents.send('folder-cleanup-state', { ...folderCleanupState });
    } catch (error) {
      console.error('[control-menu] failed to initialize', error);
      return;
    }
    if (!currentMenu.isDestroyed()) {
      currentMenu.show();
      currentMenu.focus();
    }
  });

  // 面板保持打开，由关闭按钮、Escape 或再次右键手动收起。
  desktopWindows.menu.on('closed', () => {
    desktopWindows.menu = null;
    compactMenuBounds = null;
  });
}


function handleMenuCommand(cmd: string) {
  if (cmd === 'toggle-walking') { toggleWalking(); return; }
  if (cmd === 'size-smaller') { changePetScale(petScale - 0.1); return; }
  if (cmd === 'size-reset') { changePetScale(1); return; }
  if (cmd === 'size-larger') { changePetScale(petScale + 0.1); return; }
  switch (cmd) {
    case 'friends': social?.open(); break;
    case 'screen-help': desktopWindows.menu?.close(); void openScreenHelp().catch(() => dialog.showErrorBox('截图问答','无法打开截图问答。')); break;
    case 'note': openNoteEditor(); break;
    case 'knowledge': openKnowledgeRepository(); break;
    case 'mobile': toggleMobileServer(); break;
    case 'llmconfig': openLlmConfigWindow(); break;
    case 'passthrough': sendTrayCommand('toggle-passthrough'); break;
    case 'quit': sendTrayCommand('quit'); break;
  }
}
export function createTray() {
  const icon = nativeImage.createFromPath(join(__dirname, '../assets/icon.png'));
  tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon.resize({width:16,height:16}));
  tray.setToolTip('蜡笔小新桌宠');
  const rebuild = () => tray?.setContextMenu(Menu.buildFromTemplate([
    {label:'好友消息 / 加好友',click:()=>social?.open()},
    {label:'春日部控制台',click:openMenuWindow},
    {label:'养成系统',click:()=>sendTrayCommand('open-growth')},
    {label:'天气提醒设置',click:openWeatherSettings},
    {label:'桌宠大小',submenu:[
      {label:'缩小',click:()=>changePetScale(petScale-0.1)},
      {label:'恢复默认大小',click:()=>changePetScale(1)},
      {label:'放大',click:()=>changePetScale(petScale+0.1)}]},
    {label:'护眼走动提醒',type:'checkbox',checked:breakReminder.enabled,click:()=>{toggleWalking();rebuild();}},
    {label:'随窗口切换姿态',type:'checkbox',checked:windowActivityState.enabled,enabled:windowActivityState.supported,click:()=>{configureWindowActivity(!windowActivityState.enabled,refreshTrayMenu);}},
    {label:'自动整理重复文件夹',type:'checkbox',checked:folderCleanupState.enabled,enabled:folderCleanupState.supported,click:()=>{configureFolderCleanup(!folderCleanupState.enabled,refreshTrayMenu);}},
    {label:'便利贴 / 便签夹',click:()=>openNoteEditor()},{label:'知识仓库',click:()=>openKnowledgeRepository()},
    {label:'截图问答',click:()=>{void openScreenHelp();}},{label:'聊天设置',click:openLlmConfigWindow},
    {label:'活动记录',click:openActivityLog},{label:'手机连接',click:toggleMobileServer},
    {type:'separator'},{label:'鼠标穿透',type:'checkbox',checked:passthrough,click:()=>{sendTrayCommand('toggle-passthrough');rebuild();}},
    {label:'窗口置顶',click:()=>sendTrayCommand('toggle-top')},{label:'显示 / 隐藏小新',click:()=>sendTrayCommand('show-hide')},
    {type:'separator'},{label:'退出',click:()=>app.quit()}
  ]));
  rebuildTrayMenu=rebuild; rebuild();
}
export function refreshTrayMenu() { rebuildTrayMenu?.(); }
export function startDesktopSocial() {
  social = setupSocial(() => desktopWindows.pet, count => {
    desktopWindows.pet?.webContents.send('friends-unread', count);
    tray?.setToolTip(count ? `蜡笔小新桌宠 · ${count} 条好友消息/申请未查看` : '蜡笔小新桌宠');
  });
}
export function registerDesktopMenuIpc() {
  ipcMain.handle('pet:openMenu',()=>openMenuWindow());
  ipcMain.on('menu-cmd',(event,cmd:string)=>{
    if(event.sender!==desktopWindows.menu?.webContents) return;
    if(cmd==='close-menu') {desktopWindows.menu?.close();return;} handleMenuCommand(cmd);
  });
  ipcMain.handle('pet:chat',async (event,message:string)=>{
    if (![desktopWindows.pet?.webContents,desktopWindows.chat?.webContents,desktopWindows.quickChat?.webContents].includes(event.sender)) return {ok:false,error:'无效窗口'};
    if(typeof message!=='string'||!message.trim()) return {ok:false,error:'EMPTY'};
    if(isScreenHelpCommand(message)) { await openScreenHelp(); return {ok:true,response:'截图问答已打开。'}; }
    const activityResponse=activityLog?.answer(message);
    if(activityResponse) return {ok:true,response:activityResponse};
    const state=getData('state') as PetState;
    setData('state',{...state,lastInteractionAt:Date.now(),totalInteractions:state.totalInteractions+1});
    appendLog({type:'chat',text:'对小新说：'+message.slice(0,12000)});
    return runChatTurn(message.slice(0,12000));
  });
  ipcMain.handle('pet:getChatHistory',()=>getData('chat') as ChatMessage[]);
}

