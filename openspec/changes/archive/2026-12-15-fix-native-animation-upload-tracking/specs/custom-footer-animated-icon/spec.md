# Spec Delta

## ADDED Requirements

### Requirement: Native fullscreen animation upload reuse

The footer SHALL include a complete native animation upload in the first fullscreen output displaying a ready icon after selection or invalidation. Discarded renders SHALL NOT count as uploads. Once a valid upload is confirmed in displayed output, subsequent repaints SHALL reuse it without transmitting the frames again.

#### Scenario: Measurement output is discarded
- **WHEN** Pi discards one or more renders of a ready icon before displaying the idle fullscreen footer
- **THEN** the displayed output includes all frames and shows the first frame without playback

#### Scenario: Frames become ready on an existing screen
- **WHEN** an icon finishes loading while Pi is working and the first render with frames is discarded
- **THEN** the first displayed footer with the icon includes the complete upload and starts playback

#### Scenario: Playback changes after a confirmed upload
- **WHEN** Pi repaints, starts working and later settles with the same visible icon and valid fullscreen upload
- **THEN** the footer reuses the uploaded image for placement and playback without retransmitting frame data

#### Scenario: Previous upload is no longer valid
- **WHEN** the screen resets, the layout dimensions change, fullscreen is re-entered, the icon changes, a hidden icon returns or the footer invalidates the upload
- **AND** Pi discards a render containing the replacement upload
- **THEN** the next displayed footer showing the icon includes the complete current animation rather than relying on the previous upload

#### Scenario: Playback returns to an earlier state before commit
- **WHEN** Pi invalidates a displayed idle upload, discards a working render and settles before displaying the replacement
- **THEN** the terminal receives a fresh complete upload showing the idle frame even if the previous footer looked identical

#### Scenario: Empty screen after reset
- **WHEN** the first upload after a reset appears in the next displayed fullscreen output
- **THEN** the following unchanged repaint reuses that upload without sending frame data again

#### Scenario: Previous output cannot be inspected
- **WHEN** Pi cannot provide previous fullscreen output to confirm an upload
- **THEN** each eligible render includes the complete animation without scheduling extra repaints

#### Scenario: Native animation resumes after timer-based playback
- **WHEN** the footer switches from native playback to timer-based animation and back
- **THEN** it displays the current animation with a fresh native upload before resuming placement-only reuse

### Requirement: Cleanup during fullscreen animation replacement

The footer SHALL release all superseded animation images even when Pi discards replacement or hide renders. Rendering SHALL keep image cleanup within synchronized output.

#### Scenario: Replacement or hide is measured more than once
- **WHEN** Pi discards cleanup during one or more replacements or while hiding the icon
- **THEN** the displayed output removes all obsolete images without deleting the current visible image

#### Scenario: Teardown before replacement is confirmed
- **WHEN** the footer clears or disposes the icon before replacement cleanup is confirmed
- **THEN** it releases both the active image and any outstanding superseded images
