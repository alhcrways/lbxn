export type WindowActivity = 'default' | 'document' | 'coding' | 'video';
export type ActivityPose = 'reading' | 'typing' | 'watching' | 'eat';

export interface WindowActivityState {
  enabled: boolean;
  supported: boolean;
  available: boolean;
  activity: WindowActivity;
}

export const ACTIVITY_POSES: Record<Exclude<WindowActivity, 'default'>, ActivityPose> = {
  document: 'reading',
  coding: 'reading',
  video: 'eat',
};

export const ACTIVITY_LABELS: Record<WindowActivity, string> = {
  default: '日常陪伴',
  document: '看书 / 写字',
  coding: '看书 / 写字',
  video: '吃东西',
};
