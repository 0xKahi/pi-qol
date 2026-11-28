# Proposal

## Why

The custom footer can show an agent identity badge, but it has no visual cue that Pi is actively working and no way to give the footer a small decorative identity. Terminals Pi already supports (Rex, Kitty, Ghostty, WezTerm) can render inline images via the Kitty graphics protocol, and a sibling plugin (pi-cat-loader) has proven that animated base64 PNG frames render well in Pi's TUI. A small animated gem at the start of the footer gives both a persistent identity marker and a "working" signal at near-zero cost.

## What Changes

- Add an optional `custom_footer.display.animatedIcon` setting accepting `'ruby' | 'emerald' | 'diamond' | 'random'`. When unset, no icon renders and the footer is unchanged.
- Ship three built-in animated icons (ruby, emerald, diamond) as pre-converted base64 PNG frame sets generated from the source GIFs; no runtime image dependencies.
- Render the selected icon as a 2-column x 1-row inline image at the very start of the footer's first line, followed by one space, before the agent badge (if enabled) and directory segment. The icon renders regardless of `display.agentName`.
- Animate the icon only while Pi is working (from agent start until the agent has settled); show the icon's first frame statically while idle.
- `'random'` picks one of the three icons on each session start.
- Render nothing and reserve no columns when the terminal does not support the Kitty graphics protocol (including tmux).
- Update the agent badge requirement so the badge follows the animated icon when one is shown.

## Capabilities

### New Capabilities
- `custom-footer-animated-icon`: Configurable built-in animated icon in the custom footer's first line — configuration, selection (including per-session random), placement/size, working-state animation, terminal-support fallback, and cleanup.

### Modified Capabilities
- `custom-footer-agent-name`: The "First-line agent badge" requirement currently states the badge begins the first line and the directory is the first visible segment when the badge is disabled; both must allow the animated icon to precede them.

## Impact

- `src/schemas/custom-footer-config.schema.ts`: new `display.animatedIcon` field in the full and partial schemas; regenerated `assets/config.schema.json`.
- `src/extensions/custom-footer/`: footer component first-line rendering, new working-state tracking (agent lifecycle events), animated icon rendering/timer/cleanup, new built-in frame modules.
- New one-off conversion script under `scripts/` (dev-only, uses ImageMagick) and source GIFs from `temp/`.
- README `custom_footer` configuration docs.
- No new runtime dependencies; package payload grows by a few KB of base64 frame data.
