# Design

## Context

`pi-qol`'s custom footer renders two Kitty graphics surfaces via `KittyImageSlot` (`src/libs/terminal-image/kitty-image-slot.ts`):
1. An optional animated icon on line 1 (`AnimatedIconRenderer` in `src/extensions/custom-footer/animated-icon/renderer.ts`, sourced from 5 pre-baked 36×36 `PNG32` frame sets).
2. A static subscription provider logo on line 2 (`CustomFooterComponent` in `src/extensions/custom-footer/footer-component.ts` + `token-stats.ts`, sourced from 3 pre-baked 36×36 `PNG32` icons).

See `proposal.md` for motivation and observed bugs. The design must work cleanly with both `@earendil-works/pi-tui` renderers:
- **Alt-screen (`tui-alt-screen.js`)**: Re-paints every viewport row (`0..height-1`) and emits `deleteAllKittyPlacements()` whenever any image line changes; only rewrites `a=T` to `a=p` for images registered in `pi-tui`'s internal `kittyImageMetadata`.
- **Main-screen (`tui-main-screen.js`)**: `expandChangedRangeForKittyImages()` expands `lastChanged` down to cover any image row at or below `firstChanged`, so line 1 changing forces deletion and retransmission of line 2's provider logo.

## Goals / Non-Goals

**Goals:**
- Eliminate all timer activity and `requestRender()` calls from `AnimatedIconRenderer` on non-Kitty terminals and when the icon is hidden due to narrow width.
- Prevent rendered icons from being erased on cell-backed Kitty terminals (WezTerm, xterm.js/Orca) while keeping exact 2-column + 1-space layout and truncation.
- Unify image cleanup across both slots and keep `CustomFooterComponent.render()` free of synchronous `terminal.write()` calls outside `pi-tui`'s synchronized output frames.
- Eliminate 7–10 fps full-viewport repaints and redundant line-2 provider logo retransmissions on terminals that support Kitty-native animation, with a clean timer-driven fallback elsewhere.

**Non-Goals:**
- Adding iTerm2 (`encodeITerm2`) or Sixel image protocol support.
- Changing the build-time asset generation scripts (`scripts/build-animated-icons.ts`, `scripts/build-provider-icons.ts`) or runtime decoding of `.gif`/`.png` files.
- Modifying `@earendil-works/pi-tui` itself.

## Decisions

### 1. Advance cursor past image cells without overwriting them with literal spaces
- **Choice**: Keep `moveCursor: false` (`C=1`) on Kitty placements and advance the cursor over the 2 image columns using CSI Cursor Forward (`\x1b[2C`) followed by a single `' '` separator (instead of `'   '` on line 1 and `'  '` + `' '` on line 2). Track the 2 image columns explicitly in footer width calculations (`ICON_COLUMNS = 2`) since `pi-tui`'s `visibleWidth()` strips both APC and CSI sequences.
- **Rationale**: On cell-backed Kitty implementations (WezTerm, xterm.js/Orca), writing literal space glyphs into cells occupied by an image after `C=1` can clear those image cells. `\x1b[2C` moves the cursor past the 2 occupied columns without writing characters into them, and keeping `C=1` avoids terminal-specific discrepancies in `a=T` auto-cursor-advance behavior.
- **Alternatives considered**:
  - *Omit `C=1` (`moveCursor: true`)*: Relies on every terminal advancing the cursor identically for `r=1, c=2` on both `a=T` and `a=p`. Still requires explicit `ICON_COLUMNS = 2` width accounting because `visibleWidth()` strips APC escapes. Can be evaluated during live terminal verification if any target terminal mishandles `\x1b[2C`.
  - *Keep literal spaces*: Breaks cell-backed Kitty terminals.

### 2. Gate animation timer scheduling on Kitty capability and icon visibility
- **Choice**: Guard `AnimatedIconRenderer.scheduleNextFrame()` with `this.slot.supported()` and an explicit visibility flag updated when `renderPathLine` checks `width > 3` (or `prefix(canDisplay)`). When unsupported or hidden, cancel any pending timer and skip scheduling.
- **Rationale**: Completely eliminates wasted 100–150 ms `requestRender()` loops on tmux, iTerm2, Alacritty, VS Code, and ultra-narrow terminals.

### 3. Pure `render()` with inline transition deletions + unified teardown cleanup
- **Choice**:
  - Add a `consumePendingDelete(): string` (or `clearInline(): string`) method on `KittyImageSlot` that returns `deleteKittyImage(this.imageId)` once when transitioning from `placed === true` to hidden inside `render()`, resetting `placed = false`. The caller prepends/embeds that zero-width escape sequence into the rendered line so `pi-tui` emits it **inside** its synchronized output frame (`\x1b[?2026h ... \x1b[?2026l`) and sees `isImageLine(line) === true` for proper diff cleanup.
  - Keep `dispose(write)` on `KittyImageSlot` solely for out-of-band teardown (`CustomFooterComponent.dispose()`, `session_shutdown`, and runtime disable before `setFooter(undefined)`).
  - Expose `clearImages()` on `CustomFooterComponent` so `session_shutdown`, `dispose()`, and runtime disable clean up **both** `animatedIcon` and `providerIcon` uniformly.
  - Allow re-installation if `custom_footer` is disabled and later re-enabled in the same extension instance by resetting `installed = false` on disable (via a callback or state flag).
