import { app, BrowserWindow, screen, ipcMain, Notification, shell } from 'electron';
import { join } from 'node:path';
import { readFileSync, writeFileSync } from 'node:fs';
import { getData, setData, appendChatMessage, saveSpeakingMaterial } from './store';
import { SpeakingPractice, inferSpeakingPlan, isSpeakingReminder, speakingFocus, speakingFocusName, speakingKey, speakingText, type SpeakingGoal, type SpeakingPracticeState } from './speakingPractice';
import type { SpeakingFeedback, SpeakingPlan, SpeakingTimer } from '../shared/speakingPractice';
import { speakingPracticeHtml } from './speakingPracticeView';
import { normalizeReminderTitle, parseReminderInput, reminderConfirmation } from './reminderParser';
import { parseRecurringReminderAction, parseRecurringReminderInput, parseTimeOnly, recurringReminderConfirmation, type RecurringReminderDraft } from './recurringReminderParser';
import { breakReminder, initBreakReminderRuntime, tickBreakReminder } from './breakReminderRuntime';
import { PetWalker } from './petWalking';
import { speakingSource } from './speakingLinks';
import { type KnowledgePage, type ScheduledReminder, type ScheduledReminderItem, type RecurringReminder } from '../shared/types';
import { desktopWindows, htmlDataUrl } from './desktopWindows';
import { showReminderFollowUps } from './chatWindow';
import { searchSpeakingMaterial } from './speakingResources';
import { refreshKnowledgeFolder, refreshKnowledgeTopics } from './knowledgeRepository';


const walker = new PetWalker();
export { breakReminder } from './breakReminderRuntime';
let scheduledReminders: ScheduledReminder[] = [];
let visibleScheduledReminders: ScheduledReminderItem[] = [];
let lastScheduledReminderCheck = -Infinity;
let recurringReminders: RecurringReminder[] = [];
let lastRecurringReminderCheck = -Infinity;
let pendingRecurringDraft: RecurringReminderDraft | null = null;
let pendingSpeakingDraft: { title: string; plan: SpeakingPlan } | null = null;
let speakingWin: { window: BrowserWindow; key: string; goal: SpeakingTarget } | undefined;
export const speakingPractice = new SpeakingPractice({
  read: () => getData('speakingPractice') as SpeakingPracticeState,
  write: state => setData('speakingPractice', state).ok,
  knowledge: () => getData('knowledge') as KnowledgePage[],
  search: searchSpeakingMaterial,
  goals: now => speakingGoals(now),
  publish: publishSpeakingRecommendation,
});
const RECURRING_FOLLOW_UP_LIMIT = 2;
const DEFAULT_FOLLOW_UP_MINUTES = 10;

let walkingReady = false;
let petPointerHeld = false;
let lastWalkingState = '';
export function walkingState() {
  const now = Date.now();
  const recurring = dueRecurringReminders(now).filter(item => (item.snoozedUntil ?? 0) <= now);
  const recurringWalking = recurring.some(shouldWalkForRecurringReminder);
  const coveredReminders = new Set<string>();
  const speakingCards = speakingGoals(now).filter(goal => goal.dueAt <= now).map(goal => {
    coveredReminders.add(goal.recurring ? recurringOccurrenceId(goal.recurring) : goal.id);
    return speakingPractice.card(goal);
  });
  return { enabled: breakReminder.enabled, walking: walker.walking, direction: walker.direction,
    reminderActive: breakReminder.active || recurringWalking,
    reminderKind: breakReminder.active ? 'break' as const : recurringWalking ? 'recurring' as const : undefined,
    scheduledReminders: [...visibleScheduledReminders, ...recurring.map(item => ({
      id: recurringOccurrenceId(item), title: item.title, dueAt: item.nextDueAt,
    }))].filter(item => !coveredReminders.has(item.id))
      .sort((a, b) => a.dueAt - b.dueAt),
    speakingCards,
    intervalMinutes: breakReminder.intervalMinutes, nextReminderAt: breakReminder.nextReminderAt };
}
function publishWalkingState() {
  const state = walkingState();
  lastWalkingState = JSON.stringify(state);
  desktopWindows.pet?.webContents.send('walking-state', state);
  desktopWindows.menu?.webContents.send('walking-state', state);
}
function configureWalking(enabled: boolean, intervalMinutes: number) {
  if (!Number.isInteger(intervalMinutes) || intervalMinutes < 1 || intervalMinutes > 1440) return { ok: false, error: '请输入 1～1440 之间的整数分钟' };
  try { writeFileSync(join(app.getPath('userData'), 'pet-walking.json'), JSON.stringify({ enabled, intervalMinutes })); }
  catch (error) { return { ok: false, error: '提醒设置保存失败，请重试' }; }
  breakReminder.configure(enabled, intervalMinutes, Date.now());
  if (!breakReminder.active) walker.restart();
  publishWalkingState();
  return { ok: true };
}
export function toggleWalking() { return configureWalking(!breakReminder.enabled, breakReminder.intervalMinutes); }

export function loadWalkingSettings() {
  initBreakReminderRuntime();
  try {
    const value = JSON.parse(readFileSync(join(app.getPath('userData'), 'pet-walking.json'), 'utf8'));
    if (typeof value === 'boolean') breakReminder.configure(value, 60, Date.now());
    else if (value && typeof value.enabled === 'boolean') breakReminder.configure(value.enabled, value.intervalMinutes, Date.now());
  } catch { /* 默认每小时提醒，重启后重新计时 */ }
}

export function restartWalking() { walker.restart(); }

let deliverReminder: ((now: number) => Promise<unknown>) | undefined;

export function setReminderDelivery(deliver?: (now: number) => Promise<unknown>) {
  deliverReminder = deliver;
}

