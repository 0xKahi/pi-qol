# Measurements

## Bytes written

Real `AnimatedIconRenderer` inside pi-tui, stub 100x40 terminal, 20-line body directly above the footer. Timer figures cover one full working cycle. Native upload is the renderer's complete upload escape.

| Icon | Timer, per tick (avg / max) | Native upload | Native, regular screen, per new output line | Fullscreen repaint after a confirmed upload |
| --- | ---: | ---: | ---: | ---: |
| ruby (reference) | 2,134 / 2,373 | 10,392 | 10,498 | 1,488 |
| megamind (reference) | 2,870 / 3,525 | 42,056 | 42,162 | 1,490 |
| earth | 1,463 / 1,537 | 100,228 | 100,333 | 1,488 |
| sun | 1,372 / 1,401 | 93,992 | 94,097 | 1,490 |

- Both planets are within the limits of 2,000 timer bytes per tick and 110,000 native upload bytes.
- After a confirmed fullscreen upload, the working repaint contains a placement (`a=p`) and no frame data.
- Raw PNG data totals 141,407 bytes for the two planets.

## Live playback in Rex

Pi 1.12.0 in a Rex pane, fullscreen mode, with this worktree's extension and a local model streaming one line every 500 ms. Icons were switched with `/pi-qol-footer-icon`, and the terminal output was recorded with timestamps and matched against the packaged frames.

| Icon | Distinct frames sent | Median / p95 frame interval | Order | Frame after settling |
| --- | ---: | ---: | --- | ---: |
| earth | 72 | 101 / 110 ms | sequential, wraps to 0 | 0 |
| sun | 72 | 101 / 103 ms | sequential, wraps to 0 | 0 |

All packaged frames decode with transparent corners and partial-alpha edges (`animated-icon-frames.test.ts`).

## Visual check in Rex

The user looked at earth and sun and confirmed they look correct.

## Checks not done

- **Streaming in Kitty or Ghostty outside fullscreen**: Kitty is not installed. Ghostty is installed but was not tested. The 94 to 100 KB resend per output line there is measured in bytes only.
