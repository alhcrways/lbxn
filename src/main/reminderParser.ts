import type { ScheduledReminder } from '../shared/types';

export interface ParsedReminder {
  title: string;
  dueAt: number;
}

const INTENT = /(提醒|记得|别忘了|叫我|通知我|提示我|到点|告诉我|让我)/;
const NEAR_TERM = /(等会儿|等会|一会儿|一会|稍后|马上)/;
const NUMBERS: Record<string, number> = {
  零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5,
  六: 6, 七: 7, 八: 8, 九: 9, 十: 10,
};

export function numberValue(value: string): number | null {
  if (/^\d+$/.test(value)) return Number(value);
  if (value === '十') return 10;
  if (value.length === 2 && value[0] === '十') return 10 + (NUMBERS[value[1]] ?? 0);
  if (value.length === 2 && value[1] === '十') return (NUMBERS[value[0]] ?? 0) * 10;
  if (value.length === 3 && value[1] === '十') return (NUMBERS[value[0]] ?? 0) * 10 + (NUMBERS[value[2]] ?? 0);
  return NUMBERS[value] ?? null;
}

function cleanTitle(input: string, matchedTime: string): string {
  return input
    .replace(matchedTime, ' ')
    .replace(/(?:请|帮我|麻烦|在|于|的时候|之后|时|到点)/g, ' ')
    .replace(/(?:提醒我|提醒|记得|别忘了|叫我|通知我|提示我|告诉我|让我|等会儿|等会|一会儿|一会|稍后|马上)/g, ' ')
    .replace(/[，。！？、,:：；;]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(去|要|需要|准备去)\s*/, '')
    .trim();
}

export function stripReminderSalutation(input: string) {
  return input.trim().replace(/^小新(?:[，,、：:！!]\s*|\s+)/, '');
}

export function normalizeReminderTitle(value: unknown): string | undefined {
  if (typeof value !== 'string' || /[\u0000-\u001f\u007f]/.test(value)) return undefined;
  const title = value.trim().replace(/\s+/g, ' ');
  return title.length > 0 && title.length <= 120 ? title : undefined;
}

/**
 * 识别聊天中的一次性提醒。只在出现明确提醒意图和可解析时间时命中，
 * 避免把普通聊天中的“提醒”或时间误判成工具调用。
 */
export function parseReminderInput(input: string, now = Date.now(), extractedTitle?: string): ParsedReminder | null {
  const text = stripReminderSalutation(input);
  if (!text || !INTENT.test(text)) return null;

  const base = new Date(now);
  const relative = text.match(/(半小时|半个小时|半天|(?:\d+|[零〇一二两三四五六七八九十]+)\s*(?:秒|分钟?|小时|天|周))\s*(?:后|之后)/);
  const nearTerm = text.match(NEAR_TERM);
  let dueAt: number;
  let matchedTime: string;
  if (relative) {
    const raw = relative[1].replace(/\s+/g, '');
    let delta: number;
    if (raw === '半小时' || raw === '半个小时') delta = 30 * 60_000;
    else if (raw === '半天') delta = 12 * 60 * 60_000;
    else {
      const amountText = raw.replace(/秒|分钟?|小时|天|周/g, '');
      const amount = numberValue(amountText);
      if (amount === null) return null;
      if (raw.includes('秒')) delta = amount * 1000;
      else if (raw.includes('分钟') || raw.includes('分')) delta = amount * 60_000;
      else if (raw.includes('小时')) delta = amount * 60 * 60_000;
      else if (raw.includes('周')) delta = amount * 7 * 24 * 60 * 60_000;
      else delta = amount * 24 * 60 * 60_000;
    }
    dueAt = now + delta;
    matchedTime = relative[0];
  } else {
    // Date expressions outside today's/tomorrow's clock syntax need the structured reminder tool.
    if (/(?:下|本|这)(?:周|星期|礼拜)|(?:\d{1,2}|[一二三四五六七八九十]+)月\s*(?:\d{1,2}|[一二三四五六七八九十]+)[日号]/.test(text)) return null;
    const absolute = text.match(/(?:(今天|明天|后天)\s*)?(凌晨|早上|上午|中午|下午|晚上)?\s*(\d{1,2}|[零〇一二两三四五六七八九十]+)\s*(?:(?:[:：])\s*(\d{1,2})|[点时](?!间)\s*(半|\d{1,2})?\s*分?)/);
    if (!absolute) {
      if (!nearTerm) return null;
      dueAt = now + 10 * 60_000;
      matchedTime = nearTerm[0];
      const title = extractedTitle ?? cleanTitle(text, matchedTime);
      if (!title || title.length > 120) return null;
      return { title, dueAt };
    }
    const hour = numberValue(absolute[3]);
    if (hour === null || hour > 23) return null;
    let minute = 0;
    if (absolute[4]) minute = Number(absolute[4]);
    else if (absolute[5] === '半') minute = 30;
    else if (absolute[5]) minute = Number(absolute[5]);
    if (!Number.isInteger(minute) || minute > 59) return null;
    let adjustedHour = hour;
    if ((absolute[2] === '下午' || absolute[2] === '晚上') && adjustedHour < 12) adjustedHour += 12;
    if (absolute[2] === '中午' && adjustedHour < 11) adjustedHour += 12;
    // “等会4:42”通常表示今天下午 4:42，而不是次日凌晨 4:42。
    // 只有没有明确日期和时段时才使用这个 12/24 小时歧义修正。
    if (!absolute[1] && !absolute[2] && !nearTerm && adjustedHour < 12 && base.getHours() >= 12) adjustedHour += 12;
    if (!absolute[1] && !absolute[2] && nearTerm && adjustedHour < 12 && base.getHours() >= 12) adjustedHour += 12;
    base.setSeconds(0, 0);
    base.setHours(adjustedHour, minute, 0, 0);
    const day = absolute[1];
    if (day === '明天') base.setDate(base.getDate() + 1);
    else if (day === '后天') base.setDate(base.getDate() + 2);
    else if (!day && base.getTime() <= now) base.setDate(base.getDate() + 1);
    dueAt = base.getTime();
    matchedTime = absolute[0];
  }

  const title = extractedTitle ?? cleanTitle(text, matchedTime);
  if (!title || title.length > 120) return null;
  return { title, dueAt };
}

export function reminderConfirmation(reminder: Pick<ScheduledReminder, 'title' | 'dueAt'>, hint = '做完后点头顶提醒旁的小对号，或者在聊天里点「完成了」。') {
  const due = new Date(reminder.dueAt);
  const today = new Date();
  const sameDay = due.getFullYear() === today.getFullYear() && due.getMonth() === today.getMonth() && due.getDate() === today.getDate();
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  const isTomorrow = due.getFullYear() === tomorrow.getFullYear() && due.getMonth() === tomorrow.getMonth() && due.getDate() === tomorrow.getDate();
  const clock = due.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
  const time = sameDay ? `今天 ${clock}` : isTomorrow ? `明天 ${clock}` : due.toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
  return `好哒！小新会在 ${time} 提醒你：${reminder.title}。${hint}`;
}
