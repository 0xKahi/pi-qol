import { describe, expect, test } from 'bun:test';
import { AgentActivityState } from '../../src/extensions/custom-footer/agent-activity-state';

describe('AgentActivityState', () => {
  test('starts idle', () => {
    const state = new AgentActivityState();
    expect(state.isWorking()).toBe(false);
  });

  test('notifies only when working state changes', () => {
    const state = new AgentActivityState();
    const workingStates: boolean[] = [];
    state.onChange(() => workingStates.push(state.isWorking()));

    state.setWorking(false);
    state.setWorking(true);
    expect(state.isWorking()).toBe(true);
    state.setWorking(true);
    state.setWorking(false);
    expect(state.isWorking()).toBe(false);
    state.setWorking(false);

    expect(workingStates).toEqual([true, false]);
  });

  test('stops notifying an unsubscribed listener', () => {
    const state = new AgentActivityState();
    let changes = 0;
    const unsubscribe = state.onChange(() => changes++);

    state.setWorking(true);
    unsubscribe();
    state.setWorking(false);
    state.setWorking(true);
    expect(changes).toBe(1);
  });
});
