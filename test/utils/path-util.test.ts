import { expect, test } from 'bun:test';
import path from 'node:path';
import { PathUtil } from '../../src/utils/path.util';

test('subscription usage cache dir lives under the extension dir', () => {
  expect(PathUtil.subscriptionUsageCacheDir().endsWith(path.join('extensions', 'pi-qol', 'usage-cache'))).toBe(true);
});
