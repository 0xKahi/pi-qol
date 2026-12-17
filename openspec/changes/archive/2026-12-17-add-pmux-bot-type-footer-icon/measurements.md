# Footer playback comparison

Used the footer-animated-icon test harness with a fresh controlled registry per icon and mode, a wide fullscreen snapshot, a fake scheduler, and continuous work for 10,800 ms. Counted through the inclusive end tick, displaying each requested frame. On settle, every case requested one repaint and left no scheduled callbacks, so the following 10,800 ms idle interval had zero ticks or periodic renders.

| Icon | Fallback ticks before → after | Native first upload bytes before → after |
| --- | ---: | ---: |
| ruby | 108 → 108 | 10,385 → 10,385 |
| emerald | 108 → 108 | 8,090 → 8,084 |
| diamond | 72 → 72 | 7,504 → 7,504 |
| coin | 108 → 108 | 7,495 → 7,495 |
| dehumidifier | 83 → 83 | 50,582 → 50,600 |
| megamind | 108 → 108 | 42,039 → 42,039 |
| pearl | 108 → 108 | 20,442 → 20,442 |
| pmux-bot-type | — → 120 | — → 20,644 |

Each case loaded once and requested one completion repaint plus one repaint per tick. Native playback had zero ticks. A second committed fullscreen render reused the upload in every case. Regular-screen native redraws can resend it.

Image IDs vary in decimal length. The two existing byte deltas correspond to one digit per ID occurrence (frame count + 2); no existing frame data or upload logic changed. With IDs normalized to ten digits the bot upload is 20,658 bytes. Its generated TypeScript module is 20,529 bytes.
