/** 使用时间按系统输入状态累计，提醒在短暂停顿或切换应用时显示。 */
export const BREAK_IDLE_SECONDS = 120;
const MAX_SAMPLE_GAP_MS = 5_000;
const PAUSE_SECONDS = 3;
const MAX_DISPLAY_DELAY_MS = 60_000;
const SNOOZE_MS = 10 * 60_000;

export class BreakReminder {
  enabled = true;
  intervalMinutes = 60;
  active = false;
  /** 连续使用时的预计提醒时间，暂停或等待显示时为空。 */
  nextReminderAt: number | null;
  private targetMs = 60 * 60_000;
  private usedMs = 0;
  private sample?: { at: number; idleSeconds: number };
  private dueAt: number | null = null;
  private switchAt: number | null = null;

  constructor(now = Date.now()) { this.nextReminderAt = now + this.targetMs; }

  configure(enabled: boolean, intervalMinutes: number, now: number) {
    if (!Number.isInteger(intervalMinutes) || intervalMinutes < 1 || intervalMinutes > 1440) return false;
    const wasEnabled = this.enabled;
    const changed = this.intervalMinutes !== intervalMinutes;
    this.enabled = enabled;
    this.intervalMinutes = intervalMinutes;
    if (!enabled || !wasEnabled) {
      this.dismiss(now);
    } else if (changed && !this.active) {
      this.targetMs = intervalMinutes * 60_000;
      this.usedMs = Math.min(this.usedMs, this.targetMs);
      this.dueAt = this.usedMs >= this.targetMs ? now : null;
      this.updateEstimate(now);
    }
    return true;
  }

  /** idleSeconds 为 null 时暂停计时，保留本轮已累计的使用时间。 */
  observe(now: number, idleSeconds: number | null) {
    if (!this.enabled || this.active || idleSeconds === null || !Number.isFinite(idleSeconds) || idleSeconds < 0) {
      this.pauseClock();
      return;
    }
    const previous = this.sample;
    this.sample = { at: now, idleSeconds };
    if (previous) {
      const elapsed = now - previous.at;
      // 休眠、系统时钟变化或进程长时间停顿后重新建立基准。
      if (elapsed > 0 && elapsed <= MAX_SAMPLE_GAP_MS) {
        let used = 0;
        if (previous.idleSeconds < BREAK_IDLE_SECONDS) {
          used = idleSeconds < BREAK_IDLE_SECONDS ? elapsed : Math.min(elapsed, (BREAK_IDLE_SECONDS - previous.idleSeconds) * 1000);
        } else if (idleSeconds < BREAK_IDLE_SECONDS) {
          used = Math.min(elapsed, idleSeconds * 1000);
        }
        this.usedMs = Math.min(this.targetMs, this.usedMs + used);
      }
    }
    if (this.usedMs >= this.targetMs && (this.dueAt === null || now < this.dueAt)) this.dueAt = now;
    this.updateEstimate(now);
  }

  pauseClock() {
    this.sample = undefined;
    this.nextReminderAt = null;
  }

  private updateEstimate(now: number) {
    this.nextReminderAt = this.enabled && !this.active && this.dueAt === null && this.sample && this.sample.idleSeconds < BREAK_IDLE_SECONDS
      ? now + this.targetMs - this.usedMs : null;
  }

  noteAppSwitch(now: number) { this.switchAt = now; }

  tick(now: number, available: boolean) {
    const sample = this.sample;
    const present = sample && now >= sample.at && now - sample.at <= MAX_SAMPLE_GAP_MS && sample.idleSeconds < BREAK_IDLE_SECONDS;
    const atPause = sample && sample.idleSeconds >= PAUSE_SECONDS;
    const atSwitch = this.switchAt !== null && now >= this.switchAt && now - this.switchAt <= PAUSE_SECONDS * 1000;
    if (this.enabled && !this.active && this.dueAt !== null && available && present &&
      (atPause || atSwitch || now - this.dueAt >= MAX_DISPLAY_DELAY_MS)) {
      this.active = true;
      this.nextReminderAt = null;
    }
    return this.active;
  }

  dismiss(now: number) {
    this.active = false;
    this.targetMs = this.intervalMinutes * 60_000;
    this.usedMs = 0;
    this.sample = undefined;
    this.dueAt = null;
    this.switchAt = null;
    this.nextReminderAt = this.enabled ? now + this.targetMs : null;
  }

  snooze(now: number) {
    if (!this.enabled || !this.active) return false;
    this.dismiss(now);
    this.targetMs = SNOOZE_MS;
    this.nextReminderAt = now + this.targetMs;
    return true;
  }
}
