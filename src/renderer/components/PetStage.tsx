// 桌面陪伴主界面：桌宠舞台
// 职责：点击/拖拽手势识别、形象与气泡展示、情绪指示、场景背景、右键菜单、聊天输入
import { useRef, useCallback, useEffect, useState } from 'react';
import type { Emotion, SceneId, CostumeId, AccessoryId, PoseAsset, ScheduledReminderItem } from '../../shared/types';

import type { SpeakingCard } from '../../shared/speakingPractice';
import { formatPetTimer, type PetTimerState } from '../../shared/petTimer';

import Character, { type Pose } from './Character';
import styles from './PetStage.module.css';
import { hitsCharacter } from '../data/characterHitTest';

export type Gesture = 'click' | 'dblclick' | 'drag-fall' | 'drag-move';

export interface Bubble {
  text: string;
  kind: 'speech' | 'angry';
}

export type PetTimerSample = PetTimerState & { sampledAt: number };

interface Props {
  pose: Pose;
  poseRun?: number;
  bubble: Bubble | null;
  breakReminderActive?: boolean;
  onSnoozeBreakReminder?: () => void;
  scheduledReminders?: ScheduledReminderItem[];
  
  
  speakingCards?: SpeakingCard[];
  onRecommendSpeakingCourse: (key: string) => void;
  onCompleteScheduledReminder: (id: string) => void;
  
  
  emotion: Emotion;
  scene: SceneId;
  costume: CostumeId;
  accessory: AccessoryId;
  /** 当前姿态的形象资源（App 层查 CostumeAssets.poses / idleAnim 计算后传入） */
  poseAsset?: PoseAsset;
  onGesture: (g: Gesture) => void;
  onDragPose: (dragging: boolean) => void;
  onNavigate: (page: 'growth' | 'diary') => void;
  /** 聊天输入框是否展开（由 App.tsx 控制，右键菜单也能触发） */
  chatOpen: boolean;
  petTimer?: PetTimerSample;
}

const POSE_ANIM: Partial<Record<Pose, string>> = {
  happy: styles.animBounce,
  dance: styles.animDance,
  fall: styles.animFall,
  angry: styles.animShake,
  eat: styles.animChew,
};

