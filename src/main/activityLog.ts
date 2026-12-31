import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ACTIVITY_HEARTBEAT_MAX_AGE, ACTIVITY_RETENTION_DAYS, activityDay, activityDomains, activityPage, validActivityDay,
  type ActivityBrowser, type ActivityEntry, type ActivityPage, type ActivitySettings } from '../shared/activityLog';

const SAMPLE_GAP = 5_000;
const CHECKPOINT_INTERVAL = 15_000;
const ROWS_PER_DAY = 5_000;
const LABELS: Record<string, string> = { chrome: 'Chrome', msedge: 'Edge', explorer: '文件资源管理器', code: 'VS Code', weixin: '微信', wechat: '微信', winword: 'Word', excel: 'Excel', powerpnt: 'PowerPoint', codex: 'Codex' };
const IGNORED_APPS = new Set(['lockapp', 'logonui', 'dwm', 'searchhost', 'startmenuexperiencehost', 'shellexperiencehost', 'applicationframehost']);
const DEFAULTS: ActivitySettings = { enabled: false, web: false, excluded: [] };

interface Day { key: string; entries: ActivityEntry[]; dirty: boolean }

function writeJson(file: string, value: unknown) {
  writeFileSync(file + '.tmp', JSON.stringify(value), { encoding: 'utf8', mode: 0o600 });
  renameSync(file + '.tmp', file);
}

export class ActivityLog {
  private options = DEFAULTS;
  private days = new Map<string, Day>();
  private active: Partial<Record<ActivityEntry['kind'], ActivityEntry>> = {};
  private pages = new Map<ActivityBrowser, { clientId: string; page: ActivityPage | null; receivedAt: number }>();
  private lastCheckpoint = -Infinity;
  private lastPrune = '';

  constructor(private readonly directory: string, private readonly loginUntil = 0) {
    try {
      const stored = JSON.parse(readFileSync(join(directory, 'settings.json'), 'utf8'));
      this.options = { enabled: stored.enabled === true, web: stored.web === true, excluded: activityDomains(stored.excluded) ?? [] };
    } catch { /* Recording is opt-in. */ }
  }

  get settings() { return this.options; }

  configure(input: unknown) {
    if (!input || typeof input !== 'object') return { ok: false, error: '活动记录设置不正确。' };
    const { enabled, web, excluded } = input as Record<string, unknown>;
    const domains = activityDomains(excluded);
    if (typeof enabled !== 'boolean' || typeof web !== 'boolean' || !domains) {
      return { ok: false, error: '请输入正确的域名，例如 example.com，每行一个。' };
    }
    const next = { enabled, web, excluded: domains };
    try {
      mkdirSync(this.directory, { recursive: true });
      writeJson(join(this.directory, 'settings.json'), next);
      this.options = next;
      this.interrupt();
      this.flush();
      return { ok: true };
    } catch { return { ok: false, error: '活动记录设置保存失败。' }; }
  }

  reportPage(input: unknown, now = Date.now()) {
    if (!this.options.enabled || !this.options.web || !input || typeof input !== 'object') return false;
    const { browser, clientId, focused, page } = input as Record<string, unknown>;
    if ((browser !== 'chrome' && browser !== 'msedge') || typeof clientId !== 'string' || !/^[\da-f-]{36}$/i.test(clientId) || typeof focused !== 'boolean') return false;
    if (page !== null && (!page || typeof page !== 'object')) return false;
    if (!focused && this.pages.get(browser)?.clientId !== clientId) return true;
    const value = focused && page ? page as Record<string, unknown> : undefined;
    const clean = value ? activityPage(value.url, value.title, this.options.excluded) : undefined;
    this.pages.set(browser, { clientId, page: clean ?? null, receivedAt: now });
    return true;
  }

