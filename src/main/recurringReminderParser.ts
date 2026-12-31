import type { RecurringReminder, RecurringFrequency } from '../shared/types';
import type { SpeakingPlan } from '../shared/speakingPractice';
import { stripReminderSalutation } from './reminderParser';

export interface RecurringReminderDraft {
  title: string;
  frequency: RecurringFrequency;
  weekdays?: number[];
  time?: string;
  durationMinutes?: number;
  speakingPlan?: SpeakingPlan;
}

export type ParsedRecurringReminder = {
  draft: RecurringReminderDraft;
  needsTime: boolean;
};

export type RecurringReminderAction =
  | { type: 'complete' }
  | { type: 'start' }
  | { type: 'skip' }
  | { type: 'snooze'; minutes: number };

const INTENT = /(每天|每日|工作日|周一到周五|周一至周五|每周|每星期|每礼拜)/;
const REMINDER_INTENT = /(提醒|记得|别忘了|叫我|通知我|提示我|让我)/;
const REMINDER_WORDS = /(?:提醒我|提醒|记得|别忘了|叫我|通知我|提示我|让我)/g;
const NUMBERS: Record<string, number> = {
  零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5,
  六: 6, 七: 7, 八: 8, 九: 9, 十: 10,
};

function numberValue(value: string): number | null {
  if (/^\d+$/.test(value)) return Number(value);
  if (value === '十') return 10;
  if (value.length === 2 && value[0] === '十') return 10 + (NUMBERS[value[1]] ?? 0);
  if (value.length === 2 && value[1] === '十') return (NUMBERS[value[0]] ?? 0) * 10;
  if (value.length === 3 && value[1] === '十') return (NUMBERS[value[0]] ?? 0) * 10 + (NUMBERS[value[2]] ?? 0);
  return NUMBERS[value] ?? null;
}

function parseTime(input: string): string | null {
  const match = input.match(/(凌晨|早上|上午|中午|下午|晚上)?\s*(\d{1,2}|[零〇一二两三四五六七八九十]+)\s*(?:(?:[:：])\s*(\d{1,2})|[点时]\s*(半|\d{1,2})?\s*分?)/);
  if (!match) return null;
  const hourValue = numberValue(match[2]);
  if (hourValue === null || hourValue > 23) return null;
  let minute = 0;
  if (match[3]) minute = Number(match[3]);
  else if (match[4] === '半') minute = 30;
  else if (match[4]) minute = Number(match[4]);
  if (!Number.isInteger(minute) || minute > 59) return null;
  let hour = hourValue;
  if ((match[1] === '下午' || match[1] === '晚上') && hour < 12) hour += 12;
  if (match[1] === '中午' && hour < 11) hour += 12;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function parseDuration(input: string) {
  const match = input.match(/(\d+|[零〇一二两三四五六七八九十]+)\s*(小时|分钟|分)/);
  if (!match) return undefined;
  const amount = numberValue(match[1]);
  if (amount === null || amount <= 0) return undefined;
  return match[2] === '小时' ? amount * 60 : amount;
}

function parseWeekdays(input: string): { frequency: RecurringFrequency; weekdays?: number[] } | null {
  if (/每天|每日/.test(input)) return { frequency: 'daily' };
  if (/工作日|周一到周五|周一至周五/.test(input)) return { frequency: 'weekdays', weekdays: [1, 2, 3, 4, 5] };
  const match = input.match(/(?:每周|每星期|每礼拜)\s*([一二三四五六日天1-7](?:\s*[、,，和及]?\s*[一二三四五六日天1-7])*)/);
  if (!match) return null;
  const weekdays = [...match[1].matchAll(/[一二三四五六日天1-7]/g)]
    .map(item => item[0] === '日' || item[0] === '天' ? 7 : Number(item[0]) || (NUMBERS[item[0]] ?? 0))
    .filter(day => day >= 1 && day <= 7);
  return { frequency: 'weekly', weekdays: [...new Set(weekdays)].sort((a, b) => a - b) };
}

function cleanTitle(input: string, time: string | null, durationMinutes?: number) {
  let title = input
    .replace(INTENT, ' ')
    .replace(REMINDER_WORDS, ' ')
    .replace(/每天|每日|工作日|周一到周五|周一至周五|每周|每星期|每礼拜/g, ' ');
  if (time) {
    const escaped = time.replace(':', '[:：]');
    title = title.replace(new RegExp(`(?:凌晨|早上|上午|中午|下午|晚上)?\\s*${escaped}\\s*`, 'g'), ' ');
  }
  title = title.replace(/(?:凌晨|早上|上午|中午|下午|晚上)?\s*(?:\d{1,2}|[零〇一二两三四五六七八九十]+)\s*(?:点|时)\s*(?:半|\d{1,2})?\s*分?/g, ' ');
  if (durationMinutes) title = title.replace(/(?:\d+|[零〇一二两三四五六七八九十]+)\s*(?:小时|分钟|分)/g, ' ');
  return title.replace(/[，。！？、,:：；;]+/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/^(去|要|需要|准备去|帮我)\s*/, '').trim().slice(0, 120);
}

export function parseRecurringReminderInput(input: string, extractedTitle?: string): ParsedRecurringReminder | null {
  const text = stripReminderSalutation(input);
  const recurrence = parseWeekdays(text);
  if (!text || !INTENT.test(text) || !REMINDER_INTENT.test(text) || !recurrence) return null;
  const time = parseTime(text);
  const durationMinutes = parseDuration(text);
  const title = extractedTitle ?? cleanTitle(text, time, durationMinutes);
  if (!title) return null;
  return { draft: { ...recurrence, title, ...(time ? { time } : {}), ...(durationMinutes ? { durationMinutes } : {}) }, needsTime: !time };
}

export function parseTimeOnly(input: string) {
  const text = input.trim();
  if (!text || !/(点|时|[:：])/.test(text)) return null;
  return parseTime(text);
}

export function parseRecurringReminderAction(input: string): RecurringReminderAction | null {
  const text = input.trim();
  if (/^(完成了?|做完了?|写完了?|练完了?|搞定了?|已经完成|我完成了)/.test(text)) return { type: 'complete' };
  if (/^(开始了?|我去做|现在去|开始练|开始写)/.test(text)) return { type: 'start' };
  if (/跳过|今天不做|今天算了|不提醒了/.test(text)) return { type: 'skip' };
  const match = text.match(/(?:延后|推迟|稍后|再过)\s*(\d+|[一二两三四五六七八九十]+)\s*(分钟|分|小时)/);
  if (match) {
    const amount = numberValue(match[1]);
    if (amount && amount > 0) return { type: 'snooze', minutes: match[2] === '小时' ? amount * 60 : amount };
  }
  return null;
}

export function recurringReminderConfirmation(reminder: Pick<RecurringReminder, 'title' | 'time' | 'frequency' | 'weekdays' | 'durationMinutes'>) {
  const dayText = reminder.frequency === 'daily' ? '每天' : reminder.frequency === 'weekdays' ? '每个工作日' : `每周${(reminder.weekdays || []).map(day => ['一', '二', '三', '四', '五', '六', '日'][day - 1]).join('、')}`;
  const duration = reminder.durationMinutes ? `，陪你进行 ${reminder.durationMinutes} 分钟` : '';
  return `好哒！小新会${dayText} ${reminder.time} 提醒你${duration}：${reminder.title}。到时候可以回复“完成了”、 “延后十分钟”或“今天跳过”。`;
}