export function loadScheduledReminders() {
  const value = getData('reminders');
  scheduledReminders = Array.isArray(value)
    ? value.filter(item => item && typeof item.id === 'string' && typeof item.title === 'string' && Number.isFinite(item.dueAt))
      .map(item => ({
        id: item.id, title: item.title.slice(0, 120), dueAt: item.dueAt,
        createdAt: Number.isFinite(item.createdAt) ? item.createdAt : Date.now(),
        visibleUntil: Number.isFinite(item.visibleUntil) ? item.visibleUntil : undefined,
        speakingPlan: item.speakingPlan,
      })).sort((a, b) => a.dueAt - b.dueAt)
    : [];
  visibleScheduledReminders = [];
  lastScheduledReminderCheck = -Infinity;
}

function persistScheduledReminders(next: ScheduledReminder[]) {
  const result = setData('reminders', next);
  if (result.ok) scheduledReminders = next;
  if (!result.ok) console.error('[reminder] 保存提醒失败', result.error);
  return result;
}

function scheduledReminderItem({ id, title, dueAt }: ScheduledReminder): ScheduledReminderItem {
  return { id, title, dueAt };
}

function dueScheduledReminders(now = Date.now()) {
  return scheduledReminders.filter(item => item.dueAt <= now);
}

type SpeakingTarget = SpeakingGoal & { recurring?: RecurringReminder };

function isSpeakingTask(task: Pick<SpeakingGoal, 'title' | 'speakingPlan'>) {
  return !!task.speakingPlan || isSpeakingReminder(task.title);
}

function reminderTrace(goal: SpeakingGoal) {
  const related = speakingKey(goal);
  const recorded = undefined;
  if (recorded) return recorded;
  const speaking = isSpeakingTask(goal);
  const run = ({ status: 'waiting' });
  (() => void 0)();
  void 0;
  return run;
}

function recordReminderCompletion(goal: SpeakingGoal, status: 'completed' | 'skipped', feedback?: SpeakingFeedback) {
  const run = reminderTrace(goal);
  (() => void 0)();
  void 0;
}

function speakingGoals(now: number): SpeakingTarget[] {
  const day = 24 * 60 * 60_000;
  return [
    ...scheduledReminders.filter(item => (item.visibleUntil ?? item.dueAt + day) > now),
    ...recurringReminders.filter(item => item.active && (item.snoozedUntil ?? 0) <= now && item.nextDueAt + day > now)
      .map(item => ({ id: item.id, title: item.title, dueAt: item.nextDueAt, minutes: item.durationMinutes, speakingPlan: item.speakingPlan, recurring: item })),
  ].filter(isSpeakingTask).sort((a, b) => a.dueAt - b.dueAt);
}


function speakingReminderDetails(id: string, dueAt: number, now: number) {
  const goal = speakingGoals(now).find(item => item.id === id && item.dueAt === dueAt);
  if (!goal) return undefined;
  const material = speakingPractice.recommendation(goal).material;
  return material ? `${speakingText(material)}\n练完可回复「用了推荐素材」「用了其他素材」或「口语练完了」。`
    : '需要练习素材时，可以点桌面提醒下的「课程推荐」。';
}

function publishSpeakingRecommendation() {
  if (!speakingWin || speakingWin.window.isDestroyed()) return;
  speakingWin.window.webContents.send('speaking-practice:recommendation', speakingPractice.recommendation(speakingWin.goal));
}

function openSpeakingPractice(goal: SpeakingTarget) {
  const session = speakingPractice.ensure(goal);
  if (!session) return false;
  const existing = speakingWin;
  if (existing && !existing.window.isDestroyed()) {
    if (existing.key === session.key) {
      existing.window.show();
      existing.window.focus();
      void speakingPractice.search(goal);
      return true;
    }
    existing.window.close();
  }
  const window = new BrowserWindow({ width: 435, height: 470, frame: false, show: false,
    backgroundColor: '#d5e9f0', webPreferences: { nodeIntegration: true, contextIsolation: false } });
  void speakingPractice.search(goal);
  speakingWin = { window, key: session.key, goal };
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', event => event.preventDefault());
  window.once('ready-to-show', () => { if (!window.isDestroyed()) window.show(); });
  window.on('closed', () => { if (speakingWin?.window === window) speakingWin = undefined; });
  void window.loadURL(htmlDataUrl(speakingPracticeHtml(speakingPractice.recommendation(goal), session.key, session.timer)))
    .then(() => { if (speakingWin?.window === window) publishSpeakingRecommendation(); })
    .catch(() => { if (!window.isDestroyed()) window.close(); });
  return true;
}

