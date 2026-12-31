

export type ActivityBrowser = 'chrome' | 'msedge';
export interface ActivitySettings { enabled: boolean; web: boolean; excluded: string[] }
export interface ActivityPage { domain: string; url: string; title: string }
export interface PageReport { browser: ActivityBrowser; clientId: string; focused: boolean; page: ActivityPage | null }
export type ActivityEntry = { start: number; end: number } & (
  { kind: 'app'; app: string; login: boolean } | ({ kind: 'web' } & ActivityPage)
);

export const ACTIVITY_RETENTION_DAYS = 30;
export const ACTIVITY_HEARTBEAT_MAX_AGE = 75_000;
export const ACTIVITY_IDLE_SECONDS = 120;

export function activityDay(time: number) {
  const date = new Date(time);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function validActivityDay(day: unknown): day is string {
  return typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) && activityDay(Date.parse(day + 'T12:00:00')) === day;
}

export function activityDomains(input: unknown): string[] | undefined {
  if (!Array.isArray(input) || input.length > 100 || input.some(value => typeof value !== 'string')) return;
  const domains = input.map(value => value.trim().toLowerCase().replace(/^www\./, '').replace(/\.$/, '')).filter(Boolean);
  if (domains.some(domain => domain.length > 253 || !/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/.test(domain))) return;
  return [...new Set(domains)];
}

export function excludedActivityDomain(host: string, excluded: string[]) {
  return excluded.some(domain => host === domain || host.endsWith('.' + domain));
}

export function activityPage(rawUrl: unknown, title: unknown, excluded: string[]): ActivityPage | undefined {
  if (typeof rawUrl !== 'string' || rawUrl.length > 2_048) return;
  try {
    const url = new URL(rawUrl);
    const domain = url.hostname.replace(/^www\./, '').replace(/\.$/, '');
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password ||
      domain === 'localhost' || domain.endsWith('.localhost') || domain === '127.0.0.1' || domain === '[::1]' ||
      excludedActivityDomain(domain, excluded)) return;

    url.search = '';
    url.hash = '';
    const label = typeof title === 'string' ? title.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160) : '';
    return { domain, url: url.href, title: label || domain };
  } catch { /* Ignore malformed or unsupported pages. */ }
}
