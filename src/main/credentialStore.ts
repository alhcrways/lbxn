import { app, BrowserWindow, screen, ipcMain } from 'electron';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { getData, setData, appendLog, updateLogNote } from './store';
import { resolveProviderSelection } from './modelPresets';
import { settingsHtml } from './settingsView';
import { parseVideoSummaryRates } from './modelBilling';
import { type StoreKey, type LlmConfig, type ServerAuth, type OutfitData } from '../shared/types';
import { desktopWindows, htmlDataUrl, setCaptureFriendlyAlwaysOnTop, ensureChromiumRuntimeAssets } from './desktopWindows';

export function readLlmConfig() { return getData('llmConfig') as LlmConfig; }

export function readMobileToken() { return (getData('serverAuth') as ServerAuth).token; }

export function ensureMobileToken() {
  if (!readMobileToken()) setData('serverAuth', { token: Math.random().toString(36).slice(2, 8) });
}

export let configWin: BrowserWindow | null = null;


/**
 * API Key 配置窗口：与右键菜单类似的独立悬浮窗，
 * 用 nodeIntegration + ipcRenderer 通信，风格与菜单一致。
 */
export function openLlmConfigWindow() {
  if (configWin) {
    configWin.focus();
    return;
  }

  ensureChromiumRuntimeAssets();
  const cfg = readLlmConfig();

  const cw = 320;
  const ch = 440;
  const b = desktopWindows.pet?.getBounds() ?? { x: 0, y: 0, width: 170, height: 204 };
  const { workArea } = screen.getPrimaryDisplay();
  let mx = Math.round(b.x + (b.width - cw) / 2);
  let my = Math.round(b.y - ch - 8);
  if (my < workArea.y) my = Math.round(b.y + b.height + 8);
  mx = Math.max(workArea.x, Math.min(mx, workArea.x + workArea.width - cw));

  const html = settingsHtml(cfg);

  configWin = new BrowserWindow({
    x: mx,
    y: my,
    width: cw,
    height: ch,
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
  setCaptureFriendlyAlwaysOnTop(configWin, true);
  const currentConfig = configWin;
  currentConfig.once('ready-to-show', () => { if (!currentConfig.isDestroyed()) currentConfig.show(); });
  void configWin.loadURL(htmlDataUrl(html)).then(() => {
    configWin?.focus();
  });
  configWin.on('blur', () => configWin?.close());
  configWin.on('closed', () => {
    configWin = null;
  });
}

export function registerCredentialIpc(onLlmConfigSaved: () => void) {
  // 获取 LLM 配置（API Key 脱敏：只返回是否已配置）
  ipcMain.handle('pet:getLlmConfig', () => {
    const cfg = readLlmConfig();
    return {
      baseUrl: cfg.baseUrl,
      model: cfg.model,
      hasApiKey: !!cfg.apiKey,
    };
  });
  // API Key 配置窗口保存
  ipcMain.handle('llm-config-save', (event, data: { apiKey?: unknown; providerId?: unknown; model?: unknown; baseUrl?: unknown; videoSummaryRates?: unknown }) => {
    if (!configWin || event.sender !== configWin.webContents) return { ok: false, error: '无效的设置窗口' };
    const current = readLlmConfig();
    const next = resolveProviderSelection(current, data?.providerId, data?.apiKey, data?.model, data?.baseUrl);
    if (!next) return { ok: false, error: '请检查厂商、模型名称、API Key 和接口地址' };
    const sameModel = current.model === next.model && current.baseUrl.replace(/\/+$/, '') === next.baseUrl.replace(/\/+$/, '');
    const submittedRates = data.videoSummaryRates;
    const rates = parseVideoSummaryRates(submittedRates === undefined && sameModel ? current.videoSummaryRates : submittedRates);
    if (submittedRates != null && !rates) return { ok: false, error: '请检查模型单价和币种' };
    delete next.videoSummaryRates;
    if (rates) next.videoSummaryRates = rates;
    const result = setData('llmConfig', next);
    if (!result.ok) return result;
    configWin.close();
    onLlmConfigSaved();
    return { ok: true };
  });
}

export function registerStoreIpc(onCostumeChanged: (costume: string) => void) {
  ipcMain.handle('pet:getData', (_e, key: StoreKey) => key === 'speakingPractice' ? null : getData(key));
  ipcMain.handle('pet:setData', (_e, key: StoreKey, value: unknown) => {
    if (key === 'speakingPractice' || key === 'weatherMonitor') return { ok: false, error: '请通过对应功能修改。' };
    const r = setData(key, value);
    // 电脑端换装 → 实时同步手机端形象
    if (key === 'outfit') {
      const o = value as OutfitData | null;
      onCostumeChanged(o?.costume || 'default');
    }
    return r;
  });
  ipcMain.handle('pet:appendLog', (_e, entry: Parameters<typeof appendLog>[0]) => appendLog(entry));
  ipcMain.handle('pet:updateLogNote', (_e, id: string, note: string) => updateLogNote(id, note));
}