  observe(processName: string | null, now = Date.now()) {
    if (!this.options.enabled) return;
    const key = processName?.trim().replace(/\.exe$/i, '').toLowerCase();
    if (key && !IGNORED_APPS.has(key)) {
      const app = LABELS[key] ?? processName!.slice(0, 100);
      this.sample({ kind: 'app', app, login: now < this.loginUntil, start: now, end: now });
      const browser = key === 'chrome' || key === 'msedge' ? key : undefined;
      const report = this.options.web && browser ? this.pages.get(browser) : undefined;
      if (report?.page && now - report.receivedAt >= 0 && now - report.receivedAt <= ACTIVITY_HEARTBEAT_MAX_AGE) {
        this.sample({ kind: 'web', ...report.page, start: now, end: now });
      } else delete this.active.web;
    } else this.active = {};
    if (now < this.lastCheckpoint || now - this.lastCheckpoint >= CHECKPOINT_INTERVAL) {
      this.lastCheckpoint = now;
      this.flush(now);
    }
  }

  interrupt() {
    this.active = {};
    this.pages.clear();
  }

  private sample(entry: ActivityEntry) {
    const day = this.loadDay(activityDay(entry.start));
    const previous = this.active[entry.kind];
    const same = previous?.kind === 'app' && entry.kind === 'app' ? previous.app === entry.app :
      previous?.kind === 'web' && entry.kind === 'web' && previous.url === entry.url && previous.title === entry.title;
    if (previous && same && activityDay(previous.start) === day.key && entry.start >= previous.end && entry.start - previous.end <= SAMPLE_GAP) {
      if (entry.start === previous.end) return;
      previous.end = entry.end;
    } else {
      day.entries.push(entry);
      if (day.entries.length > ROWS_PER_DAY) day.entries.splice(0, day.entries.length - ROWS_PER_DAY);
      this.active[entry.kind] = entry;
    }
    day.dirty = true;
  }

  private loadDay(key: string) {
    const existing = this.days.get(key);
    if (existing) return existing;
    let entries: ActivityEntry[] = [];
    try {
      const data = JSON.parse(readFileSync(join(this.directory, `${key}.json`), 'utf8'));
      if (Array.isArray(data)) entries = data.slice(-ROWS_PER_DAY).filter(item => item &&
        Number.isFinite(item.start) && Number.isFinite(item.end) && item.end >= item.start &&
        ((item.kind === 'app' && typeof item.app === 'string') || (item.kind === 'web' && typeof item.domain === 'string' &&
          typeof item.title === 'string' && typeof item.url === 'string')));
    } catch { /* A day begins with an empty timeline. */ }
    const day = { key, entries, dirty: false };
    this.days.set(key, day);
    return day;
  }

  private files() {
    try { return readdirSync(this.directory).filter(name => name.endsWith('.json') && validActivityDay(name.slice(0, -5))); }
    catch { return []; }
  }

  flush(now = Date.now()) {
    const today = activityDay(now);
    for (const day of this.days.values()) {
      try {
        if (day.dirty) {
          mkdirSync(this.directory, { recursive: true });
          writeJson(join(this.directory, `${day.key}.json`), day.entries);
          day.dirty = false;
        }
        if (day.key !== today && !day.dirty) this.days.delete(day.key);
      } catch { /* Keep failed checkpoints in memory for the next attempt. */ }
    }
    if (today === this.lastPrune) return;
    const oldest = new Date(now);
    oldest.setDate(oldest.getDate() - ACTIVITY_RETENTION_DAYS + 1);
    const cutoff = activityDay(oldest.getTime());
    try {
      const files = [...this.files(), ...this.pendingFiles()];
      for (const file of files) {
        if (file.slice(0, 10) < cutoff) rmSync(join(this.directory, file), { force: true });
      }
      this.lastPrune = today;
    } catch { /* Retry cleanup at the next checkpoint. */ }
  }

  private pendingFiles() {
    try { return readdirSync(this.directory).filter(name => name.endsWith('.json.tmp') && validActivityDay(name.slice(0, -9))); }
    catch { return []; }
  }

  removeDay(day: string) {
    if (!validActivityDay(day)) return false;
    try {
      rmSync(join(this.directory, `${day}.json.tmp`), { force: true });
      rmSync(join(this.directory, `${day}.json`), { force: true });
      this.days.delete(day);
      for (const kind of ['app', 'web'] as const) {
        const entry = this.active[kind];
        if (entry && activityDay(entry.start) === day) delete this.active[kind];
      }
      return true;
    } catch { return false; }
  }

