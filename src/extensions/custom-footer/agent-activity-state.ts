export type AgentActivity = 'idle' | 'working';

/** Tracks whether Pi is working or idle. */
export class AgentActivityState {
  private activity: AgentActivity = 'idle';
  private readonly listeners = new Set<() => void>();

  isWorking(): boolean {
    return this.activity === 'working';
  }

  /** Sets working/idle; notifies listeners only when the state changes. */
  setWorking(working: boolean): void {
    const next: AgentActivity = working ? 'working' : 'idle';
    if (next === this.activity) return;
    this.activity = next;
    this.notify();
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    for (const listener of this.listeners) listener();
  }
}