export default function PetStage({
  pose,
  poseRun = 0,
  bubble,
  breakReminderActive = false,
  onSnoozeBreakReminder,
  scheduledReminders = [],
  speakingCards = [],
  onRecommendSpeakingCourse,
  onCompleteScheduledReminder,
  emotion,
  scene,
  costume,
  accessory,
  poseAsset,
  onGesture,
  onDragPose,
  onNavigate,
  chatOpen,
  petTimer,
}: Props) {
  const [friendUnread, setFriendUnread] = useState(0);
  useEffect(() => {
    let active = true, received = false;
    const off = window.petAPI.onFriendsUnread(count => { received = true; setFriendUnread(count); });
    void window.petAPI.friendsUnread().then(count => { if (active && !received) setFriendUnread(count); });
    return () => { active = false; off(); };
  }, []);
  /** 阻止事件冒泡到 stage 的拖拽逻辑 */
  const stopStage = useCallback((e: React.PointerEvent) => {
    e.stopPropagation();
  }, []);

  const stageRef = useRef<HTMLDivElement>(null);
  const characterRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    /** 按下时鼠标在窗口内的位置（用于区分点击与拖动） */
    grabClient: { x: number; y: number };
    moved: boolean;
    downT: number;
  } | null>(null);
  /** 主进程拖拽是否处于活跃状态（自愈判定用） */
  const dragActiveRef = useRef(false);
  /** 上一次轻点（未拖动）的时间戳，用于双击判定 */
  const lastTapRef = useRef<number>(0);

  /** 结束主进程拖拽（不触发任何手势反应，用于异常清理） */
  const abortDrag = useCallback(() => {
    dragRef.current = null;
    window.petAPI.setPetPointerHeld(false);
    if (!dragActiveRef.current) return;
    dragActiveRef.current = false;
    onDragPose(false);
    void window.petAPI.dragEnd();
  }, [onDragPose]);

  /**
   * 窗口移动完全由主进程接管（轮询系统光标坐标）：
   * 渲染进程只负责判定"这是点击还是拖动"以及通知主进程开始/结束拖拽。
   * 光标坐标与窗口定位同处一个坐标系，不受 DPI 缩放和窗口伸缩影响。
   */
  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      if (!characterRef.current || !hitsCharacter(characterRef.current, e.clientX, e.clientY)) return;
      // 上一次拖拽若未正常结束（pointerup 丢失），先终结它，
      // 否则主进程会残留一个永久跟随鼠标的拖拽循环
      abortDrag();
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      window.petAPI.setPetPointerHeld(true);
      dragRef.current = {
        grabClient: { x: e.clientX, y: e.clientY },
        moved: false,
        downT: performance.now(),
      };
    },
    [abortDrag],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const dx = e.clientX - d.grabClient.x;
      const dy = e.clientY - d.grabClient.y;
      if (!d.moved && Math.abs(dx) + Math.abs(dy) > 4) {
        d.moved = true;
        dragActiveRef.current = true;
        onDragPose(true);
        void window.petAPI.dragStart();
      }
    },
    [onDragPose],
  );

  const onPointerUp = useCallback(() => {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d) return;
    window.petAPI.setPetPointerHeld(false);
    // 位移极小且时间短 → 视为轻点，进一步判定单击 / 双击
    if (!d.moved) {
      if (performance.now() - d.downT >= 500) return;
      const now = performance.now();
      if (now - lastTapRef.current < 400) {
        // 双击 → 触发开心反应
        lastTapRef.current = 0;
        onGesture('dblclick');
      } else {
        // 单击：仅记录，等待第二次点击；单击不再触发任何反应
        lastTapRef.current = now;
      }
      return;
    }
    dragActiveRef.current = false;
    onDragPose(false);
    // 拖拽（含甩飞）不再触发任何手势反应，桌宠留在新位置保持 idle
    void window.petAPI.dragEnd();
  }, [onDragPose, onGesture]);

  /**
   * 拖拽自愈：快速拖动时窗口轮询（10ms）会短暂落后于光标，
   * 若松手瞬间光标恰好在窗口边界外，pointerup 会被系统派发给桌面，
   * 渲染进程就永远收不到松手事件 → 主进程拖拽循环卡死，
   * 表现为"桌宠一直自主跟着鼠标跑、窗口尺寸被冻结、右键菜单不可见"。
   * 兜底：一旦收到「没有任何按键按下」的鼠标移动，说明拖拽早已结束，立即终结。
   * （卡死时窗口紧贴光标，鼠标一动就会命中此监听，几乎无感恢复）
   */
  useEffect(() => {
    const heal = (e: PointerEvent) => {
      if (dragActiveRef.current && e.buttons === 0) abortDrag();
    };
    const onBlur = () => abortDrag();
    document.addEventListener('pointermove', heal, true);
    window.addEventListener('blur', onBlur);
    return () => {
      document.removeEventListener('pointermove', heal, true);
      window.removeEventListener('blur', onBlur);
    };
  }, [abortDrag]);

  useEffect(() => {
    let lastIgnore: boolean | undefined;
    let chatVisible = false;
    const off = window.petAPI.onCursorPosition(({ x, y }) => {
      const character = !!characterRef.current && hitsCharacter(characterRef.current, x, y);
      const body = characterRef.current?.getBoundingClientRect();
      const nearby = !!body && x >= body.left - 20 && x <= body.right + 38 && y >= body.top - 20 && y <= body.bottom + 20;
      // Proximity uses the stable character frame, so transparent padding and
      // changing animation frames do not hide the route to the chat button.
      // Native click-through below still uses actual painted pixels.
      chatVisible = !dragRef.current && (nearby || character);
      if (stageRef.current) stageRef.current.dataset.characterHover = String(chatVisible);
      const element = document.elementFromPoint(x, y);
      const control = element?.closest('button, a, input, textarea, select, [role="button"], [data-pet-interactive]');
      // 按下到松手期间保留捕获，不能因拖到人物轮廓外而中断。
      const ignore = !dragRef.current && !control && !character;
      if (ignore !== lastIgnore) {
        lastIgnore = ignore;
        window.petAPI.setTransparentPassthrough(ignore);
      }
    });
    return () => { off(); window.petAPI.setTransparentPassthrough(false); };
  }, []);

  const poseAnim = POSE_ANIM[pose] ?? '';

  return (
    <div
      className={`${styles.stage} ${sceneClass(scene)}`}
      ref={stageRef}
      data-pet-stage
      data-timer-active={!!petTimer && petTimer.status !== 'idle'}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onLostPointerCapture={onPointerUp}
      onContextMenu={(e) => {
        e.preventDefault();
        void window.petAPI.openMenu();
      }}
    >
      {/* 场景装饰层 */}
      {scene === 'supermanBase' && (
        <>
          <div className={styles.radar} />
          <div className={styles.radarGrid} />
        </>
      )}
      {scene === 'kasukabeGuard' && (
        <div className={styles.flag}>
          <div className={styles.flagCloth} />
          <div className={styles.flagPole} />
        </div>
      )}
      {scene === 'noharaLiving' && (
        <div className={styles.sofa}>
          <div className={styles.sofaBack} />
          <div className={styles.sofaSeat} />
          <div className={styles.sofaArmL} />
          <div className={styles.sofaArmR} />
        </div>
      )}

      {/* 聊天回复固定在侧边输入条上方，允许滚动与选中文字。 */}
      {bubble && !chatOpen && (
        <div
          data-pet-interactive
          className={`${styles.bubble} ${bubble.kind === 'angry' ? styles.bubbleAngry : ''}`}
        >
          {bubble.text}
        </div>
      )}

      {breakReminderActive && (
        <div className={styles.breakReminder} role="status" data-break-reminder data-pet-interactive
          title="双击小新结束本次提醒" onPointerDown={stopStage}>
          <span>放松一下眼睛～</span>
          {onSnoozeBreakReminder && <button type="button" title="再使用 10 分钟后提醒"
            onPointerDown={event => {
              event.stopPropagation();
              event.currentTarget.setPointerCapture(event.pointerId);
              window.petAPI.setPetPointerHeld(true);
            }}
            onPointerUp={event => { event.stopPropagation(); window.petAPI.setPetPointerHeld(false); }}
            onLostPointerCapture={() => window.petAPI.setPetPointerHeld(false)}
            onClick={onSnoozeBreakReminder}>稍后</button>}
        </div>
      )}

      

      {/* 聊天图标（收起态） */}
      
      {friendUnread > 0 && (
        <button className={styles.friendMail} onPointerDown={stopStage} onClick={() => { void window.petAPI.openFriends(); }} title="朋友来信啦" aria-label={`${friendUnread} 条好友消息或申请，打开好友信箱`}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M3 6h18v14H3zM3 6l9 7 9-7" /></svg>
          <span>{friendUnread > 99 ? '99+' : friendUnread}</span>
        </button>
      )}
      {/* 桌宠本体（拖拽热区） */}
      {petTimer && petTimer.status !== 'idle' && <PetTimerDisplay state={petTimer} />}
      <div className={styles.petAnchor}>
        <div ref={characterRef} data-pet-character data-pose={pose} className={`${styles.petWrap} ${poseAnim}`}>
          <Character key={`${pose}-${poseRun}`} pose={pose} costume={costume} accessory={accessory} poseAsset={poseAsset} />
        </div>
      </div>
    </div>
  );
}



