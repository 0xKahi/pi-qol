import { expect, test } from 'bun:test';
import { PI_VIM_KEY_EVENT_ID } from '../../src/extensions/better-session-tree/constants';

test('derives the Better Session Tree Vim event id', () => {
  expect(PI_VIM_KEY_EVENT_ID).toBe('pi.vimKeys.event:pi-qol.better_session_tree');
});