async function handleSpeakingPractice(goal: SpeakingTarget, action: string, feedback?: SpeakingFeedback): Promise<{ ok: boolean; response?: string; error?: string; timer?: SpeakingTimer }> {
  const session = speakingPractice.ensure(goal);
  if (!session) return { ok: false, error: '练习材料暂时无法保存。' };
  const { material, saved } = speakingPractice.recommendation(goal);
  if (action === 'start') {
    if (goal.recurring && goal.recurring.status !== 'in_progress') {
      const started = handleRecurringReminderAction({ type: 'start' }, goal.recurring);
      if (!started) return { ok: false, error: '练习状态保存失败，请重试。' };
    }
    return { ok: true, response: material ? speakingText(material) : '开始练习吧。需要练习素材时，可以点桌面提醒下的「课程推荐」。' };
  }
  if (action === 'retry') {
    await speakingPractice.search(goal);
    const prepared = speakingPractice.recommendation(goal).material;
    return { ok: true, response: prepared ? '找到在线素材了。' : '暂未找到合适的在线素材，可稍后重试。' };
  }
  if (action === 'save') {
    if (!material) return { ok: false, error: '找到在线素材后才能收藏。' };
    const result = saveSpeakingMaterial(material);
    if (!result.ok) return result;
    refreshKnowledgeFolder();
    refreshKnowledgeTopics();
    publishSpeakingRecommendation();
    return { ok: true, response: saved ? '这份素材已在知识仓库中。' : '已收藏到知识仓库的「英语口语」主题。' };
  }
  if (action === 'hard') {
    if (!speakingPractice.markHard(goal)) return { ok: false, error: '难度反馈保存失败。' };
    return { ok: true, response: '记下啦，下次会选更简单的口语练习。' };
  }
  if (action === 'start-timer' || action === 'pause-timer') {
    const updated = speakingPractice.setTimer(goal, action === 'start-timer');
    return updated ? { ok: true, timer: updated.timer } : { ok: false, error: '计时状态保存失败。' };
  }
  if (action === 'complete') {
    if (feedback?.used === 'recommended' && !material) return { ok: false, error: '这次还没有可记录的推荐素材。' };
    const ok = goal.recurring ? !!finishRecurringReminder(goal.recurring, 'completed', Date.now(), feedback) : completeScheduledReminder(goal.id, feedback).ok;
    return ok ? { ok, response: '这次口语练习已完成。' } : { ok, error: '练习完成状态保存失败。' };
  }
  if (action === 'source') {
    const source = speakingSource(material?.url);
    if (!source) return { ok: false, error: '暂未找到可打开的在线素材。' };
    try {
      await shell.openExternal(source.url);
      return { ok: true, response: speakingPractice.opened(goal) ? '已打开在线素材。' : '已打开在线素材，打开记录未能保存。' };
    } catch { return { ok: false, error: '在线素材未能打开，请重试。' }; }
  }
  return { ok: false, error: '练习原文暂时不可用。' };
}

export async function handleSpeakingChat(text: string) {
  const focus = /^(?:(?:小新)[，, ]*)?(?:以后|接下来|下次)(?:我)?(?:想|要)?练(?:习)?(?:英语口语[的：: ]*)?(面试|旅行|旅游|日常|职场|商务|雅思|托福|发音)(?:英语|口语|对话)?[。！!\s]*$/.exec(text.trim());
  const command = text.trim().replace(/[。！!\s]+$/, '');
  const actions: Record<string, string> = { '开始口语练习': 'start', '收藏口语素材': 'save', '口语太难了': 'hard', '口语太难': 'hard',
    '口语练完了': 'complete', '用了推荐素材': 'complete', '用了其他素材': 'complete' };
  const action = Object.hasOwn(actions, command) ? actions[command] : undefined;
  if (!focus && !action) return null;
  const now = Date.now();
  const goals = speakingGoals(now);
  if (focus) {
    if (!goals.length) return '先告诉小新什么时候提醒你练英语口语。';
    const next = speakingFocus(focus[1]);
    if (!speakingPractice.setFocus(next, now)) return '口语练习方向保存失败，请重试。';
    publishWalkingState();
    return `好，下次点「课程推荐」时会优先找${speakingFocusName(next)}练习。`;
  }
  const due = goals.filter(goal => goal.dueAt <= now);
  const goal = due.length === 1 ? due[0] : undefined;
  if (!goal) return due.length ? '有多条口语提醒到期了，可以在桌面上操作对应的练习。' : '当前没有到期的口语练习。';
  if (!action) return null;
  const used = command === '用了推荐素材' ? 'recommended' : command === '用了其他素材' ? 'other' : undefined;
  const result = await handleSpeakingPractice(goal, action, { used });
  return result.response ?? result.error ?? '这次没能处理口语练习。';
}

export function dueWeixinReminders(now: number) {
  const day = 24 * 60 * 60_000;
  const once = dueScheduledReminders(now).map(item => ({
    id: `once:${item.id}:${item.dueAt}`, title: item.title, dueAt: item.dueAt,
    expiresAt: item.visibleUntil ?? item.dueAt + day,
    ...(isSpeakingTask(item) && { detail: speakingReminderDetails(item.id, item.dueAt, now) }),
  }));
  const recurring = recurringReminders.filter(item => item.active && item.nextDueAt <= now && (item.snoozedUntil ?? 0) <= now &&
    (item.status === 'waiting' || item.status === 'reminding')).map(item => ({
    id: recurringOccurrenceId(item), title: item.title, dueAt: item.nextDueAt,
    expiresAt: item.nextDueAt + day,
    ...(isSpeakingTask(item) && { detail: speakingReminderDetails(item.id, item.nextDueAt, now) }),
  }));
  return [...once, ...recurring].sort((a, b) => a.dueAt - b.dueAt);
}


export function scheduledReminderItems() {
  return dueScheduledReminders().map(scheduledReminderItem);
}

function publishScheduledReminderFollowUps() {
  showReminderFollowUps(scheduledReminderItems());
}

function createScheduledReminder(title: string, dueAt: number, speakingPlan = inferSpeakingPlan(title)) {
  const reminder: ScheduledReminder = {
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
    title: title.trim().slice(0, 120),
    dueAt,
    createdAt: Date.now(),
    ...(speakingPlan && { speakingPlan }),
  };
  const result = persistScheduledReminders([...scheduledReminders, reminder].sort((a, b) => a.dueAt - b.dueAt));
  if (result.ok) {
    lastScheduledReminderCheck = -Infinity;
    void 0;
  }
  return { reminder, ...result };
}

function completeScheduledReminder(id: string, feedback?: SpeakingFeedback) {
  const reminder = scheduledReminders.find(item => item.id === id);
  if (!reminder) return { ok: true };
  if (reminder.dueAt > Date.now()) return { ok: false, error: '这条提醒还没到时间。' };
  if (isSpeakingTask(reminder) && !speakingPractice.finish(reminder, feedback)) return { ok: false, error: '练习记录保存失败，请重试。' };
  const result = persistScheduledReminders(scheduledReminders.filter(item => item.id !== id));
  if (!result.ok) return { ok: false, error: '提醒状态保存失败，请重试。' };
  recordReminderCompletion(reminder, 'completed', feedback);
  visibleScheduledReminders = visibleScheduledReminders.filter(item => item.id !== id);
  publishWalkingState();
  publishScheduledReminderFollowUps();
  return { ok: true };
}

