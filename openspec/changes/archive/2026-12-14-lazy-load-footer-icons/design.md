# Design

## Context

The synchronous footer calls AnimatedIconRenderer.prefix on repaint. Both native Kitty uploads and fallback timer scheduling currently read the eager registry. AnimatedIconState already resolves random once per session.

## Goals / Non-Goals

**Goals:** Keep selection synchronous and separate from frame availability. Make unused frame imports detectable in tests.

**Non-Goals:** Shrinking the installed package, evicting modules, changing animation timing or reducing native upload traffic.

## Decisions

- Replace static frame imports in icons.ts with a typed record of literal dynamic import functions. Keep names in types.ts for configuration and selection. Unlike computed paths, explicit loaders provide compile-time coverage and predictable module resolution. Pi configures jiti with moduleCache: false. Keep a module-local Map keyed by icon name in icons.ts with synchronous lookup of successful frame sets only. Never cache rejections. Inject the loader for controlled tests.
- Start loading in prefix after display checks, not at session start. Keep one request state per renderer selection (unrequested, pending, ready or failed). While unavailable use the existing inline cleanup path. This allows a one-time text shift instead of blocking the footer or leaving a permanent gap on failure.
- Give each selection a unique request identity. Invalidate it on every session reset including same-name resets, clear and dispose. Checking names alone misses late results for the same icon. Handle rejection without a repaint loop; reset failure on the next session. Preserve ready frames across same-name resets and clear/reuse via synchronous cache hits; reset playback and placement state independently. Width changes only hide the icon, not discard its data.
- In footer-component.ts synchronously invalidate pending work on disable before queuing cleanup. Do not write to the terminal during render. Suppress icon render requests while disposed or restoring the default footer. If re-enabled before cleanup, the next eligible prefix can start a fresh request.
- On current success store frames and request one repaint only if still enabled, supported and last measured width exceeds three columns. Do not test visible: inline cleanup clears it while pending. Reset visibility on selection changes and ignore activity callbacks until ready and displayed. Read activity at render time rather than capturing it at load start. Gate fallback scheduling on ready data, including activity callbacks. Preserve native upload invalidation separately from frame availability.

## Risks / Trade-offs

- Host import resolution differs from Bun tests -> verify the published source layout in Pi, in a fresh process without test fixture imports.
- Different random sessions can accumulate cached frame sets for every icon used -> measure unused imports at startup, not constant memory across sessions.

## Migration Plan

Ship registry and renderer together without config migration. Revert both together if host loading fails.
