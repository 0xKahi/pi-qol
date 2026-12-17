import { describe, expect, mock, test } from 'bun:test';
import { AnimatedIconState } from '../../src/extensions/custom-footer/animated-icon/animated-icon-state';
import { ANIMATED_ICON_NAMES, type AnimatedIconName } from '../../src/extensions/custom-footer/animated-icon/types';

describe('AnimatedIconState', () => {
  test('starts with no icon selected', () => {
    expect(new AnimatedIconState().getIcon()).toBeUndefined();
  });

  test('resolves concrete icons and notifies on every session reset', () => {
    const random = mock(() => 0);
    const state = new AnimatedIconState(random);
    const selections: Array<AnimatedIconName | undefined> = [];
    state.onChange(() => selections.push(state.getIcon()));

    for (const icon of ANIMATED_ICON_NAMES) {
      state.resetSession(icon);
      expect(state.getIcon()).toBe(icon);
    }
    state.resetSession(undefined);
    expect(state.getIcon()).toBeUndefined();
    state.resetSession(undefined);
    expect(selections).toEqual([...ANIMATED_ICON_NAMES, undefined, undefined]);
    expect(random).not.toHaveBeenCalled();
  });

  test('picks each random icon using the injected function and keeps it until the next reset', () => {
    let roll = 0;
    const random = mock(() => roll);
    const state = new AnimatedIconState(random);
    const cases = [
      [0, 'ruby'],
      [0.17, 'emerald'],
      [0.34, 'diamond'],
      [0.4, 'coin'],
      [0.55, 'dehumidifier'],
      [0.72, 'megamind'],
      [0.8, 'pearl'],
      [0.99, 'pmux-bot-type'],
    ] as const;

    for (const [index, [value, icon]] of cases.entries()) {
      roll = value;
      state.resetSession('random');
      expect(state.getIcon()).toBe(icon);
      roll = (roll + 0.5) % 1;
      expect(state.getIcon()).toBe(icon);
      expect(state.getIcon()).toBe(icon);
      expect(random).toHaveBeenCalledTimes(index + 1);
    }
  });

  test('live selections notify only on changes, while session resets always restore configuration', () => {
    const random = mock(() => 0.99);
    const state = new AnimatedIconState(random);
    const changes: Array<AnimatedIconName | undefined> = [];
    state.onChange(() => changes.push(state.getIcon()));

    state.select('ruby');
    state.select('ruby');
    state.select('random');
    state.select('random');
    expect(random).toHaveBeenCalledTimes(2);
    expect(state.getIcon()).toBe('pmux-bot-type');
    state.select(undefined);
    state.select(undefined);
    state.resetSession('ruby');
    state.resetSession('ruby');
    state.select('coin');
    state.resetSession(undefined);
    expect(changes).toEqual(['ruby', 'pmux-bot-type', undefined, 'ruby', 'ruby', 'coin', undefined]);
  });

  test('stops notifying an unsubscribed listener', () => {
    const state = new AnimatedIconState();
    const listener = mock(() => {});
    const unsubscribe = state.onChange(listener);

    state.resetSession('ruby');
    unsubscribe();
    state.resetSession('diamond');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(state.getIcon()).toBe('diamond');
  });
});
