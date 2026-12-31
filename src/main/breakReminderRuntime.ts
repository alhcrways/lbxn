import { app, powerMonitor } from 'electron';
import { BREAK_IDLE_SECONDS, BreakReminder } from './breakReminder';

export const breakReminder = new BreakReminder();

const POLL_MS = 1_000;
let initialized = false;
let locked = false;
let suspended = false;
let lastPoll: number | undefined;
let lastProcess: string | null = null;

function resetSampling() {
  lastPoll = undefined;
  lastProcess = null;
  breakReminder.pauseClock();
}

/** 系统事件只暂停计时，保留已经累计的使用时间。 */
export function initBreakReminderRuntime() {
  if (initialized || !powerMonitor) return;
  initialized = true;
  const onLock = () => { locked = true; resetSampling(); };
  const onUnlock = () => { locked = false; resetSampling(); };
  const onSuspend = () => { suspended = true; resetSampling(); };
  const onResume = () => { suspended = false; resetSampling(); };
  powerMonitor.on('lock-screen', onLock);
  powerMonitor.on('unlock-screen', onUnlock);
  powerMonitor.on('suspend', onSuspend);
  powerMonitor.on('resume', onResume);
  app.once('will-quit', () => {
    powerMonitor.removeListener('lock-screen', onLock);
    powerMonitor.removeListener('unlock-screen', onUnlock);
    powerMonitor.removeListener('suspend', onSuspend);
    powerMonitor.removeListener('resume', onResume);
    resetSampling();
    initialized = false;
  });
}

/** 复用已启用的前台窗口监测，仅在内存中识别应用切换。 */
export function observeBreakForeground(processName: string | null) {
  const name = breakReminder.enabled ? processName?.trim().toLowerCase() || null : null;
  if (name && lastProcess && name !== lastProcess) breakReminder.noteAppSwitch(Date.now());
  lastProcess = name;
}

export function tickBreakReminder(now: number, available: boolean) {
  if (breakReminder.enabled && !locked && !suspended &&
    (lastPoll === undefined || now < lastPoll || now - lastPoll >= POLL_MS)) {
    lastPoll = now;
    try {
      const state = powerMonitor?.getSystemIdleState(BREAK_IDLE_SECONDS);
      const idle = state === 'active' || state === 'idle' ? powerMonitor.getSystemIdleTime() : null;
      breakReminder.observe(now, idle === null ? null : state === 'idle' ? Math.max(BREAK_IDLE_SECONDS, idle) : idle);
    } catch { breakReminder.pauseClock(); }
  }
  return breakReminder.tick(now, available);
}
