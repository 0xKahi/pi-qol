# Spec Delta

## ADDED Requirements

### Requirement: On-demand frame loading
The extension SHALL defer animated frame loading until the enabled footer can show a selected icon. It SHALL request only that icon's frames and reuse the pending request or ready data across repaints.

#### Scenario: No eligible display
- **WHEN** the extension starts and the footer is disabled, no icon is configured, Kitty graphics are unsupported, or the footer is too narrow
- **THEN** no animated frame data is loaded

#### Scenario: Random selection becomes visible
- **WHEN** a narrow footer widens enough to show the session's random selection
- **THEN** only the selected icon's frames are requested
- **AND** repeated renders do not start additional requests

#### Scenario: Previously loaded icon
- **WHEN** a new session selects a successfully loaded icon in the same extension instance
- **THEN** its first eligible render uses the cached frames without reloading or displaying a temporary gap

### Requirement: Nonblocking frame availability
Until frames are ready, the footer SHALL render without an icon, placeholder, reserved columns or animation timer. Only a current, displayable selection SHALL trigger a repaint on successful completion.

#### Scenario: First render before frames are available
- **WHEN** an idle session starts with an uncached icon
- **THEN** the footer displays its text immediately and shows frame zero on the first eligible repaint after loading

#### Scenario: Loading finishes
- **WHEN** the current displayable selection finishes loading
- **THEN** the footer requests a repaint and displays frame zero if idle or starts playback if working

#### Scenario: Obsolete completion
- **WHEN** loading finishes after a session reset, selection change, footer disable or disposal
- **THEN** the obsolete result neither requests a repaint nor starts playback or places an image

#### Scenario: Disable before deferred cleanup
- **WHEN** a pending request completes after the footer detects disablement but before deferred teardown runs
- **THEN** it triggers no icon repaint, placement or animation timer

#### Scenario: Width shrinks during loading
- **WHEN** frames become available while the footer is too narrow
- **THEN** no repaint or timer is triggered by completion
- **AND** the icon appears on the next eligible render

#### Scenario: Load failure
- **WHEN** the selected frames fail to load
- **THEN** the footer remains usable without the icon and does not retry on each repaint
- **AND** a new session can request the same icon again
