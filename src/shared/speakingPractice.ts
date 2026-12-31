export type SpeakingFocus = 'daily' | 'interview' | 'travel' | 'work' | 'exam' | 'pronunciation';
export type SpeakingLevel = 'easy' | 'standard';

export interface SpeakingPlan {
  focus?: SpeakingFocus;
  level?: SpeakingLevel;
  minutes?: number;
}

export interface SpeakingTimer {
  elapsedMs: number;
  startedAt?: number;
}

export type SpeakingFeedback = { used?: 'recommended' | 'other'; otherTitle?: string };

export interface SpeakingMaterial {
  id: string;
  title: string;
  focus: SpeakingFocus;
  level: SpeakingLevel;
  minutes: number;
  steps: string[];
  url?: string;
  knowledgeId?: string;
  creator?: string;
  durationSeconds?: number;
}

export interface SpeakingCard {
  key: string;
  title: string;
  minutes: number;
  detail: string;
}

export interface SpeakingRecommendation {
  material?: SpeakingMaterial;
  sourceLabel?: string;
  isVideo?: boolean;
  searching: boolean;
  saved: boolean;
}
