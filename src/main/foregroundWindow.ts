import { spawn, type ChildProcess } from 'node:child_process';
import { join } from 'node:path';

export interface ForegroundWindow {
  processId: number;
  processName: string;
  title: string;
  windowHandle: string;
}

// One hidden helper for the whole session, rather than starting PowerShell on
// every poll. Titles are data sent through stdout, never interpolated into code.
// Win32 references:
// https://learn.microsoft.com/windows/win32/api/winuser/nf-winuser-getforegroundwindow
// https://learn.microsoft.com/windows/win32/api/winuser/nf-winuser-getwindowtextw
export const FOREGROUND_PROBE_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class PetForegroundWindow {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr window, StringBuilder text, int count);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);
}
'@
$owner = [System.Diagnostics.Process]::GetProcessById([int]$env:SHINCHAN_WINDOW_OWNER)
while (-not $owner.HasExited) {
  $sample = $null
  try {
    $handle = [PetForegroundWindow]::GetForegroundWindow()
    if ($handle -ne [IntPtr]::Zero) {
      [uint32]$foregroundProcessId = 0
      $null = [PetForegroundWindow]::GetWindowThreadProcessId($handle, [ref]$foregroundProcessId)
      $process = [System.Diagnostics.Process]::GetProcessById([int]$foregroundProcessId)
      try {
        $title = New-Object System.Text.StringBuilder 1024
        $null = [PetForegroundWindow]::GetWindowText($handle, $title, $title.Capacity)
        $sample = @{ processId = [int]$foregroundProcessId; processName = $process.ProcessName; title = $title.ToString(); windowHandle = $handle.ToInt64().ToString([System.Globalization.CultureInfo]::InvariantCulture) }
      } finally { $process.Dispose() }
    }
  } catch { $sample = $null }
  if ($null -eq $sample) { [Console]::WriteLine('null') }
  else { [Console]::WriteLine(($sample | ConvertTo-Json -Compress)) }
  [Console]::Out.Flush()
  Start-Sleep -Milliseconds 1000
}
$owner.Dispose()
`;

/** Local-only metadata reader. No screenshots, history, or network requests. */
export class ForegroundWindowMonitor {
  private child: ChildProcess | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private watchdog: ReturnType<typeof setInterval> | null = null;
  private enabled = false;
  private retryDelay = 5000;

  constructor(
    private readonly onWindow: (window: ForegroundWindow | null) => void,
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
  }

  private launch() {
    if (!this.enabled) return;
    const executable = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    let child: ChildProcess;
    try {
      child = spawn(executable, ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand',
        Buffer.from(FOREGROUND_PROBE_SCRIPT, 'utf16le').toString('base64')], {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'ignore'],
        env: { ...process.env, SHINCHAN_WINDOW_OWNER: String(process.pid) },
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
      if (buffer.length > 64 * 1024) { failed(); return; }
      let newline: number;
      while (this.child === child && (newline = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        if (!line) continue;
        let sample: ForegroundWindow | null;
        try {
          sample = JSON.parse(line);
          if (sample !== null && (!Number.isInteger(sample.processId) || sample.processId < 1 ||
            typeof sample.processName !== 'string' || typeof sample.title !== 'string' ||
            typeof sample.windowHandle !== 'string' || !/^\d{1,20}$/.test(sample.windowHandle))) { failed(); return; }
        } catch { failed(); return; }
        lastSampleAt = Date.now();
        receivedSample = true;
        this.retryDelay = 5000;
        this.onAvailability(true);
        this.onWindow(sample);
      }
    });
    // Allow time for first-run Add-Type compilation, then detect a hung helper.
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
