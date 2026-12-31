import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { Clipboard } from 'electron';

export const SELECTION_SHORTCUT = 'Ctrl+Q';

export const WINDOWS_SELECTION_COPY = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class PetSelectionCopy {
  [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int key);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetClipboardSequenceNumber();
}
'@
function Test-SelectionShortcutHeld {
  foreach ($key in @(0x10, 0x11, 0x51)) {
    if ([PetSelectionCopy]::GetAsyncKeyState($key) -lt 0) { return $true }
  }
  return $false
}
$window = [PetSelectionCopy]::GetForegroundWindow()
$wait = [System.Diagnostics.Stopwatch]::StartNew()
while ((Test-SelectionShortcutHeld) -and $wait.ElapsedMilliseconds -lt 2200) {
  Start-Sleep -Milliseconds 20
}
if (Test-SelectionShortcutHeld) { 'keys-held'; exit }
if ($window -eq [IntPtr]::Zero -or $window -ne [PetSelectionCopy]::GetForegroundWindow()) { 'focus-changed'; exit }

$before = [PetSelectionCopy]::GetClipboardSequenceNumber()
[System.Windows.Forms.SendKeys]::SendWait('^c')
$wait.Restart()
do {
  if ([PetSelectionCopy]::GetClipboardSequenceNumber() -ne $before) { 'copied'; exit }
  # Reading the text can trigger delayed clipboard rendering in native article viewers.
  try { $null = [System.Windows.Forms.Clipboard]::GetText() } catch [System.Runtime.InteropServices.ExternalException] {}
  if ([PetSelectionCopy]::GetClipboardSequenceNumber() -ne $before) { 'copied'; exit }
  Start-Sleep -Milliseconds 50
} while ($wait.ElapsedMilliseconds -lt 1500)
'no-copy'
`;

const execute = promisify(execFile);
async function copySelection() {
  const executable = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const { stdout } = await execute(executable, ['-NoProfile', '-NonInteractive', '-STA', '-EncodedCommand',
    Buffer.from(WINDOWS_SELECTION_COPY, 'utf16le').toString('base64')], { windowsHide: true, timeout: 8_000 });
  return stdout.trim();
}

export async function captureWindowsSelection(clipboard: Pick<Clipboard, 'availableFormats' | 'readBuffer' | 'readText' | 'clear' | 'writeBuffer'> & Partial<Pick<Clipboard, 'readHTML' | 'readImage'>>, copy = copySelection) {
  const backup = clipboard.availableFormats().map(format => ({ format, data: clipboard.readBuffer(format) }));
  const result = await copy();
  if (result === 'keys-held' || result === 'focus-changed' || result === 'no-copy') return { kind: result } as const;
  if (result !== 'copied') throw new Error('Windows selection copy returned an unexpected result');
  try {
    const plainText = clipboard.readText().trim();
    const html = clipboard.readHTML?.() || '';
    const bitmap = clipboard.readImage?.();
    const image = bitmap && !bitmap.isEmpty() ? bitmap.toDataURL() : '';
    const text = html || image ? plainText : plainText.slice(0, 12_000);
    if (html || image) return { kind: 'text' as const, text, ...(html ? { html } : {}), ...(image ? { image } : {}) };
    return text ? { kind: 'text' as const, text } : { kind: 'no-copy' as const };
  } finally {
    clipboard.clear();
    for (const { format, data } of backup) clipboard.writeBuffer(format, data);
  }
}