function PetTimerDisplay({ state }: { state: PetTimerSample }) {
  const currentElapsed = () => state.elapsedMs + (state.status === 'running' ? Math.max(0, performance.now() - state.sampledAt) : 0);
  const [elapsed, setElapsed] = useState(currentElapsed);
  useEffect(() => {
    setElapsed(currentElapsed());
    if (state.status !== 'running') return;
    const interval = window.setInterval(() => setElapsed(currentElapsed()), 200);
    return () => window.clearInterval(interval);
  }, [state]);
  const paused = state.status === 'paused';
  const toggleLabel = paused ? '继续计时' : '暂停计时';
  return (
    <div className={styles.petTimer} role="group" aria-label="计时控制">
      <span className={styles.timerReadout} role="timer" aria-label={paused ? '计时已暂停' : '正在计时'}>
        <span>{formatPetTimer(elapsed)}</span>{paused && <small>已暂停</small>}
      </span>
      <span className={styles.timerActions}>
        <button type="button" className={styles.timerButton} aria-label={toggleLabel} title={toggleLabel}
          onPointerDown={event => event.stopPropagation()}
          onClick={() => { void window.petAPI.togglePetTimer().catch(() => {}); }}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            {paused ? <path d="M9 5l11 7-11 7z" fill="currentColor" stroke="none" />
              : <path d="M9 5v14m6-14v14" strokeWidth="2.8" />}
          </svg>
        </button>
        <button type="button" className={styles.timerButton} aria-label="重置计时器" title="重置计时器"
          onPointerDown={event => event.stopPropagation()}
          onClick={() => { void window.petAPI.resetPetTimer().catch(() => {}); }}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5v6h6M5 10a8 8 0 1 1 1 8" /></svg>
        </button>
      </span>
    </div>
  );
}

function sceneClass(scene: SceneId): string {
  switch (scene) {
    case 'supermanBase':
      return styles.sceneSuperman;
    case 'kasukabeGuard':
      return styles.sceneGuard;
    case 'noharaLiving':
      return styles.sceneLiving;
    default:
      return '';
  }
}
