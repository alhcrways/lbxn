import { app, dialog } from 'electron';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { initStores, migrateLegacyReadingNotes } from './store';
import { guardConsolePipes } from './logging';
import { desktopWindows, isDev, ensureChromiumRuntimeAssets } from './desktopWindows';
import { showPetWindow, createWindow, registerPetWindowIpc } from './desktopPet';
import { registerChatWindowIpc } from './chatWindow';
import { loadScheduledReminders, scheduledReminderItems, loadRecurringReminders, registerReminderIpc } from './reminderDomain';
import { restorePinnedKnowledge, restorePinnedNotes, restorePinnedKnowledgeFolder, registerKnowledgeIpc, registerKnowledgeQuitGuard } from './knowledgeRepository';
import { registerSelectionShortcut, stopSelectionShortcut, registerSelectionIpc } from './selectionKnowledge';
import { ensureMobileToken, openLlmConfigWindow, registerCredentialIpc, registerStoreIpc } from './credentialStore';
import { initActivityLog, flushActivityLog, registerActivityLogIpc } from './activityLogRuntime';
import { initDesktopMonitoring, startDesktopMonitoring, stopDesktopMonitoring, syncForegroundMonitor, registerMonitorIpc } from './desktopMonitoring';
import { sseBroadcast } from './mobileServer';
import { createTray, refreshTrayMenu, registerDesktopMenuIpc, startDesktopSocial } from './desktopRuntime';
import { registerScreenHelpIpc } from './screenHelp';
import { registerWeatherSettingsIpc } from './weatherSettings';
import { startWeatherMonitor } from './weatherMonitorRuntime';
import { createQuickChat, registerQuickChatIpc } from './quickChat';
import { openChatWindow } from './chatWindow';
import { activationPipe, claimActivationChannel, profileLockUnavailable } from './instanceActivation';

guardConsolePipes();

// 无 GPU / 受限沙箱（远程桌面、容器等）环境的逃生开关：
// 设置环境变量 SHINCHAN_NO_GPU=1 启动
if (process.env.SHINCHAN_NO_GPU === '1') {
  app.commandLine.appendSwitch('disable-gpu');
  app.commandLine.appendSwitch('disable-software-rasterizer');
  app.commandLine.appendSwitch('no-sandbox');
  app.disableHardwareAcceleration();
}

// Isolated local identities for two-client testing; the normal profile is unaffected.
const testProfile = process.env.SHINCHAN_PROFILE;
if (testProfile && /^[a-zA-Z0-9_-]{1,30}$/.test(testProfile)) {
  const profilePath = join(app.getPath('appData'), 'shinchan-pet-profiles', testProfile);
  mkdirSync(profilePath, { recursive: true });
  app.setPath('userData', profilePath);
}

// Windows 通知需要 AppUserModelID 才能正常弹出（手机连接开启时用它显示访问地址）
app.setAppUserModelId('com.shinchan.pet');

export function registerIpc() {
  registerActivityLogIpc(syncForegroundMonitor);
  registerMonitorIpc(refreshTrayMenu);
  registerWeatherSettingsIpc();
  registerKnowledgeIpc();
  registerReminderIpc();
  registerStoreIpc(costume => sseBroadcast('costume', { costume }));
  registerPetWindowIpc();
  registerChatWindowIpc(scheduledReminderItems);
  registerDesktopMenuIpc();
  registerSelectionIpc();
  registerScreenHelpIpc();
  registerQuickChatIpc(() => openChatWindow(scheduledReminderItems));
  registerCredentialIpc(() => { showPetWindow(); });
}

let petCreated = false;
let activationPending = false;
function activatePet() {
  showPetWindow();
  if (!petCreated) activationPending = true;
}

// 先协调不同名称的 Electron 可执行文件，再获取原生单实例锁。
async function startWindowsInstance() {
  try {
    const profile = app.getPath('userData');
    const channel = await claimActivationChannel(activationPipe(profile), activatePet);
    if (channel.kind === 'activated') {
      app.exit(0);
      return;
    }
    app.once('will-quit', channel.close);
    if (profileLockUnavailable(profile)) {
      channel.close();
      dialog.showErrorBox('小新数据目录被占用', '另一个旧版小新或程序正在使用数据目录。请先从系统托盘退出旧版小新，再重新启动。若仍有问题，请检查数据目录的写入权限。');
      app.exit(1);
      return;
    }
    startPrimary();
  } catch (error) {
    console.error('[startup] 实例协调失败', error);
    dialog.showErrorBox('小新启动失败', error instanceof Error ? error.message : String(error));
    app.exit(1);
  }
}

// 单实例锁（避免托盘出现多个宠物）
function startPrimary() {
  if (!app.requestSingleInstanceLock()) {
    app.quit();
  } else {
    registerKnowledgeQuitGuard();
    app.on('will-quit', () => {
      flushActivityLog();
      stopDesktopMonitoring();
      stopSelectionShortcut();
    });

    app.on('second-instance', () => {
      activatePet();
    });

    app.whenReady().then(() => {
      ensureChromiumRuntimeAssets();
      const runtimeRepairTimer = setInterval(ensureChromiumRuntimeAssets, 10_000);
      runtimeRepairTimer.unref();
      app.once('before-quit', () => clearInterval(runtimeRepairTimer));
      initStores();
      initActivityLog();
      loadScheduledReminders();
      loadRecurringReminders();
      const migration = migrateLegacyReadingNotes();
      if (!migration.ok) console.warn(`[knowledge] legacy reading migration skipped: ${migration.error}`);
      // 首次启动生成手机连接访问令牌（固定持久化，手机收藏的地址长期有效）
      ensureMobileToken();
      initDesktopMonitoring();
      createWindow();
      petCreated = true;
      if (activationPending) {
        activationPending = false;
        activatePet();
      }
      createQuickChat();
      createTray();
      registerIpc();
      startDesktopSocial();
      startWeatherMonitor();
      registerSelectionShortcut();
      startDesktopMonitoring();
      // 还原固定在桌面的便利贴
      restorePinnedNotes();
      // 还原固定在桌面的知识页
      restorePinnedKnowledge();
      try { restorePinnedKnowledgeFolder(); } catch (error) { console.warn('[knowledge-folder] 恢复窗口失败', error); }
      // 只在开发环境转发日志；正式桌面程序不能依赖启动器的控制台。
      if (isDev) {
        desktopWindows.pet?.webContents.on('console-message', (_e, _level, message) => {
          console.log('[renderer]', message);
        });
      }
    });
  }
}

if (process.platform === 'win32' && process.versions.electron) {
  void startWindowsInstance();
} else {
  startPrimary();
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
