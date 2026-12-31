import { createHash } from 'node:crypto';
import { DEFAULT_WEATHER_MONITOR, type WeatherAlert, type WeatherMonitorConfig } from '../shared/weatherMonitor';
import { weatherCondition, type WeatherComparison } from './weather';

type SettingsInput = Pick<WeatherMonitorConfig, 'enabled' | 'location' | 'time' | 'threshold'>;
type Dependencies = {
  read(): WeatherMonitorConfig;
  write(config: WeatherMonitorConfig): { ok: boolean; error?: string };
  fetch(location: string, day?: string): Promise<WeatherComparison>;
  fetchRange?(location: string, dates: string[]): Promise<WeatherComparison[]>;
};

export function weatherDayKey(now: number) {
  const d = new Date(now);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function nextMidnight(now: number) {
  const d = new Date(now);
  d.setHours(24, 0, 0, 0);
  return d.getTime();
}

function shiftDay(day: string, offset: number) {
  const date = new Date(day + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

function scheduledTime(day: string, time: string) {
  const [year, month, date] = day.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  return new Date(year, month - 1, date, hour, minute).getTime();
}

function queuedAlerts(config: WeatherMonitorConfig) {
  const alerts = [...(Array.isArray(config.pendingAlerts) ? config.pendingAlerts : []), ...(config.pending ? [config.pending] : [])];
  return [...new Map(alerts.map(alert => [alert.id, { ...alert, expiresAt: Number.MAX_SAFE_INTEGER }])).values()];
}

function validSettings(value: unknown): value is SettingsInput {
  if (!value || typeof value !== 'object') return false;
  const v = value as SettingsInput;
  return typeof v.enabled === 'boolean' && typeof v.location === 'string' &&
    v.location.trim().length >= 2 && v.location.trim().length <= 60 && !/[\u0000-\u001f]/.test(v.location) &&
    typeof v.time === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v.time) &&
    Number.isInteger(v.threshold) && v.threshold >= 1 && v.threshold <= 15;
}

function category(code: number) {
  if (code >= 95) return 'thunder';
  if ([71, 73, 75, 77, 85, 86].includes(code)) return 'snow';
  if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return 'rain';
  if ([45, 48].includes(code)) return 'fog';
  if ([0, 1].includes(code)) return 'clear';
  if ([2, 3].includes(code)) return 'cloudy';
  return 'unknown';
}

export function makeWeatherAlert(comparison: WeatherComparison, threshold: number, now: number): WeatherAlert | undefined {
  const { place, yesterday, today } = comparison;
  const changes: string[] = [];
  for (const [label, before, after] of [
    ['最高温', yesterday.high, today.high], ['最低温', yesterday.low, today.low],
  ] as const) {
    const difference = after - before;
    if (Math.abs(difference) >= threshold) {
      changes.push(label + (difference > 0 ? '升高' : '下降') + Math.abs(difference) + '°C（' + before + '→' + after + '°C）');
    }
  }
  const beforeCategory = category(yesterday.code), afterCategory = category(today.code);
  if (beforeCategory !== afterCategory && beforeCategory !== 'unknown' && afterCategory !== 'unknown') {
    changes.push('天气由' + weatherCondition(yesterday.code) + '转为' + weatherCondition(today.code));
  }
  if (yesterday.rainChance !== undefined && today.rainChance !== undefined &&
      Math.abs(today.rainChance - yesterday.rainChance) >= 30 &&
      (yesterday.rainChance >= 50) !== (today.rainChance >= 50)) {
    changes.push('降水概率由' + yesterday.rainChance + '%变为' + today.rainChance + '%');
  }
  if (!changes.length) return;
  const id = createHash('sha256').update(JSON.stringify([place.name, place.latitude, place.longitude, today.date])).digest('hex').slice(0, 24);
  return {
    id: 'weather:' + id, dueAt: now, expiresAt: nextMidnight(now), title: place.name + '天气变化',
    detail: [changes.join('，') + '。', today.date + ' 预报 ' + weatherCondition(today.code) + '，' + today.low + '～' + today.high + '°C。',
      '天气来源 Open-Meteo https://open-meteo.com/'].join('\n'),
  };
}

export class WeatherMonitor {
  private busy = false;
  private revision = 0;
  private retryAt = 0;
  private lastError?: string;

  constructor(private readonly deps: Dependencies) {}

  private config(): WeatherMonitorConfig {
    const stored = this.deps.read();
    return validSettings(stored) ? stored : { ...DEFAULT_WEATHER_MONITOR };
  }

  settings() {
    const { enabled, location, time, threshold, lastCheckedDay, lastSummary } = this.config();
    return { enabled, location, time, threshold, lastCheckedDay, lastSummary, lastError: this.lastError };
  }

  configure(value: unknown) {
    if (!validSettings(value)) return { ok: false, error: '请填写有效地点、检查时间和 1～15°C 的整数温差。' };
    const previous = this.config();
    const next: WeatherMonitorConfig = {
      ...previous, enabled: value.enabled, location: value.location.trim(), time: value.time, threshold: value.threshold,
    };
    if (next.location !== previous.location || next.threshold !== previous.threshold) {
      delete next.lastCheckedDay;
      delete next.nextCheckDay;
      delete next.lastSummary;
      delete next.pending;
      delete next.pendingAlerts;
    }
    if (next.enabled !== previous.enabled) {
      delete next.lastCheckedDay;
      delete next.nextCheckDay;
      delete next.pending;
      delete next.pendingAlerts;
    }
    const result = this.deps.write(next);
    if (!result.ok) return result;
    this.revision++;
    this.retryAt = 0;
    this.lastError = undefined;
    return { ok: true };
  }

  alerts(now: number) {
    const config = this.config();
    return config.enabled ? queuedAlerts(config).filter(alert => alert.dueAt <= now)
      .sort((a, b) => a.dueAt - b.dueAt).map(alert => ({ ...alert, kind: 'weather' as const })) : [];
  }

  markDelivered(id: string) {
    const config = this.config();
    const pendingAlerts = queuedAlerts(config).filter(alert => alert.id !== id);
    if (pendingAlerts.length === queuedAlerts(config).length) return;
    const next = { ...config, pendingAlerts };
    delete next.pending;
    this.deps.write(next);
  }

  async tick(now = Date.now()) {
    const config = this.config();
    const date = weatherDayKey(now);
    const d = new Date(now);
    const time = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    if (!config.enabled || this.busy || now < this.retryAt) return;
    const latestDue = time >= config.time ? date : shiftDay(date, -1);
    const previous = config.lastCheckedDay && /^\d{4}-\d{2}-\d{2}$/.test(config.lastCheckedDay) ? config.lastCheckedDay : undefined;
    let nextCheck = config.nextCheckDay && /^\d{4}-\d{2}-\d{2}$/.test(config.nextCheckDay) ? config.nextCheckDay : undefined;
    if (!previous && !nextCheck && time < config.time) {
      const saved = this.deps.write({ ...config, nextCheckDay: date });
      if (!saved.ok) this.lastError = saved.error || '无法保存天气检查时间。';
      return;
    }
    if (previous && previous >= latestDue) return;
    // Open-Meteo supplies up to 92 past days. Leave room for the preceding day and timezone differences.
    const earliest = shiftDay(latestDue, -90);
    nextCheck = previous ? shiftDay(previous, 1) : nextCheck ?? date;
    const first = nextCheck < earliest ? earliest : nextCheck;
    const dates: string[] = [];
    for (let day = first; day <= latestDue; day = shiftDay(day, 1)) dates.push(day);
    if (!dates.length) return;
    this.busy = true;
    const revision = this.revision;
    try {
      const comparisons = this.deps.fetchRange
        ? await this.deps.fetchRange(config.location, dates)
        : await Promise.all(dates.map(day => this.deps.fetch(config.location, day)));
      if (revision !== this.revision) return;
      if (comparisons.length !== dates.length) throw new Error('天气服务没有返回完整的日期数据。');
      if (comparisons.some((item, index) => item.today.date !== dates[index] || item.yesterday.date !== shiftDay(dates[index], -1))) {
        throw new Error('天气服务返回的日期与检查日期不一致。');
      }
      const current = this.config();
      const pending = new Map(queuedAlerts(current).map(alert => [alert.id, alert]));
      let lastAlert: WeatherAlert | undefined;
      for (let i = 0; i < dates.length; i++) {
        const alert = makeWeatherAlert(comparisons[i], config.threshold, scheduledTime(dates[i], config.time));
        if (alert) {
          lastAlert = alert;
          if (!pending.has(alert.id)) pending.set(alert.id, { ...alert, expiresAt: Number.MAX_SAFE_INTEGER });
        } else lastAlert = undefined;
      }
      const next = { ...current, lastCheckedDay: latestDue,
        lastSummary: lastAlert?.detail ?? '与昨天相比，天气没有达到提醒条件。', pendingAlerts: [...pending.values()] };
      delete next.pending;
      delete next.nextCheckDay;
      const result = this.deps.write(next);
      if (!result.ok) throw new Error(result.error || '无法保存天气检查结果。');
      this.lastError = undefined;
      this.retryAt = 0;
    } catch (error) {
      if (revision !== this.revision) return;
      this.lastError = error instanceof Error ? error.message : '天气检查失败。';
      this.retryAt = now + 15 * 60_000;
    } finally {
      this.busy = false;
    }
  }
}