export function loadRecurringReminders() {
  const value = getData('recurringReminders');
  recurringReminders = Array.isArray(value)
    ? value.filter(item => item && typeof item.id === 'string' && typeof item.title === 'string' && typeof item.time === 'string' && Number.isFinite(item.nextDueAt))
      .map(item => ({
        id: item.id,
        title: item.title.slice(0, 120),
        frequency: item.frequency === 'weekdays' || item.frequency === 'weekly' ? item.frequency : 'daily',
        weekdays: Array.isArray(item.weekdays) ? item.weekdays.filter((day: unknown): day is number => typeof day === 'number' && Number.isInteger(day) && day >= 1 && day <= 7) : undefined,
        time: /^\d{2}:\d{2}$/.test(item.time) ? item.time : '20:00',
        durationMinutes: Number.isFinite(item.durationMinutes) ? Math.max(1, Math.min(1440, item.durationMinutes)) : undefined,
        speakingPlan: item.speakingPlan,
        nextDueAt: item.nextDueAt,
        active: item.active !== false,
        status: item.status || 'waiting',
        followUpMinutes: Number.isFinite(item.followUpMinutes) ? Math.max(1, Math.min(120, item.followUpMinutes)) : DEFAULT_FOLLOW_UP_MINUTES,
        followUpCount: Number.isFinite(item.followUpCount) ? Math.max(0, Math.min(RECURRING_FOLLOW_UP_LIMIT, item.followUpCount)) : 0,
        ...(item.followUpAt === null || Number.isFinite(item.followUpAt) ? { followUpAt: item.followUpAt } : {}),
        ...(item.walkStopped === true ? { walkStopped: true } : {}),
        createdAt: Number.isFinite(item.createdAt) ? item.createdAt : Date.now(),
        updatedAt: Number.isFinite(item.updatedAt) ? item.updatedAt : Date.now(),
        ...(Number.isFinite(item.lastTriggeredAt) ? { lastTriggeredAt: item.lastTriggeredAt } : {}),
        ...(Number.isFinite(item.lastCompletedAt) ? { lastCompletedAt: item.lastCompletedAt } : {}),
        ...(Number.isFinite(item.snoozedUntil) ? { snoozedUntil: item.snoozedUntil } : {}),
        ...(item.lastStatus ? { lastStatus: item.lastStatus } : {}),
      } as RecurringReminder))
    : [];
  lastRecurringReminderCheck = -Infinity;
}

function persistRecurringReminders(next: RecurringReminder[]) {
  const result = setData('recurringReminders', next);
  if (result.ok) recurringReminders = next;
  if (!result.ok) console.error('[recurring-reminder] 保存提醒失败', result.error);
  return result;
}

function nextRecurringDueAt(reminder: Pick<RecurringReminder, 'frequency' | 'weekdays' | 'time'>, from: number) {
  const [hour, minute] = reminder.time.split(':').map(Number);
  const start = new Date(from);
  start.setHours(0, 0, 0, 0);
  for (let offset = 0; offset <= 8; offset += 1) {
    const candidate = new Date(start);
    candidate.setDate(start.getDate() + offset);
    const day = candidate.getDay() === 0 ? 7 : candidate.getDay();
    const allowed = reminder.frequency === 'daily'
      || (reminder.frequency === 'weekdays' && day <= 5)
      || (reminder.frequency === 'weekly' && (reminder.weekdays || [1]).includes(day));
    if (!allowed) continue;
    candidate.setHours(hour, minute, 0, 0);
    if (candidate.getTime() >= from - 30_000) return candidate.getTime();
  }
  return start.getTime() + 24 * 60 * 60_000;
}

function createRecurringReminder(draft: RecurringReminderDraft) {
  if (!draft.time) return { ok: false, error: '还需要一个提醒时间' };
  const now = Date.now();
  const reminder: RecurringReminder = {
    id: `${now.toString(36)}${Math.random().toString(36).slice(2, 8)}`,
    title: draft.title.trim().slice(0, 120),
    frequency: draft.frequency,
    weekdays: draft.weekdays,
    time: draft.time,
    durationMinutes: draft.speakingPlan?.minutes ?? draft.durationMinutes,
    speakingPlan: draft.speakingPlan ?? inferSpeakingPlan(draft.title),
    nextDueAt: nextRecurringDueAt(draft as Pick<RecurringReminder, 'frequency' | 'weekdays' | 'time'>, now),
    active: true,
    status: 'waiting',
    followUpMinutes: DEFAULT_FOLLOW_UP_MINUTES,
    followUpCount: 0,
    createdAt: now,
    updatedAt: now,
  };
  const result = persistRecurringReminders([...recurringReminders, reminder].sort((a, b) => a.nextDueAt - b.nextDueAt));
  if (result.ok) {
    void 0;
    publishWalkingState();
  }
  return { reminder, ...result };
}

function dueRecurringReminders(now = Date.now()) {
  return recurringReminders.filter(item => item.active && item.nextDueAt <= now);
}

function recurringOccurrenceId(reminder: Pick<RecurringReminder, 'id' | 'nextDueAt'>) {
  return `recurring:${reminder.id}:${reminder.nextDueAt}`;
}

function shouldWalkForRecurringReminder(reminder: RecurringReminder) {
  return !reminder.walkStopped && (reminder.status === 'reminding' || reminder.status === 'in_progress');
}

