# Tasks

## 1. Kitty Image Slot & Cursor Advancement

- [x] 1.1 Update `src/libs/terminal-image/kitty-image-slot.ts` to add a cursor-advancing placement helper (emitting `C=1` + `\x1b[<columns>C` rather than requiring callers to overwrite cells with literal spaces), an inline transition deletion method (`consumePendingDelete()` / `clearInline()`) that returns `deleteKittyImage(id)` once when hiding without calling `terminal.write()`, and native Kitty animation encoding helpers (`a=f` / `a=a` / `a=p`) plus conservative native-animation capability detection (`supportsNativeAnimation()`). Verify with unit tests in `test/terminal-image/kitty-image-slot.test.ts` (`bun test test/terminal-image/kitty-image-slot.test.ts`).

## 2. Animated Icon Timer Gating, Cleanup & Native Animation

- [x] 2.1 Guard `AnimatedIconRenderer.scheduleNextFrame()` in `src/extensions/custom-footer/animated-icon/renderer.ts` on `this.slot.supported()` and visibility so non-Kitty terminals and narrow widths (`width <= 3`) never schedule timers or call `requestRender()`. Verify with unit tests in `test/custom-footer/footer-animated-icon.test.ts` asserting zero scheduled timers and zero `requestRender()` calls when `images !== 'kitty'` or width is `<= 3`.
- [x] 2.2 Unify animated icon cleanup in `src/extensions/custom-footer/animated-icon/renderer.ts` so unsetting `iconState` to `undefined` or hiding on narrow width emits an inline transition deletion inside the rendered line (no synchronous `terminal.write()` inside `render()`), while `dispose()` / `clear()` cleans up on teardown. Verify with unit tests in `test/custom-footer/footer-animated-icon.test.ts`.
- [x] 2.3 Implement Kitty-native animation (`a=f` / `a=a` / `a=p`) in `AnimatedIconRenderer` when `supportsNativeAnimation()` is true (uploading once in fullscreen with height/width reset, replaying cached complete uploads on regular-screen redraws because Pi deletes image data, toggling play/stop with `a=a`, re-uploading on icon change or width/invalidation reset, and emitting zero timer ticks while working) while keeping timer-based stepping as fallback on other Kitty terminals. Verify with unit tests in `test/custom-footer/footer-animated-icon.test.ts` covering both native-animation and timer-fallback paths (`bun test test/custom-footer/footer-animated-icon.test.ts`).

## 3. Footer Width Accounting, Pure `render()`, and Lifecycle Alignment

- [x] 3.1 Update `src/extensions/custom-footer/footer-component.ts` and `src/extensions/custom-footer/token-stats.ts` to use the non-overwriting cursor-advance placement (`\x1b[2C` + single `' '` separator) and measure text before inserting cursor escapes with explicit `ICON_COLUMNS = 2` width accounting for both line 1 (`renderPathLine`) and line 2 (`renderStatsLine`) so truncation and right-alignment remain exact without literal spaces over image cells. Verify with unit tests in `test/custom-footer/footer-component.test.ts` and `test/custom-footer/footer-animated-icon.test.ts`.
- [x] 3.2 Remove synchronous `terminal.write()` calls inside `CustomFooterComponent.render()` / `renderStatsLine()` by emitting `providerIcon`'s inline transition deletion inside the rendered stats line when falling back to text or hiding, and expose a unified `clearImages()` method used by `dispose()`, runtime disable, and `session_shutdown` in `src/extensions/custom-footer/index.ts` (also allowing re-installation after runtime disable). Verify with unit tests in `test/custom-footer/footer-component.test.ts` and `test/custom-footer/registration.test.ts` (`bun test test/custom-footer/`).

## 4. Verification & Live Terminal Validation

- [x] 4.1 Run the full test suite, type-check, and linter (`bun test && bun run type-check && bun run check`) and verify all checks pass with zero errors.
- [ ] 4.2 Perform live terminal verification on Kitty, Ghostty, and a cell-backed Kitty terminal (WezTerm or Orca) to confirm: (a) icons render without cell-overwrite erasure, (b) native animation runs smoothly in Kitty/Ghostty across window resizes without 7–10 fps full-viewport flicker, and (c) non-Kitty/tmux sessions show clean text fallbacks with no ghost images on shutdown or disable.