  private availableDays(now: number) {
    return [...new Set([activityDay(now), ...this.files().map(name => name.slice(0, -5)),
      ...[...this.days.values()].filter(item => item.entries.length).map(item => item.key)])].sort().reverse();
  }

  snapshot(day: string, now = Date.now()) {
    const today = activityDay(now);
    const available = this.availableDays(now);
    const key = validActivityDay(day) && available.includes(day) ? day : today;
    const entries = this.loadDay(key).entries.slice().sort((a, b) => a.start - b.start);
    const loginEntries = entries.filter(item => item.kind === 'app' && item.login);
    const firstApps = [...new Set((loginEntries.length ? loginEntries : entries).flatMap(item => item.kind === 'app' ? [item.app] : []))].slice(0, 6);
    const sites = new Map<string, { domain: string; visits: number; duration: number }>();
    for (const entry of entries) {
      if (entry.kind !== 'web') continue;
      const site = sites.get(entry.domain) ?? { domain: entry.domain, visits: 0, duration: 0 };
      site.visits++;
      site.duration += entry.end - entry.start;
      sites.set(entry.domain, site);
    }
    return { day: key, available, entries, firstApps, fromLogin: loginEntries.length > 0,
      sites: [...sites.values()].sort((a, b) => b.duration - a.duration || b.visits - a.visits) };
  }

  answer(question: string, now = Date.now()) {
    const input = question.trim().replace(/[\s？?。！!]+$/g, '');
    if (/^(?:我)?(?:通常|平时)(?:开机|登录)(?:后)?先(?:打开|用)(?:哪些|什么)(?:软件|应用)$/.test(input)) {
      const cutoff = new Date(now);
      cutoff.setDate(cutoff.getDate() - 13);
      const counts = new Map<string, number>();
      let loggedDays = 0;
      for (const day of this.availableDays(now).filter(key => key >= activityDay(cutoff.getTime()))) {
        const first = [...new Set(this.loadDay(day).entries.flatMap(item => item.kind === 'app' && item.login ? [item.app] : []))].slice(0, 3);
        if (first.length) loggedDays++;
        for (const app of first) counts.set(app, (counts.get(app) ?? 0) + 1);
      }
      if (loggedDays < 2) return '目前至少需要两天的登录后使用记录，才能看出你通常先打开哪些软件。';
      const apps = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, days]) => `${name}（${days} 天）`);
      return `最近 14 天里，有 ${loggedDays} 天记录到了登录后的使用顺序。最常出现在前三位的应用是 ${apps.join('、')}。`;
    }
    const match = /^(?:我)?(今天|昨天)(?:都)?(?:用(?:了|过)(?:哪些|什么)(应用|软件)|(?:浏览|访问|看)(?:了|过)(?:哪些|什么)(网站|网页))$/.exec(input);
    if (!match) return;
    const date = new Date(now);
    if (match[1] === '昨天') date.setDate(date.getDate() - 1);
    const day = activityDay(date.getTime());
    const snapshot = this.snapshot(day, now);
    const apps = [...new Set(snapshot.entries.flatMap(item => item.kind === 'app' ? [item.app] : []))];
    if (snapshot.day !== day) return `${match[1]}还没有活动记录。`;
    if (match[2]) return apps.length ? `${match[1]}记录到的应用有 ${apps.slice(0, 12).join('、')}。` : `${match[1]}还没有应用记录。`;
    if (match[3] === '网站') return snapshot.sites.length
      ? `${match[1]}停留较多的网站有 ${snapshot.sites.slice(0, 6).map(site => site.domain).join('、')}。`
      : `${match[1]}还没有网页记录。`;
    const pages = [...new Set(snapshot.entries.slice().reverse().flatMap(item => item.kind === 'web' ? [`${item.title}（${item.domain}）`] : []))];
    return pages.length ? `${match[1]}最近浏览的网页\n${pages.slice(0, 8).join('\n')}` : `${match[1]}还没有网页记录。`;
  }
}