function notifyRecurringReminder(reminder: RecurringReminder, followUp = false) {
  const run = reminderTrace({ ...reminder, dueAt: reminder.nextDueAt });
  if (followUp) (() => void 0)();
  if (!Notification.isSupported()) return;
  const body = followUp
    ? `还没有收到完成反馈：${reminder.title}。回复“完成了”或“延后十分钟”。`
    : `到时间啦：${reminder.title}。完成后回复“完成了”，小新会帮你记下来。`;
  new Notification({ title: '小新提醒你', body }).show();
}

function finishRecurringReminder(reminder: RecurringReminder, status: 'completed' | 'skipped', now: number, feedback?: SpeakingFeedback) {
  if (!dueRecurringReminders(now).some(item => recurringOccurrenceId(item) === recurringOccurrenceId(reminder))) return null;
  const goal = { ...reminder, dueAt: reminder.nextDueAt };
  if (isSpeakingTask(reminder) && !speakingPractice.finish(goal, feedback, now, status)) return null;
  const finished: RecurringReminder = { ...reminder, status: 'waiting', lastStatus: status, updatedAt: now,
    nextDueAt: nextRecurringDueAt(reminder, now + 60_000), followUpCount: 0, snoozedUntil: undefined,
    followUpAt: undefined, walkStopped: undefined,
    ...(status === 'completed' && { lastCompletedAt: now }),
  };
  const result = persistRecurringReminders(recurringReminders.map(item => item.id === reminder.id ? finished : item));
  if (!result.ok) return null;
  recordReminderCompletion(goal, status, feedback);
  if (!breakReminder.active && !dueRecurringReminders(now).some(shouldWalkForRecurringReminder)) walker.restart();
  publishWalkingState();
  return finished;
}

function handleRecurringReminderAction(action: ReturnType<typeof parseRecurringReminderAction>, target?: RecurringReminder) {
  if (!action) return null;
  const now = Date.now();
  const due = dueRecurringReminders(now);
  if (!target && due.length > 1) return '有多条周期提醒到期了，请在桌面上处理对应的待办。';
  const reminder = target ? due.find(item => recurringOccurrenceId(item) === recurringOccurrenceId(target)) : due[0];
  if (!reminder) return null;
  if (action.type === 'complete') {
    const finished = finishRecurringReminder(reminder, 'completed', now);
    return finished ? `太棒了！小新记下了：${finished.title} 已完成。下一次提醒还是 ${finished.time}，继续保持这个节奏哦～` : null;
  }
  if (action.type === 'skip') {
    const skipped = finishRecurringReminder(reminder, 'skipped', now);
    return skipped ? `好吧，今天先跳过「${skipped.title}」。小新不会批评你，下一次会继续提醒。` : null;
  }
  const updated: RecurringReminder = action.type === 'start'
    ? { ...reminder, status: 'in_progress', snoozedUntil: undefined, updatedAt: now,
      followUpCount: 0, followUpAt: now + (reminder.durationMinutes || 20) * 60_000 }
    : { ...reminder, status: 'snoozed', snoozedUntil: now + action.minutes * 60_000, updatedAt: now };
  if (!persistRecurringReminders(recurringReminders.map(item => item.id === reminder.id ? updated : item)).ok) return null;
  if (!breakReminder.active && !dueRecurringReminders(now).some(shouldWalkForRecurringReminder)) walker.restart();
  publishWalkingState();
  if (action.type === 'start') {
    return `收到！现在开始${reminder.durationMinutes ? ` ${reminder.durationMinutes} 分钟` : ''}的「${reminder.title}」，结束后告诉小新一声哦。`;
  }
  return `好哒，${action.minutes} 分钟后小新再来提醒你「${reminder.title}」。`;
}

export function tickRecurringReminders(now: number) {
  if (now >= lastRecurringReminderCheck && now - lastRecurringReminderCheck < 1000) return;
  lastRecurringReminderCheck = now;
  const updates = new Map<string, RecurringReminder>();
  const notifications: { reminder: RecurringReminder; followUp: boolean }[] = [];
  for (const item of dueRecurringReminders(now)) {
    if ((item.snoozedUntil ?? 0) > now) continue;
    if (item.status !== 'reminding' && item.status !== 'in_progress') {
      const reminder: RecurringReminder = { ...item, status: 'reminding', snoozedUntil: undefined, walkStopped: false,
        updatedAt: now, lastTriggeredAt: now, followUpCount: 0, followUpAt: now + item.followUpMinutes * 60_000 };
      updates.set(item.id, reminder);
      notifications.push({ reminder, followUp: false });
      continue;
    }
    const followUpAt = item.followUpAt === undefined ? item.updatedAt + item.followUpMinutes * 60_000 : item.followUpAt;
    if (followUpAt === null || now < followUpAt) continue;
    if (item.followUpCount >= RECURRING_FOLLOW_UP_LIMIT) {
      updates.set(item.id, { ...item, followUpAt: null, walkStopped: true, updatedAt: now });
      continue;
    }
    const reminder = { ...item, followUpCount: item.followUpCount + 1, updatedAt: now, followUpAt: now + item.followUpMinutes * 60_000 };
    updates.set(item.id, reminder);
    notifications.push({ reminder, followUp: true });
  }
  if (!updates.size || !persistRecurringReminders(recurringReminders.map(item => updates.get(item.id) ?? item)).ok) return;
  for (const { reminder, followUp } of notifications) notifyRecurringReminder(reminder, followUp);
  if (notifications.some(({ followUp }) => !followUp)) void deliverReminder?.(now);
  publishWalkingState();
}

