# src/libs/terminal-image/

## Responsibility

Shared Kitty graphics placement and cleanup, exported through `index.ts`.

- `kitty-image-slot.ts`: Allocates one pi-tui image ID per slot, checks Kitty support, and memoizes placement escapes by image data and cell dimensions.

## Flow

Consumers check support, then render the placement escape and reserve their own cells. Disposing a used slot writes its delete escape once; the slot can be placed again with the same ID.
