import type { KnowledgePage } from '../shared/types';
import type { SpeakingCard, SpeakingFeedback, SpeakingFocus, SpeakingLevel, SpeakingMaterial, SpeakingPlan, SpeakingRecommendation, SpeakingTimer } from '../shared/speakingPractice';
import { numberValue } from './reminderParser';
import { speakingSource } from './speakingLinks';


export interface SpeakingGoal { id: string; title: string; dueAt: number; minutes?: number; speakingPlan?: SpeakingPlan }
interface Session {
  key: string;
  dueAt: number;
  material?: SpeakingMaterial;
  openedAt?: number;
  timer?: SpeakingTimer;
  outcome?: SpeakingFeedback & { at: number; materialId?: string; skipped?: true };
}
export interface SpeakingPracticeState {
  focus?: SpeakingFocus;
  level?: SpeakingLevel;
  sessions: Session[];
  completed: string[];
  hard: string[];
}

const FOCUS_NAMES = { daily: '日常对话', interview: '面试', travel: '旅行', work: '职场沟通', exam: '考试', pronunciation: '发音' };
const IS_SPEAKING = /英语(?:的)?口语|英文口语|口语英语|(?:练(?:习)?|学习?)\s*(?:(?:\d+|[零〇一二两三四五六七八九十]+)\s*(?:分钟|小时)\s*)?口语|(?:雅思|托福|面试|旅游|旅行|商务)口语|spoken english|english speaking/i;

export function isSpeakingReminder(title: string) { return IS_SPEAKING.test(title); }
export function speakingKey(goal: SpeakingGoal) { return `${goal.id}:${goal.dueAt}`; }
function explicitFocus(text: string): SpeakingFocus | undefined {
  if (/面试|job interview/i.test(text)) return 'interview';
  if (/雅思|托福|考试|备考|IELTS|TOEFL/i.test(text)) return 'exam';
  if (/旅行|旅游|出国玩|机场|酒店|travel|airport/i.test(text)) return 'travel';
  if (/开会|会议|跨国|接待客户|客户沟通|商务|职场|汇报|business english|meeting/i.test(text)) return 'work';
  if (/发音|纠音|连读|重音|pronunciation/i.test(text)) return 'pronunciation';
  if (/日常|闲聊|everyday|daily/i.test(text)) return 'daily';
}
export function speakingFocus(text: string): SpeakingFocus { return explicitFocus(text) ?? 'daily'; }
export function speakingFocusName(focus: SpeakingFocus) { return FOCUS_NAMES[focus]; }

export function inferSpeakingPlan(request: string, title = request): SpeakingPlan | undefined {
  if (!isSpeakingReminder(title) && !isSpeakingReminder(request)) return;
  const content = request
    .replace(/(?:\d+|[零〇一二两三四五六七八九十]+)(?:点|时)\s*(?:\d{1,2}|[一二三四五六七八九十]+)\s*分/g, '')
    .replace(/(?:\d+|[零〇一二两三四五六七八九十]+)\s*(?:分钟?|小时)\s*(?:之)?后/g, '');
  const match = /(\d+|[零〇一二两三四五六七八九十]+)\s*(分钟|小时)/.exec(content);
  const minutes = match ? (numberValue(match[1]) ?? 0) * (match[2] === '小时' ? 60 : 1) : 0;
  return {
    focus: explicitFocus(title) ?? explicitFocus(content),
    level: /入门|零基础|初学|初级|简单点|慢速/.test(content) ? 'easy' : undefined,
    minutes: minutes > 0 ? Math.min(1440, minutes) : undefined,
  };
}

function minutesFor(goal: SpeakingGoal) { return Math.max(1, Math.min(1440, goal.speakingPlan?.minutes ?? goal.minutes ?? 8)); }

export function speakingText(material: SpeakingMaterial) {
  return [`${material.title} · ${speakingFocusName(material.focus)} · ${material.level === 'easy' ? '入门' : '基础'} · 约 ${material.minutes} 分钟`,
    ...material.steps.map((step, index) => `${index + 1}. ${step}`), material.url].filter(Boolean).join('\n');
}

export class SpeakingPractice {
  private pending = new Map<string, Promise<void>>();

  constructor(private readonly options: {
    read(): SpeakingPracticeState;
    write(state: SpeakingPracticeState): boolean;
    knowledge(): KnowledgePage[];
    search(focus: SpeakingFocus, level: SpeakingLevel, minutes: number): Promise<SpeakingMaterial[]>;
    goals(now: number): SpeakingGoal[];
    publish(): void;
  }) {}

  private preference(goal: SpeakingGoal) {
    const state = this.options.read();
    const focus = goal.speakingPlan?.focus ?? explicitFocus(goal.title) ?? state.focus ?? 'daily';
    const level = goal.speakingPlan?.level ?? state.level ?? 'standard';
    return { state, focus, level };
  }

  get(goal: SpeakingGoal) { return this.options.read().sessions.find(session => session.key === speakingKey(goal)); }

  recommendation(goal: SpeakingGoal): SpeakingRecommendation {
    const material = this.get(goal)?.material;
    const source = speakingSource(material?.url);
    return {
      material: source ? material : undefined,
      sourceLabel: source?.label,
      isVideo: source?.video,
      searching: this.pending.has(speakingKey(goal)),
      saved: !!source && !!material && this.options.knowledge().some(page => page.speakingMaterial?.id === material.id),
    };
  }

  card(goal: SpeakingGoal): SpeakingCard {
    const { focus } = this.preference(goal);
    return { key: speakingKey(goal), title: goal.title, minutes: minutesFor(goal), detail: speakingFocusName(focus) };
  }

