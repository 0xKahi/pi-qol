import { describe, expect, spyOn, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ExtensionContext } from '@earendil-works/pi-coding-agent';
import { ConfigLoader } from '../../src/config-loader';
import { ConfigSchema, PartialConfigSchema } from '../../src/schemas/config.schema';
import { PathUtil } from '../../src/utils/path.util';

describe('better-session-tree config schema', () => {
  test('defaults to disabled and inline when omitted', () => {
    expect(ConfigSchema.parse({}).better_session_tree).toEqual({ enabled: false, layout: 'inline' });
    expect(PartialConfigSchema.parse({}).better_session_tree).toBeUndefined();
  });

  test('accepts enabled inline and overlay layouts', () => {
    expect(ConfigSchema.parse({ better_session_tree: { enabled: true } }).better_session_tree).toEqual({ enabled: true, layout: 'inline' });
    expect(ConfigSchema.parse({ better_session_tree: { enabled: true, layout: 'overlay' } }).better_session_tree).toEqual({
      enabled: true,
      layout: 'overlay',
    });
  });

  test('rejects an invalid layout in both schemas', () => {
    const config = { better_session_tree: { layout: 'floating' } };
    expect(ConfigSchema.safeParse(config).success).toBe(false);
    expect(PartialConfigSchema.safeParse(config).success).toBe(false);
  });

  test('merges a trusted project layout override without losing the global enabled setting', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'pi-qol-better-session-tree-'));
    const globalPath = join(cwd, 'global.json');
    const projectPath = join(cwd, 'project.json');
    const findConfig = spyOn(PathUtil, 'findExtensionConfig').mockImplementation(({ type }: { type: 'global' | 'project' }) => ({
      exists: true,
      path: type === 'global' ? globalPath : projectPath,
    }));

    try {
      writeFileSync(globalPath, JSON.stringify({ better_session_tree: { enabled: true } }));
      writeFileSync(projectPath, JSON.stringify({ better_session_tree: { layout: 'overlay' } }));
      const loader = new ConfigLoader();
      const ctx = { cwd, isProjectTrusted: () => true } as ExtensionContext;

      expect(loader.initializeConfig(ctx)).toEqual({ success: true });
      expect(loader.getBetterSessionTreeConfig()).toEqual({ enabled: true, layout: 'overlay' });
    } finally {
      findConfig.mockRestore();
      rmSync(cwd, { recursive: true, force: true });
    }
  });
});