export function tickScheduledReminders(now: number, canDisplay: boolean) {
  if (now >= lastScheduledReminderCheck && now - lastScheduledReminderCheck < 1000) return;
  lastScheduledReminderCheck = now;
  const due = dueScheduledReminders(now);
  const firstDisplays = canDisplay ? due.filter(item => item.visibleUntil === undefined) : [];
  if (firstDisplays.length > 0) {
    const midnight = new Date(now);
    midnight.setHours(24, 0, 0, 0);
    const pending = new Set(firstDisplays.map(item => item.id));
    const next = scheduledReminders.map(item => pending.has(item.id) ? { ...item, visibleUntil: midnight.getTime() } : item);
    if (persistScheduledReminders(next).ok) {
      for (const item of firstDisplays) reminderTrace(item);
      if (Notification.isSupported()) {
        for (const item of firstDisplays) new Notification({ title: '小新提醒你', body: item.title }).show();
      }
      void deliverReminder?.(now);
    }
  }
  visibleScheduledReminders = dueScheduledReminders(now)
    .filter(item => item.visibleUntil !== undefined && now < item.visibleUntil)
    .map(scheduledReminderItem);
}


export function tickReminders(now: number, { canDisplay, blocked, scale }: { canDisplay: boolean; blocked: boolean; scale: number }) {
  if (!desktopWindows.pet) return;
  tickScheduledReminders(now, canDisplay);
  tickRecurringReminders(now);
  const bounds = desktopWindows.pet.getBounds();
  const active = tickBreakReminder(now, walkingReady && !blocked && canDisplay);
  const state = walker.step({ now, bounds, area: screen.getDisplayMatching(bounds).workArea,
    enabled: (active || dueRecurringReminders(now).some(shouldWalkForRecurringReminder)) && walkingReady,
    blocked: petPointerHeld || blocked,
    scale,
  });
  if (state.bounds.x !== bounds.x || state.bounds.y !== bounds.y ||
      state.bounds.width !== bounds.width || state.bounds.height !== bounds.height) desktopWindows.pet.setBounds(state.bounds);
  const updated = walkingState();
  const next = JSON.stringify(updated);
  if (next !== lastWalkingState) {
    lastWalkingState = next;
    desktopWindows.pet.webContents.send('walking-state', updated);
  }
}


function findReminder(idOrTitle: string) {
  const key = idOrTitle.trim().toLocaleLowerCase();
  const once = scheduledReminders.find(item => item.id === idOrTitle || item.title.toLocaleLowerCase() === key);
  if (once) return { kind: 'once' as const, item: once };
  const recurring = recurringReminders.find(item => item.id === idOrTitle || item.title.toLocaleLowerCase() === key);
  return recurring ? { kind: 'recurring' as const, item: recurring } : undefined;
}

export function executeReminderTool(name: string, args: Record<string, unknown>, stringArg: (key: string, max?: number) => string, request = '') {
  if (name === 'create_reminder') {
    const title = normalizeReminderTitle(stringArg('title'));
    if (!title) return '请提供明确的提醒事项。';
    const speakingPlan = inferSpeakingPlan(request, title);
    const dueText = stringArg('due_at', 50);
    if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/.test(dueText)) throw new Error('提醒时间必须包含明确的时区偏移。');
    const dueAt = Date.parse(dueText);
    if (!Number.isFinite(dueAt) || dueAt <= Date.now()) throw new Error('提醒时间必须是未来的 ISO 8601 时间。');
    const recurrence = typeof args.recurrence === 'string' ? args.recurrence : 'none';
    if (recurrence === 'none') {
      const result = createScheduledReminder(title, dueAt, speakingPlan);
      return result.ok ? scheduledReminderConfirmation(result.reminder) : result.error || '保存提醒失败。';
    }
    if (!['daily', 'weekdays', 'weekly'].includes(recurrence)) throw new Error('重复频率不支持。');
    const when = new Date(dueAt);
    const draft: RecurringReminderDraft = { title, speakingPlan, frequency: recurrence as RecurringReminderDraft['frequency'], time: `${String(when.getHours()).padStart(2, '0')}:${String(when.getMinutes()).padStart(2, '0')}`,
      ...(recurrence === 'weekly' ? { weekdays: [when.getDay() || 7] } : {}) };
    const result = createRecurringReminder(draft);
    return result.ok && 'reminder' in result ? recurringReminderConfirmation(result.reminder) + speakingConfirmation(result.reminder) : result.error || '保存周期提醒失败。';
  }
  if (name === 'list_reminders') {
    const once = scheduledReminders.map(item => ({ id: item.id, title: item.title, dueAt: item.dueAt }));
    const recurring = recurringReminders.filter(item => item.active).map(item => ({ id: item.id, title: item.title, dueAt: item.nextDueAt, recurrence: item.frequency }));
    const items = [...once, ...recurring].sort((a, b) => a.dueAt - b.dueAt);
    return items.length ? items.map(item => `「${item.title}」${new Date(item.dueAt).toLocaleString('zh-CN')}（${item.id}）`).join('\n') : '目前没有未完成的提醒。';
  }
  if (name === 'complete_reminder') {
    const found = findReminder(stringArg('id'));
    if (!found) return '没有找到这条提醒。';
    if (found.kind === 'once') {
      if (found.item.dueAt > Date.now()) return '这条提醒还没到时间；如需移除，请取消提醒。';
      const result = completeScheduledReminder(found.item.id);
      return result.ok ? `已完成提醒：${found.item.title}` : result.error || '完成提醒失败。';
    }
    const done = finishRecurringReminder(found.item, 'completed', Date.now());
    return done ? `已完成提醒：${done.title}` : '这条周期提醒当前没有到期。';
  }
  if (name === 'cancel_reminder') {
    const found = findReminder(stringArg('id'));
    if (!found) return '没有找到这条提醒。';
    if (found.kind === 'once') {
      const result = persistScheduledReminders(scheduledReminders.filter(item => item.id !== found.item.id));
      if (result.ok) { lastScheduledReminderCheck = -Infinity; publishScheduledReminderFollowUps(); }
      return result.ok ? `已取消提醒：${found.item.title}` : result.error || '取消提醒失败。';
    }
    const result = persistRecurringReminders(recurringReminders.map(item => item.id === found.item.id ? { ...item, active: false, updatedAt: Date.now() } : item));
    if (result.ok) publishWalkingState();
    return result.ok ? `已取消周期提醒：${found.item.title}` : result.error || '取消提醒失败。';
  }
  if (name === 'snooze_reminder') {
    const found = findReminder(stringArg('id'));
    const minutes = Number(args.minutes);
    if (!found || !Number.isInteger(minutes) || minutes < 1 || minutes > 1440) return '提醒不存在，或延后分钟数无效。';
    const now = Date.now();
    if (found.kind === 'once') {
      const result = persistScheduledReminders(scheduledReminders.map(item => item.id === found.item.id ? { ...item, dueAt: Math.max(item.dueAt, now) + minutes * 60_000, visibleUntil: undefined } : item));
      return result.ok ? `已将「${found.item.title}」延后 ${minutes} 分钟。` : result.error || '延后提醒失败。';
    }
    const result = persistRecurringReminders(recurringReminders.map(item => item.id === found.item.id ? { ...item, snoozedUntil: now + minutes * 60_000, updatedAt: now } : item));
    if (result.ok) publishWalkingState();
    return result.ok ? `已将「${found.item.title}」延后 ${minutes} 分钟。` : result.error || '延后提醒失败。';
  }
  return '不支持的工具。';
}

