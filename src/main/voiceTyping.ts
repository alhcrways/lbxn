import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';

const execute = promisify(execFile);

// Use one input batch for Win+H and check the actual foreground window after PowerShell starts.
const shortcutScript = String.raw`
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

public static class ShinchanVoiceTyping {
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
  [DllImport("user32.dll")] static extern uint SendInput(uint count, Input[] inputs, int size);

  [StructLayout(LayoutKind.Sequential)]
  struct Input { public uint Type; public InputData Data; }
  [StructLayout(LayoutKind.Explicit)]
  struct InputData {
    [FieldOffset(0)] public KeyboardInput Keyboard;
    [FieldOffset(0)] public MouseInput Mouse;
  }
  [StructLayout(LayoutKind.Sequential)]
  struct KeyboardInput { public ushort Key, ScanCode; public uint Flags, Time; public UIntPtr ExtraInfo; }
  [StructLayout(LayoutKind.Sequential)]
  struct MouseInput { public int X, Y; public uint Data, Flags, Time; public UIntPtr ExtraInfo; }

  const ushort LeftWin = 0x5B, H = 0x48;
  const uint ExtendedKey = 0x1, KeyUp = 0x2;

  static Input Key(ushort key, uint flags) {
    return new Input { Type = 1, Data = new InputData { Keyboard = new KeyboardInput { Key = key, Flags = flags } } };
  }

  public static string Open(long windowHandle) {
    foreach (int key in new int[] { 0x10, 0x11, 0x12, LeftWin, 0x5C, H }) {
      if (GetAsyncKeyState(key) < 0) return "keys-held";
    }
    if (windowHandle == 0 || GetForegroundWindow().ToInt64() != windowHandle) return "focus-changed";
    Input[] keys = { Key(LeftWin, ExtendedKey), Key(H, 0), Key(H, KeyUp), Key(LeftWin, ExtendedKey | KeyUp) };
    return SendInput((uint)keys.Length, keys, Marshal.SizeOf(typeof(Input))) == keys.Length ? "opened" : "failed";
  }
}
'@
[ShinchanVoiceTyping]::Open([Convert]::ToInt64($env:SHINCHAN_VOICE_WINDOW, 16))
`;

export async function startWindowsVoiceTyping(handle: Buffer): Promise<{ ok: boolean; error?: string }> {
  if (process.platform !== 'win32') return { ok: false, error: '语音输入适用于 Windows。' };
  const executable = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  try {
    const { stdout } = await execute(executable, ['-NoProfile', '-NonInteractive', '-EncodedCommand',
      Buffer.from(shortcutScript, 'utf16le').toString('base64')], {
      windowsHide: true, timeout: 10_000,
      env: { ...process.env, SHINCHAN_VOICE_WINDOW: Buffer.from(handle).reverse().toString('hex') },
    });
    const result = stdout.trim();
    if (result === 'opened') return { ok: true };
    if (result === 'focus-changed') return { ok: false, error: '输入框已失去焦点，请再点一次麦克风。' };
    if (result === 'keys-held') return { ok: false, error: '请松开键盘上的按键，再点麦克风。' };
  } catch { /* The system shortcut remains available from the focused input. */ }
  return { ok: false, error: '未能打开语音输入。请在输入框按 Win + H。' };
}
