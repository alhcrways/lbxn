import { BrowserWindow } from 'electron';
import { dirname, join } from 'node:path';
import { copyFileSync, existsSync, statSync, readFileSync } from 'node:fs';

export const desktopWindows = {
  pet: null as BrowserWindow | null,
  menu: null as BrowserWindow | null,
  chat: null as BrowserWindow | null,
  quickChat: null as BrowserWindow | null,
  capturingScreen: false,
};

let shiroScrollbarCss: string | undefined;
function getShiroScrollbarCss() {
  if (shiroScrollbarCss !== undefined) return shiroScrollbarCss;
  try {
    const assets = join(__dirname, '../assets');
    shiroScrollbarCss = readFileSync(join(assets, 'shiro-scrollbars.css'), 'utf8')
      .replace(/url\("\.\/(note-decor\/shiro-[a-z-]+\.png)"\)/g, (_source, file: string) => {
        const image = readFileSync(join(assets, file), 'base64');
        return 'url("data:image/png;base64,' + image + '")';
      });
    return shiroScrollbarCss;
  } catch {
    return '';
  }
}

/** Preserve the complete UTF-8 document; long percent-encoded data URLs can fail on Windows. */
export function htmlDataUrl(html: string) {
  const document = html.replace('<style>', () => `<style>\n${getShiroScrollbarCss()}\n`);
  return `data:text/html;charset=utf-8;base64,${Buffer.from(document, 'utf8').toString('base64')}`;
}

/**
 * Keep companion windows above normal apps without promoting them to the
 * screen-saver/system-overlay layer.  Some Windows capture pipelines omit
 * that highest layer.  Explicitly disable content protection as well so a
 * future Electron/default change cannot accidentally hide the pet from a
 * screen recording.
 */
export function setCaptureFriendlyAlwaysOnTop(window: BrowserWindow, flag: boolean) {
  window.setContentProtection(false);
  window.setAlwaysOnTop(flag, 'floating');
}

export const isDev = !!process.env.ELECTRON_START_URL;

const CHROMIUM_RUNTIME_ASSETS = ['resources.pak', 'chrome_100_percent.pak', 'chrome_200_percent.pak'] as const;
/**
 * A self-extracting Portable EXE lives in %TEMP%. Windows cleanup software may
 * remove Electron's unlocked .pak files while the main process and app.asar are
 * still in use. Restore exact build-time copies before creating another renderer.
 */
export function ensureChromiumRuntimeAssets() {
  if (isDev) return true;
  const runtimeDir = dirname(process.execPath);
  const backupDir = join(__dirname, '../assets/runtime-backup');
  try {
    for (const file of CHROMIUM_RUNTIME_ASSETS) {
      const destination = join(runtimeDir, file);
      const backup = join(backupDir, `${file}.bin`);
      if (!existsSync(backup)) throw new Error(`缺少内置运行资源：${file}`);
      if (!existsSync(destination) || statSync(destination).size !== statSync(backup).size) {
        copyFileSync(backup, destination);
      }
    }
    return true;
  } catch (error) {
    console.error('[runtime-assets] restore failed', error);
    return false;
  }
}