export function hasPendingRecurringReminder() { return !!pendingRecurringDraft; }
export function hasPendingSpeakingReminder() { return !!pendingSpeakingDraft; }

export function countDueReminders() { return dueScheduledReminders().length + dueRecurringReminders().length; }

export function completeReminderFromChat(userMessage: string) {
  if (!/^(?:我)?(?:已经)?(?:完成了|做完了|搞定了)[。！!\s]*$/.test(userMessage.trim())) return;
  const dueOnce = dueScheduledReminders();
  if (!dueOnce.length || dueRecurringReminders().length) return;
  appendChatMessage({ role: 'user', content: userMessage });
  if (dueOnce.length > 1) return reminderChatReply('有好几条提醒还没确认，点一下对应事项旁边的「完成了」，小新就知道啦。');
  const result = completeScheduledReminder(dueOnce[0].id);
  return result.ok ? reminderChatReply(`记下来啦，「${dueOnce[0].title}」已完成！`) : { ok: false, error: result.error };
}

export function parseReminderTurn(userMessage: string) {
  const now = Date.now();
  const parsedRecurring = parseRecurringReminderInput(userMessage);
  const parsedReminder = parsedRecurring ? null : parseReminderInput(userMessage, now);
  const pendingRecurringTime = pendingRecurringDraft && !parsedReminder ? parseTimeOnly(userMessage) : null;
  const recurringAction = dueRecurringReminders().length ? parseRecurringReminderAction(userMessage) : null;
  const timeReply = /^(?:就|定在|改到)?\s*(?:(?:今天|明天|后天)?\s*(?:凌晨|早上|上午|中午|下午|晚上)?\s*[\d零〇一二两三四五六七八九十]+\s*(?:[点时](?:半|\d{1,2}分?)?|[:：]\d{1,2})|(?:半小时|[\d一二两三四五六七八九十]+\s*(?:分钟|小时))后)[。！!\s]*$/;
  const speakingFollowUp = pendingSpeakingDraft && !parsedRecurring && !pendingRecurringTime && timeReply.test(userMessage)
    ? parseReminderInput(`提醒我${userMessage}`, now, pendingSpeakingDraft.title)
    : null;
  const speakingPlan = /提醒|叫我|通知我|别忘了|记得/.test(userMessage)
    ? inferSpeakingPlan(userMessage, parsedRecurring?.draft.title ?? parsedReminder?.title)
    : undefined;
  if (parsedRecurring && speakingPlan) {
    parsedRecurring.draft.speakingPlan = speakingPlan;
    parsedRecurring.draft.durationMinutes = speakingPlan.minutes;
  }
  return { parsedRecurring, parsedReminder, pendingRecurringTime, recurringAction, speakingPlan, speakingFollowUp };
}

function reminderChatReply(response: string) { return { ok: true, response }; }
function speakingConfirmation(task: Pick<SpeakingGoal, 'title' | 'speakingPlan'>) {
  if (!isSpeakingTask(task)) return '';
  const focus = task.speakingPlan?.focus;
  return `${focus ? `这次重点是${speakingFocusName(focus)}。` : ''}到点可以点「课程推荐」查找在线素材。`;
}
function scheduledReminderConfirmation(reminder: ScheduledReminder) {
  return reminderConfirmation(reminder, speakingConfirmation(reminder) || undefined);
}

