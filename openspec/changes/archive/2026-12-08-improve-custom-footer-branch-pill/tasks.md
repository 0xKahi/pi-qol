# Tasks

## 1. Config schema

- [x] 1.1 Add `gitBranchBg: ColorHexSchema.optional().default('#444a73')` to `CustomFooterColorsSchema` and `gitBranchBg: ColorHexSchema.optional()` to the partial colors schema in `src/schemas/custom-footer-config.schema.ts`; verify with `bun run type-check`
- [x] 1.2 Add cases to `test/custom-footer/config-schema.test.ts` for omitted (resolves to `#444a73`), valid custom, and invalid `gitBranchBg`; verify `bun test test/custom-footer/config-schema.test.ts` passes
- [x] 1.3 Regenerate `assets/config.schema.json` with `bun run buildSchema` and verify it contains `gitBranchBg`
- [x] 1.4 Document `colors.gitBranchBg` (default `#444a73`) in the README options table and example config, and mention the branch pill in the "Directory line" description; verify by reading the rendered README section

## 2. Branch pill rendering

- [x] 2.1 Add glyph constants (`\uE0B6`, `\uF418`, `\uE0B4`) and a private `renderBranchSegment` in `src/extensions/custom-footer/footer-component.ts` per design.md; use it in both `renderPathLine` paths so the session name stays dim ` • name` after the pill; verify with `bun run type-check`
- [x] 2.2 Update/add tests in `test/custom-footer/footer-component.test.ts`: color enabled -> stripped line `DIR demo \uE0B6\uF418 main\uE0B4 • session-name`, raw output contains default `#444a73` bg (`48;2;68;74;115`) and cap fg (`38;2;68;74;115`); configured `gitBranchBg` overrides it; pill renders without `colors.directory`; no branch -> no glyphs; color disabled -> ` (main)` with no glyphs; verify `bun test test/custom-footer` passes
- [x] 2.3 Update existing expectations that assumed ` (main)` under color-enabled rendering (agent badge and truncation tests) and verify `bun test` passes for the whole suite

## 3. Integration

- [x] 3.1 Run `bun run check` and `bun test`; verify both succeed with no lint or type errors