- **Rationale**: Eliminates out-of-band `terminal.write()` flicker during `render()` while guaranteeing no stale Kitty images survive hide, unset, resize, disable, or shutdown transitions.
- **Alternatives considered**:
  - *Rely solely on `pi-tui` diffing without emitting `deleteKittyImage` on hide*: Works in some alt-screen/main-screen cases, but does not free uploaded image data (`d=I`) and misses `width <= 0` / empty-return transitions.

### 4. Kitty-native animation (`a=f` / `a=a`) with timer-driven fallback
- **Choice**:
  - Detect Kitty-native animation support conservatively (terminals known to implement the Kitty animation protocol: Kitty via `KITTY_WINDOW_ID` / `TERM_PROGRAM=kitty`, and Ghostty via `TERM_PROGRAM=ghostty` / `GHOSTTY_RESOURCES_DIR` / `TERM` containing `ghostty`).
  - **Native animation path**:
    - Upload frame 0 (`a=T,f=100,q=2,C=1,c=2,r=1,i=<id>`), then upload frames `1..N-1` (`a=f,f=100,q=2,i=<id>,z=<delayMs>`), and set frame 0's delay (`a=a,s=1,r=1,z=<delay0>,i=<id>,q=2`).
    - Toggle playback with control-only commands without re-uploading frames or running JS timers:
      - Working: `a=a,s=3,v=1,i=<id>,q=2` (loop continuously in terminal).
      - Idle / settled: `a=a,s=1,c=1,i=<id>,q=2` (stop and return to frame 1).
    - On subsequent `render()` calls while the same icon remains uploaded, emit a lightweight placement-only escape (`a=p,q=2,C=1,c=2,r=1,i=<id>`) instead of re-sending `a=T`, so `pi-tui`'s `deleteAllKittyPlacements()` (which preserves uploaded image data) re-displays the animated image without wiping loaded frames or re-transmitting PNG bytes.
    - When `pi-tui` performs a full Kitty image clear (`a=d,d=A`, e.g., on alt-screen resize when no images were registered in `uploadedKittyImages`), note that native-animated uploads must handle re-upload if terminal dimensions change (track last rendered width/height or re-upload on `invalidate()` / resize).
  - **Timer fallback path** (WezTerm, Warp, Orca, Herdr, Rex, or unknown Kitty-capable terminals):
    - Keep the existing `setTimeout`-based frame stepping (now gated on `supported()` and visibility), using `a=T` per frame.
- **Rationale**: On Kitty and Ghostty (the primary Kitty-protocol terminals), moving animation into the terminal completely eliminates 7–10 fps `tui-alt-screen` full-viewport repaints and `tui-main-screen` line-2 provider logo retransmissions. Conservative terminal detection ensures terminals that support static Kitty images but not `a=f`/`a=a` keep working seamlessly via the timer fallback.
- **Alternatives considered**:
  - *Per-frame `imageId` + `registerKittyImageMetadata`*: Would allow `pi-tui` to rewrite `a=T` to `a=p` on alt-screen, reducing PTY payload size, but would **still** trigger 7–10 fps full-viewport repaints in `tui-alt-screen` and line-2 retransmission in `tui-main-screen` because line 1 still changes on every tick.
  - *Timer-only*: Leaves the 7–10 fps viewport redraw amplification unresolved.

### 5. Installed pi-tui compatibility (supersedes the assumptions above)

- Regular-screen diffs delete previous image data with `d=I` before replaying changed rows. Return a cached complete native upload on regular-screen redraws, not a dangling placement. Keep terminal-side playback and zero frame timers. In fullscreen, reuse placements until width, height, icon, visibility or invalidation resets the upload.
- The installed `visibleWidth()` does not recognize CSI cursor-forward. Measure the text-only layout before inserting the placement and count the two image columns explicitly. Keep the separator outside truncation.

## Risks / Trade-offs

- **[Alt-screen `deleteAllKittyImages()` clears uploaded native-animation frames]** → In `tui-alt-screen.js:1522`, a full redraw when `hadUploadedKittyImages === false` emits `a=d,d=A`, which frees image data for IDs `pi-tui` didn't track. Mitigation: re-upload the native animation frames whenever width changes or `invalidate()` is called (or track whether a full redraw could have cleared uploads), and verify live in Kitty and Ghostty across window resizes.
- **[Terminal-specific quirks with `\x1b[2C` vs. `C=1`]** → Mitigation: verify live on Kitty, Ghostty, WezTerm, and Orca/xterm.js; keep the cursor-advance helper localized to one helper in `src/libs/terminal-image/` so adjusting it is a one-line change.
- **[`pi-tui` `visibleWidth` + right-alignment math]** → Replacing literal spaces with `\x1b[2C` means `visibleWidth(statsLeft)` and `visibleWidth(line)` will no longer count the 2 image columns automatically. Mitigation: centralize width accounting in `renderPathLine` and `renderStatsLine` using an explicit `ICON_COLUMNS = 2` constant, and add unit tests asserting exact visual column width for both lines.
- **[Ghostty / Kitty `a=f` / `a=a` subtle protocol differences]** → Ghostty's Kitty animation support should be verified live alongside Kitty (specifically frame 1 delay via `a=a,r=1,z=...`, `s=3,v=1` looping, and `s=1,c=1` reset). If Ghostty has any quirk, narrow the native-animation allowlist until resolved and let Ghostty fall back to timers.
