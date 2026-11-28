# Design

## Context

- The custom footer (`src/extensions/custom-footer/footer-component.ts`) is a `Component` installed via `ctx.ui.setFooter`. It reads all data live on every `render(width)` and requests renders through `tui.requestRender()` from subscriptions (`usageCache`, branch changes, `AgentDisplayState.onChange`).
- `renderPathLine` builds line 1 as `[badge + " "] + directory (branch) • session`, then `truncateToWidth`.
- `@earendil-works/pi-tui` exposes `encodeKitty(base64Png, { columns, rows, imageId, moveCursor })`, `deleteKittyImage(id)`, `allocateImageId()`, and `getCapabilities().images` (`"kitty" | "iterm2" | null`; `null` under tmux/screen). Its renderers treat any line containing a Kitty APC sequence as an image line: they skip the width check, track image IDs, and delete images on changed lines. `visibleWidth` / `truncateToWidth` ignore APC sequences.
- TUI renders are coalesced (≤ 1 per 16 ms); unchanged component output is diffed away, so only changed lines are written.
- pi-cat-loader (`pi-cat-loader/src/cat-loader.ts:273-370`) is a working reference: pre-converted base64 PNG frames, `setInterval` + `requestRender`, `encodeKitty` with `moveCursor: false` and stable image IDs, cleanup in `dispose()`, driven by `agent_start` / `agent_settled`.
- Source GIFs (`temp/`): `ruby.gif` (5 frames, 100 ms, 110x105, partial frames), `emerald.gif` (4 frames, 100 ms, 100x100; pale-green (203,235,179) pixels are the gem's own tip/highlight, backdrop already transparent — see Spike findings), `blue gem.gif` → `diamond` (4 frames, 150 ms, 90x90, partial frames). All GIF87a with background disposal.

## Goals / Non-Goals

**Goals:**
- Zero idle cost: no timers or periodic renders while Pi is idle.
- No runtime dependencies; frames shipped as TypeScript data.
- Keep the footer's line count and existing text layout unchanged apart from the leading icon.

**Non-Goals:**
- User-supplied GIF paths or custom icon sets.
- iTerm2 inline-image support, tmux passthrough, or text/half-block fallbacks.
- Caching footer usage totals or other footer render optimizations.

## Decisions

### D1. Frame assets: pre-converted base64 PNG modules
A dev-only Bun script (`scripts/build-animated-icons.ts`) shells out to ImageMagick (`magick`) to convert source GIFs into `src/extensions/custom-footer/animated-icon/frames/{ruby,emerald,diamond}.ts`, each exporting `{ frames: string[]; delaysMs: number[] }`. Pipeline per GIF: `-coalesce` (flatten partial frames with background disposal) → optional per-icon background colour-key (flood fill with fuzz; unused, see Spike findings) → crop to the union of all frames' opaque bounds, pad to a centered square → resize to 36x36 (2x a typical 18 px cell for HiDPI) → PNG → base64. Delays come from each frame's GIF delay (centiseconds × 10). Source GIFs move to `scripts/animated-icons/` (outside the published `files` list); `temp/` is not kept. Generated modules are committed.
- *Alternatives:* runtime GIF decode (`omggif` + PNG encoder) — adds dependencies and startup work for fixed assets; committing hand-exported PNGs — not reproducible.

### D2. Render via `encodeKitty` directly, Kitty only
Emit `encodeKitty(frame, { columns: 2, rows: 1, imageId, moveCursor: false })` at the start of line 1, followed by two spaces (covering the image columns, since the cursor does not advance) plus one separator space. Single-row height means no cursor-up/save/restore choreography. Truncate the text portion to `width - 3` before prefixing the image so total visible width stays within `width` (the renderer skips width checks on image lines). Render the icon only when `getCapabilities().images === "kitty"`; otherwise emit the unchanged line.
- *Alternatives:* pi-tui `Image` component — PNG-only path needs a transcoder and multi-row layout; iTerm2 — needs cursor-up hacks and is disabled in alt-screen.

### D3. Kitty image IDs
Allocate image IDs per footer component via `allocateImageId()`. Default: one stable ID per icon slot (cat-loader pattern), deleting the previously placed ID when the frame changes. See Open Questions for per-frame IDs.

### D4. Working state from agent lifecycle events
Add a small `AgentActivityState` (same listener pattern as `AgentDisplayState`) owned by `registerCustomFooter`: `agent_start` → working, `agent_settled` → idle, `session_start` / `session_shutdown` → idle. It tracks working/idle only (generic footer state, kept at the custom-footer root) and holds no icon data. `agent_end` is deliberately ignored because it fires between retries/queued runs and is not a final-idle signal. State changes notify the footer, which requests a render.
- *Alternative:* polling `ctx.isIdle()` — requires a timer even when idle.

### D5. Animation timer lifecycle
The footer's icon renderer owns a single `setTimeout` chain that advances the frame index using per-frame delays, started on transition to working and cleared on transition to idle. On idle, the frame index resets to 0 and one render is requested; the unchanged line then produces no further terminal output. Each tick only calls `tui.requestRender()`.
- *Alternative:* fixed-rate `setInterval` — loses diamond's 150 ms timing.

### D6. Random selection per session
Resolve `random` to a concrete icon in the `session_start` handler via a separate `AnimatedIconState` (`animated-icon/animated-icon-state.ts`, also owned by `registerCustomFooter`; per-session icon selection only), so the selection is stable for the session and changes on the next session start.

### D7. Cleanup
`dispose()` clears the timer, unsubscribes from activity state, and writes `deleteKittyImage(id)` for placed IDs. The existing "custom footer disabled at render time" path performs the same cleanup before restoring the default footer. `session_shutdown` sets activity to idle so no timer survives.

## Risks / Trade-offs

- [Rex may render a 1-row Kitty image sharing a line with text differently than expected] → Early spike task renders a static frame in the footer in Rex before building animation.
- [Downscaling 90–110 px art to ~18 px loses detail] → Resize from coalesced full-resolution frames with a quality filter; visually check all three icons in the spike.
- [Emerald background removal may leave a halo] → Tune fuzz in the script; verify visually.
- [Footer render cost grows with session length and now runs at up to ~10 Hz while working] → Acceptable since Pi already renders frequently while streaming; totals caching is a separate follow-up if needed.
- [Overlays cannot draw over image lines on the footer's first row] → Inherent to pi-tui image handling; footer row is rarely overlaid.
- [Image retransmission each frame on the main screen (~<1 KB/frame)] → Negligible; per-frame IDs could reduce it in alt-screen (Open Questions).

## Migration Plan

Additive and opt-in: the new field is optional with no default, so existing configs render identically. Rollback is removing the field from config.

## Spike findings (task 2.1)

Static first frames (2x1, `moveCursor: false`, followed by padding spaces) rendered in Rex before line 1, all three icons side by side and individually:
- Icons sit on the text row with no vertical offset and no overlap with line 2; spacing to the agent badge/directory is even.
- Backgrounds are transparent with no box, halo, or fringe on dark or light backgrounds.
- Ruby and diamond read clearly as gems at 2x1; emerald reads as a diagonal green crystal (least gem-like but recognisable).
- Text after the image (agent badge, directory, branch, session) is not overwritten or clipped.
- Emerald background: the source has no opaque background. About 45% of pixels are already alpha 0 (including far corners); the (203,235,179) colour is the gem's pale tip facet and edge highlight, which touches the canvas corner at (0,0). Colour-keying it would strip the gem's highlights, so no background removal is applied. The build script keeps an optional per-icon `background` colour-key hook.

## Open Questions

- ~~Per-frame stable image IDs vs. one ID per slot.~~ **Resolved: one stable ID per renderer.** pi-tui's main-screen renderer already deletes Kitty IDs on changed lines, and retransmitting under the same ID replaces the image, so per-slot IDs need no extra bookkeeping. Per-frame IDs would only save sub-1 KB retransmissions in alt-screen mode and would require registering image metadata; not worth it.
