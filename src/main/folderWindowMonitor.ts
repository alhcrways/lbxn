import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';

export interface FolderWindow {
  hwnd: number;
  path: string;
  title: string;
  foreground: boolean;
}

const execFileAsync = promisify(execFile);

// 只枚举真正由 explorer.exe 承载、且能解析出文件夹路径的窗口。
// 不读取截图、文件内容或窗口历史；输出只包含窗口句柄、路径和标题。
export const FOLDER_WINDOW_PROBE_SCRIPT = String.raw`
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class PetFolderWindows {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
}
'@
$owner = [System.Diagnostics.Process]::GetProcessById([int]$env:SHINCHAN_FOLDER_OWNER)
$shell = New-Object -ComObject Shell.Application
while (-not $owner.HasExited) {
  $foreground = [PetFolderWindows]::GetForegroundWindow()
  $items = @()
  try {
    foreach ($window in $shell.Windows()) {
      try {
        $fullName = [string]$window.FullName
        if ($fullName -notmatch '(?i)\\explorer\.exe$') { continue }
        $path = [string]$window.Document.Folder.Self.Path
        if ([string]::IsNullOrWhiteSpace($path)) { continue }
        $items += @{
          hwnd = [int64]$window.HWND
          path = $path
          title = [string]$window.LocationName
          foreground = ([IntPtr]$window.HWND -eq $foreground)
        }
      } catch { }
    }
  } catch { }
  [Console]::WriteLine((@($items) | ConvertTo-Json -Compress))
  [Console]::Out.Flush()
  Start-Sleep -Milliseconds 1500
}
$owner.Dispose()
`;

const CLOSE_FOLDER_WINDOWS_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class PetCloseFolderWindows {
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr window, uint message, IntPtr wParam, IntPtr lParam);
}
'@
$handles = ConvertFrom-Json $env:SHINCHAN_FOLDER_HANDLES
foreach ($handle in @($handles)) {
  if ([long]$handle -gt 0) {
    [void][PetCloseFolderWindows]::PostMessage([IntPtr]::new([long]$handle), 0x0010, [IntPtr]::Zero, [IntPtr]::Zero)
  }
}
`;

function powershellPath() {
  return join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
}

export async function closeFolderWindows(handles: number[]) {
  const safeHandles = handles.filter(handle => Number.isInteger(handle) && handle > 0).slice(0, 20);
  if (!safeHandles.length || process.platform !== 'win32') return;
  await execFileAsync(powershellPath(), ['-NoLogo', '-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand',
    Buffer.from(CLOSE_FOLDER_WINDOWS_SCRIPT, 'utf16le').toString('base64')], {
    windowsHide: true,
    timeout: 3000,
    env: { ...process.env, SHINCHAN_FOLDER_HANDLES: JSON.stringify(safeHandles) },
  });
}

export class FolderWindowMonitor {
  private child: ChildProcess | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private watchdog: ReturnType<typeof setInterval> | null = null;
  private enabled = false;
  private retryDelay = 5000;

  constructor(
    private readonly onWindows: (windows: FolderWindow[]) => void,
    private readonly onAvailability: (available: boolean) => void,
  ) {}

  start() {
    if (this.enabled) return;
    this.enabled = true;
    if (process.platform !== 'win32') { this.onAvailability(false); return; }
    this.launch();
  }

  stop() {
    this.enabled = false;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    if (this.watchdog) clearInterval(this.watchdog);
    this.retryTimer = null;
    this.watchdog = null;
    const child = this.child;
    this.child = null;
    child?.kill();
    this.onWindows([]);
  }

  private launch() {
    if (!this.enabled) return;
    let child: ChildProcess;
    try {
      child = spawn(powershellPath(), ['-NoLogo', '-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand',
        Buffer.from(FOLDER_WINDOW_PROBE_SCRIPT, 'utf16le').toString('base64')], {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'ignore'],
        env: { ...process.env, SHINCHAN_FOLDER_OWNER: String(process.pid) },
      });
    } catch { this.scheduleRetry(); return; }
    this.child = child;
    let buffer = '';
    let lastSampleAt = Date.now();
    let receivedSample = false;
    const failed = () => {
      if (this.child !== child) return;
      this.child = null;
      if (this.watchdog) clearInterval(this.watchdog);
      this.watchdog = null;
      child.kill();
      this.scheduleRetry();
    };
    child.once('error', failed);
    child.once('exit', failed);
    child.stdout?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => {
      if (this.child !== child) return;
      buffer += chunk;
      if (buffer.length > 256 * 1024) { failed(); return; }
      let newline: number;
      while (this.child === child && (newline = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        if (!line) continue;
        try {
          const parsed = JSON.parse(line);
          const values = Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];
          const windows = values.filter(item => item && Number.isInteger(item.hwnd) && item.hwnd > 0 && typeof item.path === 'string')
            .map(item => ({ hwnd: item.hwnd, path: item.path, title: typeof item.title === 'string' ? item.title : '', foreground: item.foreground === true }));
          lastSampleAt = Date.now();
          receivedSample = true;
          this.retryDelay = 5000;
          this.onAvailability(true);
          this.onWindows(windows);
        } catch { failed(); return; }
      }
    });
    this.watchdog = setInterval(() => {
      if (Date.now() - lastSampleAt > (receivedSample ? 10_000 : 30_000)) failed();
    }, 5000);
    this.watchdog.unref();
  }

  private scheduleRetry() {
    this.onAvailability(false);
    if (!this.enabled) return;
    this.retryTimer = setTimeout(() => { this.retryTimer = null; this.launch(); }, this.retryDelay);
    this.retryTimer.unref();
    this.retryDelay = Math.min(this.retryDelay * 2, 60_000);
  }
}
