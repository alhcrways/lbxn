export type PetTimerState = {
  status: 'idle' | 'running' | 'paused';
  elapsedMs: number;
};

/** Stopwatch driven by an injectable monotonic clock. */
export class PetTimer {
  private startedAt: number | null = null;
  private elapsed = 0;
  private status: PetTimerState['status'] = 'idle';

  constructor(private readonly now: () => number) {}

  snapshot(): PetTimerState {
    return {
      status: this.status,
      elapsedMs: this.elapsed + (this.startedAt === null ? 0 : Math.max(0, this.now() - this.startedAt)),
    };
  }

  toggle(): PetTimerState {
    if (this.startedAt !== null) {
      this.elapsed = this.snapshot().elapsedMs;
      this.startedAt = null;
      this.status = 'paused';
    } else {
      this.startedAt = this.now();
      this.status = 'running';
    }
    return this.snapshot();
  }

  reset(): PetTimerState {
    this.startedAt = null;
    this.elapsed = 0;
    this.status = 'idle';
    return this.snapshot();
  }
}

export function formatPetTimer(ms: number): string {
  const seconds = Math.floor(Math.max(0, ms) / 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return `${hours ? pad(hours) + ':' : ''}${pad(minutes)}:${pad(seconds % 60)}`;
}