export function handleReminderTurn(userMessage: string, turn: ReturnType<typeof parseReminderTurn>) {
  const { parsedRecurring, parsedReminder, pendingRecurringTime, recurringAction, speakingPlan, speakingFollowUp } = turn;
  if (recurringAction) {
    const response = handleRecurringReminderAction(recurringAction);
    return reminderChatReply(response || '小新暂时没有找到正在提醒的任务。');
  }
  if (pendingRecurringDraft && pendingRecurringTime && !parsedRecurring) {
    const draft = { ...pendingRecurringDraft, time: pendingRecurringTime };
    pendingRecurringDraft = null;
    const created = createRecurringReminder(draft);
    if (!created.ok || !('reminder' in created)) return reminderChatReply(created.error || '周期提醒创建失败，请重试。');
    return reminderChatReply(recurringReminderConfirmation(created.reminder) + speakingConfirmation(created.reminder));
  }
  if (speakingPlan && !parsedReminder && !parsedRecurring) {
    pendingSpeakingDraft = { title: '练习英语口语', plan: speakingPlan };
    pendingRecurringDraft = null;
    return reminderChatReply('你想什么时候练口语？告诉小新具体几点，或者说「十分钟后」。');
  }
  if (parsedRecurring) {
    if (parsedRecurring.needsTime) {
      pendingRecurringDraft = parsedRecurring.draft;
      pendingSpeakingDraft = null;
      return reminderChatReply(`小新记住啦：${parsedRecurring.draft.title}需要${parsedRecurring.draft.frequency === 'daily' ? '每天' : parsedRecurring.draft.frequency === 'weekdays' ? '每个工作日' : '每周'}提醒。你希望几点提醒？`);
    }
    const created = createRecurringReminder(parsedRecurring.draft);
    if (!created.ok || !('reminder' in created)) return reminderChatReply(created.error || '周期提醒创建失败，请重试。');
    return reminderChatReply(recurringReminderConfirmation(created.reminder) + speakingConfirmation(created.reminder));
  }
  const scheduled = speakingFollowUp ?? parsedReminder;
  if (scheduled) {
    if (!Number.isFinite(scheduled.dueAt) || scheduled.dueAt <= Date.now()) {
      return reminderChatReply('这个提醒时间已经过了，你想改到几点？');
    }
    const created = createScheduledReminder(scheduled.title, scheduled.dueAt, speakingFollowUp ? pendingSpeakingDraft?.plan : speakingPlan);
    if (!created.ok) return { ok: false, error: created.error || '提醒保存失败，请重试' };
    pendingSpeakingDraft = null;
    const response = scheduledReminderConfirmation(created.reminder);
    return reminderChatReply(response);
  }
}

export function registerReminderIpc() {
  ipcMain.handle('walking:configure', (event, minutes: number) => {
    if (event.sender !== desktopWindows.menu?.webContents) return { ok: false, error: '无效的设置窗口' };
    return configureWalking(breakReminder.enabled, minutes);
  });
  ipcMain.handle('pet:dismissWalkingReminder', (event) => {
    if (event.sender !== desktopWindows.pet?.webContents) return null;
    const now = Date.now();
    if (breakReminder.active) breakReminder.dismiss(now);
    const walkingIds = new Set(dueRecurringReminders(now).filter(shouldWalkForRecurringReminder).map(item => item.id));
    if (walkingIds.size) {
      const paused = recurringReminders.map(item => walkingIds.has(item.id) ? { ...item, walkStopped: true } : item);
      if (!persistRecurringReminders(paused).ok) recurringReminders = paused;
    }
    walker.restart();
    publishWalkingState();
    return walkingState();
  });
  ipcMain.handle('pet:snoozeBreakReminder', (event) => {
    if (event.sender !== desktopWindows.pet?.webContents) return null;
    const now = Date.now();
    if (breakReminder.snooze(now)) {
      if (!dueRecurringReminders(now).some(shouldWalkForRecurringReminder)) walker.restart();
      publishWalkingState();
    }
    return walkingState();
  });
  ipcMain.handle('pet:completeScheduledReminder', (event, id: unknown) => {
    if ((event.sender !== desktopWindows.pet?.webContents && event.sender !== desktopWindows.chat?.webContents) || typeof id !== 'string') {
      return { ok: false, error: '无效的提醒操作。' };
    }
    if (id.startsWith('recurring:')) {
      const now = Date.now();
      const reminder = dueRecurringReminders(now).find(item => recurringOccurrenceId(item) === id);
      return reminder && !finishRecurringReminder(reminder, 'completed', now)
        ? { ok: false, error: '提醒状态保存失败，请重试。' } : { ok: true };
    }
    return completeScheduledReminder(id);
  });
  ipcMain.handle('pet:getWalkingState', (event) => event.sender === desktopWindows.pet?.webContents ? walkingState() : null);
  ipcMain.handle('pet:speaking-practice', (event, key: unknown, action: unknown, answer?: unknown) => {
    const fromPet = event.sender === desktopWindows.pet?.webContents;
    const fromPractice = event.sender === speakingWin?.window.webContents && speakingWin?.key === key;
    if ((!fromPet && !fromPractice) || typeof key !== 'string' || typeof action !== 'string' ||
        !(fromPet ? action === 'recommend' : ['save', 'complete', 'source', 'retry', 'hard', 'start-timer', 'pause-timer'].includes(action))) {
      return { ok: false, error: '无效的口语练习操作。' };
    }
    const now = Date.now();
    const goal = speakingGoals(now).find(item => item.dueAt <= now && speakingKey(item) === key);
    if (!goal) return { ok: false, error: '这次口语练习已结束。' };
    const run = reminderTrace(goal);
    if (action === 'recommend') return (() => Promise.resolve().then(() => openSpeakingPractice(goal) ? { ok: true } : { ok: false, error: '练习窗口未能打开。' }))();
    const feedback: SpeakingFeedback = {};
    if (fromPractice && action === 'complete' && answer && typeof answer === 'object') {
      const { used, otherTitle } = answer as Record<string, unknown>;
      if (used === 'recommended' || used === 'other') feedback.used = used;
      if (used === 'other' && typeof otherTitle === 'string' && otherTitle.trim()) feedback.otherTitle = otherTitle.trim().slice(0, 120);
    }
    const labels: Record<string, string> = { save: '收藏素材', complete: '提交练习结果', source: '打开推荐素材', retry: '用户点击重新搜索',
      hard: '记录难度反馈', 'start-timer': '开始练习计时', 'pause-timer': '暂停练习计时' };
    return (() => Promise.resolve().then(() => handleSpeakingPractice(goal, action, feedback)))();
  });
  ipcMain.on('pet:pointerHeld', (event, held: boolean) => {
    if (event.sender === desktopWindows.pet?.webContents && typeof held === 'boolean') petPointerHeld = held;
  });
  ipcMain.on('pet:walkingReady', (event, ready: boolean) => {
    if (event.sender !== desktopWindows.pet?.webContents || typeof ready !== 'boolean') return;
    walkingReady = ready;
  });
}
