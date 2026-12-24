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
    expect(ConfigSchema.parse({}).better_session_tree).toEqual({ enabled: false, layout: 'inline', maxHeight: 0.4 });
    expect(PartialConfigSchema.parse({}).better_session_tree).toBeUndefined();
  });

  test('accepts enabled inline and overlay layouts', () => {
    expect(ConfigSchema.parse({ better_session_tree: { enabled: true } }).better_session_tree).toEqual({
      enabled: true,
      layout: 'inline',
      maxHeight: 0.4,
    });
    expect(ConfigSchema.parse({ better_session_tree: { enabled: true, layout: 'overlay' } }).better_session_tree).toEqual({
      enabled: true,
      layout: 'overlay',
      maxHeight: 0.4,
    });
  });

  test('rejects an invalid layout in both schemas', () => {
    const config = { better_session_tree: { layout: 'floating' } };
    expect(ConfigSchema.safeParse(config).success).toBe(false);
    expect(PartialConfigSchema.safeParse(config).success).toBe(false);
  });

  test.each([0, -0.1, 1.01, '0.4', Number.NaN])('rejects maxHeight %p in both schemas', maxHeight => {
    const config = { better_session_tree: { maxHeight } };
    expect(ConfigSchema.safeParse(config).success).toBe(false);
    expect(PartialConfigSchema.safeParse(config).success).toBe(false);
  });

  test.each([0.01, 1])('accepts maxHeight %p and leaves partial configs without a default', maxHeight => {
    const config = { better_session_tree: { maxHeight } };
    expect(ConfigSchema.parse(config).better_session_tree.maxHeight).toBe(maxHeight);
    expect(PartialConfigSchema.parse(config).better_session_tree).toEqual({ maxHeight });
    expect(PartialConfigSchema.parse({ better_session_tree: {} }).better_session_tree).toEqual({});
  });

  test('publishes the maxHeight bounds and default in the generated schema', async () => {
    const schema = await Bun.file(join(import.meta.dir, '../../assets/config.schema.json')).json();
    expect(schema.properties.better_session_tree.properties.maxHeight).toEqual({ default: 0.4, type: 'number', exclusiveMinimum: 0, maximum: 1 });
  });

  test.each([
    [{ layout: 'overlay' }, { enabled: true, layout: 'overlay', maxHeight: 0.5 }],
    [{ maxHeight: 0.6 }, { enabled: true, layout: 'inline', maxHeight: 0.6 }],
  ])('merges the trusted project override %j with inherited values', (project, expected) => {
    const cwd = mkdtempSync(join(tmpdir(), 'pi-qol-better-session-tree-'));
    const globalPath = join(cwd, 'global.json');
    const projectPath = join(cwd, 'project.json');
    const findConfig = spyOn(PathUtil, 'findExtensionConfig').mockImplementation(({ type }: { type: 'global' | 'project' }) => ({
      exists: true,
      path: type === 'global' ? globalPath : projectPath,
    }));

    try {
      writeFileSync(globalPath, JSON.stringify({ better_session_tree: { enabled: true, maxHeight: 0.5 } }));
      writeFileSync(projectPath, JSON.stringify({ better_session_tree: project }));
      const loader = new ConfigLoader();
      const ctx = { cwd, isProjectTrusted: () => true } as ExtensionContext;

      expect(loader.initializeConfig(ctx)).toEqual({ success: true });
      expect(loader.getBetterSessionTreeConfig()).toEqual(expected as ReturnType<typeof loader.getBetterSessionTreeConfig>);
    } finally {
      findConfig.mockRestore();
      rmSync(cwd, { recursive: true, force: true });
    }
  });
});