  private put(goal: SpeakingGoal, material?: SpeakingMaterial) {
    const state = this.options.read();
    const key = speakingKey(goal);
    const previous = state.sessions.find(item => item.key === key);
    const session: Session = { ...previous, key, dueAt: goal.dueAt, material, openedAt: undefined };
    const sessions = [...state.sessions.filter(item => item.key !== key), session].slice(-100);
    if (!this.options.write({ ...state, sessions })) return;
    return session;
  }

  ensure(goal: SpeakingGoal) {
    return this.get(goal) ?? this.put(goal);
  }

  async search(goal: SpeakingGoal) {
    const key = speakingKey(goal);
    const pending = this.pending.get(key);
    if (pending) {
      void 0;
      return pending;
    }
    const now = Date.now();
    const session = this.get(goal);
    if (goal.dueAt > now || !this.options.goals(now).some(item => speakingKey(item) === key) || session?.outcome) return;
    if (speakingSource(session?.material?.url)) {
      void 0;
      return;
    }
    const { focus, level } = this.preference(goal);
    const search = Promise.resolve()
      .then(() => Promise.resolve().then(() => this.options.search(focus, level, minutesFor(goal))))
      .then(found => {
        const latest = this.preference(goal);
        if (this.get(goal)?.outcome || latest.focus !== focus || latest.level !== level ||
            !this.options.goals(Date.now()).some(item => speakingKey(item) === key)) {
          void 0;
          return;
        }
        const material = this.choose(found.filter(item => !!speakingSource(item.url)), latest.state, focus);
        if (material) {
          const saved = this.put(goal, material);
          void 0;
        }
      }).catch(error => console.warn('[speaking-practice] 搜索材料失败', error))
      .finally(() => {
        this.pending.delete(key);
        this.options.publish();
      });
    this.pending.set(key, search);
    this.options.publish();
    return search;
  }

  private choose(items: SpeakingMaterial[], state: SpeakingPracticeState, focus: SpeakingFocus) {
    const history = state.sessions.filter(session => session.material?.focus === focus && speakingSource(session.material.url));
    const accepted = history.filter(session => session.outcome?.used === 'recommended')
      .sort((a, b) => b.outcome!.at - a.outcome!.at)[0]?.material;
    const declined = new Set(history.filter(session => session.outcome?.used === 'other').slice(-10).map(session => session.material?.id));
    const score = (item: SpeakingMaterial) => Number(!!accepted?.creator && item.creator === accepted.creator) * 4 +
      Number(item.durationSeconds !== undefined && accepted?.durationSeconds !== undefined &&
        Math.abs(item.durationSeconds - accepted.durationSeconds) <= 90) * 2 - Number(declined.has(item.id)) * 8;
    const ranked = items.filter(item => !state.completed.includes(item.id) && !state.hard.includes(item.id))
      .sort((a, b) => score(b) - score(a));
    const selected = ranked[0];
    return selected;
  }

  private updateSession(goal: SpeakingGoal, update: (session: Session) => Session) {
    const state = this.options.read();
    const session = state.sessions.find(item => item.key === speakingKey(goal));
    if (!session) return;
    const next = update(session);
    if (next === session || this.options.write({ ...state, sessions: state.sessions.map(item => item.key === next.key ? next : item) })) return next;
  }

  opened(goal: SpeakingGoal, now = Date.now()) {
    return this.updateSession(goal, session => session.openedAt ? session : { ...session, openedAt: now });
  }

  setTimer(goal: SpeakingGoal, running: boolean, now = Date.now()) {
    return this.updateSession(goal, session => {
      if (session.outcome || running === (session.timer?.startedAt !== undefined)) return session;
      return { ...session, timer: { elapsedMs: elapsedTime(session.timer, now), ...(running ? { startedAt: now } : {}) } };
    });
  }

  finish(goal: SpeakingGoal, feedback: SpeakingFeedback = {}, now = Date.now(), status: 'completed' | 'skipped' = 'completed') {
    const state = this.options.read();
    const session = state.sessions.find(item => item.key === speakingKey(goal));
    if (!session || session.outcome) return true;
    const materialId = speakingSource(session.material?.url) ? session.material?.id : undefined;
    if (feedback.used === 'recommended' && !materialId) return false;
    const adopted = status === 'completed' && feedback.used === 'recommended' ? materialId : undefined;
    const outcome: Session['outcome'] = status === 'skipped' ? { at: now, skipped: true }
      : { ...feedback, at: now, ...(adopted ? { materialId: adopted } : {}) };
    const next = { ...session, outcome, ...(session.timer ? { timer: { elapsedMs: elapsedTime(session.timer, now) } } : {}) };
    return this.options.write({ ...state, sessions: state.sessions.map(item => item.key === next.key ? next : item),
      completed: adopted ? [...state.completed.filter(id => id !== adopted), adopted].slice(-60) : state.completed });
  }

  markHard(goal: SpeakingGoal) {
    const state = this.options.read();
    const item = this.get(goal);
    if (!item?.material || !speakingSource(item.material.url)) return false;
    const id = item.material.id;
    const recent = [...state.hard.filter(key => key !== id), id].slice(-60);
    return this.options.write({ ...state, hard: recent, level: 'easy',
      sessions: state.sessions.filter(session => session.dueAt <= Date.now()) });
  }

  setFocus(focus: SpeakingFocus, now = Date.now()) {
    const state = this.options.read();
    return this.options.write({ ...state, focus, sessions: state.sessions.filter(session => session.dueAt <= now) });
  }
}

function elapsedTime(timer: SpeakingTimer | undefined, now: number) {
  return (timer?.elapsedMs ?? 0) + (timer?.startedAt === undefined ? 0 : Math.max(0, now - timer.startedAt));
}
