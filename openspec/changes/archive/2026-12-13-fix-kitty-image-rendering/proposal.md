# Proposal

## Why

A review of `pi-qol`'s Kitty image rendering (the custom footer's animated GIF-derived icons and PNG/SVG-derived subscription provider logos) against `@earendil-works/pi-tui` uncovered both correctness bugs and severe redraw amplification:
1. On non-Kitty terminals (tmux, iTerm2, Alacritty, VS Code), `AnimatedIconRenderer` still schedules a 100–150 ms timer loop calling `requestRender()` while working even though no icon is rendered.
2. Both icon surfaces emit `moveCursor: false` (`C=1`) immediately followed by literal spaces, which overwrites the image's occupied cells on cell-backed Kitty terminals (WezTerm, Orca/xterm.js).
3. Image cleanup is inconsistent between the animated icon and provider icon, and `clearProviderIcon()` writes deletion escapes directly to `terminal.write()` synchronously inside `render()` outside `pi-tui`'s synchronized output frames.
4. On Kitty terminals, timer-driven animation ticks change an image line 7–10 times per second, causing `pi-tui`'s fullscreen renderer to delete all Kitty placements and repaint the entire viewport on every frame, and causing `pi-tui`'s main-screen renderer to delete and retransmit the unchanged static provider logo on line 2 alongside line 1.

## What Changes

- **Gate animation scheduling on Kitty support and visibility**: Prevent `AnimatedIconRenderer` from scheduling timers or requesting renders when Kitty graphics are unsupported or the icon cannot be shown (e.g., narrow terminal width).
- **Eliminate cell-overwrite spacing on Kitty placements**: Stop writing literal spaces over the two image cells after `C=1` so cell-backed Kitty implementations (WezTerm, Orca/xterm.js) preserve rendered icons while keeping exact column alignment and truncation math.
- **Unify and purify image slot lifecycle**: Align cleanup across both `AnimatedIconRenderer` and the provider icon slot across all hide/reset/disable/dispose/shutdown transitions, and eliminate synchronous `terminal.write()` side effects inside `CustomFooterComponent.render()`.
- **Reduce animation-driven full-viewport repaints and redundant retransmissions**: Support Kitty-native animation (`a=f` / `a=a`) where supported so animation runs inside the terminal without 7–10 fps `pi-tui` viewport repaints or line-2 provider-icon retransmission, with a clean timer-driven fallback (and per-frame / placement caching where compatible with `pi-tui`) for terminals without native Kitty animation.
- **Fix one-way runtime disable** (minor): Ensure re-enabling `custom_footer` or cleaning up on disable leaves no dangling state.

## Capabilities

### New Capabilities

### Modified Capabilities
- `custom-footer-animated-icon`: Gate animation timers on Kitty support and visibility; prevent cell-overwrite spacing after image placement; unify cleanup across hide/reset/shutdown transitions without impure writes during `render()`; support low-redraw animation (Kitty-native animation with timer fallback).
- `custom-footer-provider-icon`: Prevent cell-overwrite spacing after image placement; remove synchronous direct terminal writes during `render()` while preserving cleanup guarantees; avoid unnecessary retransmission during animated-icon ticks.

## Impact

- **Affected code**:
  - `src/libs/terminal-image/kitty-image-slot.ts` (and `index.ts`)
  - `src/extensions/custom-footer/animated-icon/renderer.ts`
  - `src/extensions/custom-footer/footer-component.ts`
  - `src/extensions/custom-footer/token-stats.ts`
  - `src/extensions/custom-footer/index.ts`
- **Tests**:
  - `test/terminal-image/kitty-image-slot.test.ts`
  - `test/custom-footer/footer-animated-icon.test.ts`
  - `test/custom-footer/footer-component.test.ts`
- **Dependencies**: Uses existing `@earendil-works/pi-tui` primitives; no new external dependencies. Build-time asset generation scripts (`scripts/build-animated-icons.ts`, `scripts/build-provider-icons.ts`) remain unchanged.
