# Custom Footer Animated Icon Specification

## Purpose

Define the optional built-in animated icon shown at the start of the custom footer's first line, which provides a persistent visual identity and animates only while Pi is working.

## Requirements

### Requirement: Animated-icon configuration
The custom footer SHALL support an optional `display.animatedIcon` setting that accepts exactly `"ruby"`, `"emerald"`, `"diamond"`, `"megamind"`, `"pearl"`, `"earth"`, `"sun"`, or `"random"`. The setting SHALL have no default value. Any other value SHALL fail configuration validation.

#### Scenario: Animated icon is not configured
- **WHEN** custom-footer configuration omits `display.animatedIcon` and no session override is active
- **THEN** no animated icon is rendered
- **AND** the first footer line is identical to the output without this feature

#### Scenario: Animated icon is configured with a supported value
- **WHEN** `display.animatedIcon` is `"ruby"`, `"emerald"`, `"diamond"`, `"megamind"`, `"pearl"`, `"earth"`, `"sun"`, or `"random"`
- **THEN** configuration validation succeeds

#### Scenario: Animated icon is configured with an unsupported value
- **WHEN** `display.animatedIcon` is any other value, such as `"sapphire"`
- **THEN** configuration validation fails

#### Scenario: Removed icon name is configured
- **WHEN** `display.animatedIcon` is `"coin"`, `"dehumidifier"`, or `"pmux-bot-type"`
- **THEN** configuration validation fails without substituting another icon

### Requirement: Packaged icon frames
The extension SHALL ship built-in animated frame sets for `ruby`, `emerald`, `diamond`, `megamind`, `pearl`, `earth`, and `sun` with the package. Rendering an icon SHALL NOT require reading image files from disk, network access, or runtime image-decoding dependencies.

#### Scenario: Icon renders from packaged data
- **WHEN** an animated icon is configured and the extension is installed from its published payload
- **THEN** the icon frames are available without any additional files or dependencies

#### Scenario: Planet icon renders from packaged data
- **WHEN** `display.animatedIcon` is `"earth"` or `"sun"` and the extension is installed from its published payload
- **THEN** that planet's frames are available without any additional files or dependencies
- **AND** the planet renders with the same placement, size, animation, and fallback behaviour as the other built-in icons

### Requirement: Configured icon selection
A configured `ruby`, `emerald`, `diamond`, `megamind`, `pearl`, `earth`, or `sun` value SHALL select that icon. A configured `random` value SHALL select one of the built-in icons on each session start and keep that selection until a valid override or the next session start.

#### Scenario: Specific icon is configured
- **WHEN** `display.animatedIcon` is `"emerald"`
- **THEN** the footer renders the emerald icon

#### Scenario: Planet icon is configured
- **WHEN** `display.animatedIcon` is `"earth"`
- **THEN** the footer renders the earth icon

#### Scenario: Random icon within one session
- **WHEN** `display.animatedIcon` is `"random"` and the footer renders multiple times within one session without an override
- **THEN** every render uses the same icon selected at session start

#### Scenario: Random icon on a new session
- **WHEN** `display.animatedIcon` is `"random"` and a new session starts
- **THEN** a new icon is selected from ruby, emerald, diamond, megamind, pearl, earth, and sun

#### Scenario: Megamind is configured
- **WHEN** `display.animatedIcon` is `"megamind"` and the footer can display the icon
- **THEN** the installed package renders Megamind without requiring the source GIF

### Requirement: Icon placement and size
When an icon is shown, the custom footer SHALL render it as an inline image occupying exactly two terminal columns and one row at the start of the first footer line, followed by one unstyled space and then the remaining first-line content. The footer SHALL advance the cursor past the two image columns without overwriting those cells with literal space characters. The icon SHALL render whether or not `display.agentName` is enabled and SHALL NOT add footer rows.

#### Scenario: Icon with agent badge
- **WHEN** an animated icon is shown and `display.agentName` is `true`
- **THEN** the first line shows the icon, one space, the agent badge, one space, and the directory segment in that order

#### Scenario: Icon without agent badge
- **WHEN** an animated icon is shown and `display.agentName` is `false`
- **THEN** the first line shows the icon, one space, and then the directory segment

#### Scenario: Footer height is unchanged
- **WHEN** an animated icon is shown
- **THEN** the footer has the same number of lines as it would without the icon

#### Scenario: Cell-backed Kitty terminals preserve the icon
- **WHEN** an animated icon is rendered on a cell-backed Kitty terminal (such as WezTerm or xterm.js)
- **THEN** the rendered line does not overwrite the icon's two occupied cells with literal spaces after placing the image

### Requirement: First-line width with icon
When an icon is shown, the first footer line's text content SHALL be truncated so that the icon's two columns, its separator space, and the text together fit within the available width.

#### Scenario: Narrow terminal
- **WHEN** an animated icon is shown and the first-line text would exceed the width remaining after the icon and separator
- **THEN** the text is truncated with the footer's existing ellipsis
- **AND** the total rendered width does not exceed the available width

### Requirement: Working-state animation
The icon SHALL cycle through its frames, using each frame's source timing, only while Pi is working: from the start of an agent run until Pi has fully settled. While Pi is idle, the icon SHALL show its first frame without animating and SHALL NOT trigger periodic footer re-renders. When the terminal supports Kitty-native animation, animation SHALL run without triggering periodic full-viewport footer re-renders on every frame; otherwise, timer-based frame stepping SHALL be used as a fallback.

#### Scenario: Agent run starts
- **WHEN** an agent run starts on a Kitty-capable terminal
- **THEN** the icon begins cycling through its frames

#### Scenario: Intermediate run end with more work pending
- **WHEN** an agent run ends but Pi continues with a retry, queued message, or continuation before settling
- **THEN** the icon keeps animating without stopping

#### Scenario: Agent settles
- **WHEN** Pi has fully settled after a run, including after an aborted run
- **THEN** the icon stops animating and shows its first frame

#### Scenario: Idle session
- **WHEN** Pi is idle with an icon configured
- **THEN** the icon does not cause any periodic re-rendering

#### Scenario: Session start
- **WHEN** a session starts
- **THEN** the icon is in the idle state showing its first frame

#### Scenario: Working while icon cannot be displayed
- **WHEN** an agent run is working but the terminal width is too narrow to display the icon
- **THEN** no periodic animation timer triggers footer re-renders while the icon remains hidden

### Requirement: Terminal image support fallback
The icon SHALL render only when the terminal supports the Kitty graphics protocol. Otherwise, including inside tmux, the footer SHALL render no icon, no placeholder text, no reserved columns, and SHALL NOT schedule animation timers or periodic footer re-renders.

#### Scenario: Terminal without Kitty graphics support
- **WHEN** an animated icon is configured and the terminal does not support the Kitty graphics protocol
- **THEN** the first footer line is identical to the output without an icon configured

#### Scenario: Working on a terminal without Kitty graphics support
- **WHEN** an animated icon is configured, the terminal does not support the Kitty graphics protocol, and an agent run is working
- **THEN** no animation timer is scheduled and no periodic footer re-renders are requested

### Requirement: Icon resource cleanup
The extension SHALL stop any animation timer and remove the icon images it placed in the terminal when the footer is disposed, when the session shuts down, when the custom footer disables itself, when the configured icon is cleared, or when the icon is hidden due to insufficient width. Rendering the footer SHALL NOT write image deletion escapes directly to the terminal outside Pi's synchronized render output.

#### Scenario: Custom footer is disabled at runtime
- **WHEN** the custom footer is disabled while an icon is shown
- **THEN** the animation stops and the icon image no longer appears in the terminal

#### Scenario: Session shuts down while working
- **WHEN** the session shuts down while the icon is animating
- **THEN** no animation timer remains active
- **AND** any placed icon image is removed

#### Scenario: Configured icon is unset on a new session
- **WHEN** an icon was shown and a new session starts with `display.animatedIcon` unset
- **THEN** any active animation timer stops and the previously placed icon image is removed

#### Scenario: Narrow terminal hides the animated icon
- **WHEN** an icon was shown and the terminal width shrinks so the icon is no longer rendered
- **THEN** the previously placed icon image is removed without writing synchronously to the terminal outside a synchronized render frame

### Requirement: Megamind playback
When visible, Megamind SHALL show a stationary front-facing smile while idle and loop one full rotation through 15 distinct frames at 100 ms per frame while Pi is working.

#### Scenario: Continuous rotation
- **WHEN** Pi keeps working with Megamind visible for multiple cycles
- **THEN** each rotation takes 1.5 seconds and transitions directly from the last distinct pose to the first without an extra hold

#### Scenario: Return to idle
- **WHEN** Pi settles mid-rotation
- **THEN** Megamind stops and returns to the front-facing smile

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

### Requirement: Planet playback
Each visible `earth` or `sun` icon SHALL show frame zero while idle and loop 72 frames at 100 ms each while Pi is working, using the existing native and fallback playback rules.

#### Scenario: Working cycle
- **WHEN** Pi works continuously with a planet icon visible
- **THEN** the nominal cycle lasts 7.2 seconds and repeats from frame zero

#### Scenario: Return to idle
- **WHEN** Pi settles during a planet's cycle
- **THEN** the icon returns to frame zero without periodic repaints

#### Scenario: Transparent background
- **WHEN** a planet icon is displayed
- **THEN** the area around the planet is transparent

### Requirement: Session icon command
The enabled custom footer SHALL accept `/pi-qol-footer-icon <icon-name>` for any built-in name, `random` or `off` without opening a modal, modifying configuration or resetting agent activity. Each valid selection SHALL take effect in the current session subject to normal display and loading rules.

#### Scenario: Start without a configured icon
- **WHEN** the user runs `/pi-qol-footer-icon earth` with no configured icon
- **THEN** earth becomes the selected icon without a restart

#### Scenario: Switch while working
- **WHEN** a different icon is selected during work
- **THEN** the old playback stops and the replacement animates when ready and visible
- **AND** a late load for an earlier selection cannot replace it or start another timer

#### Scenario: Random override
- **WHEN** the user invokes the command with `random`
- **THEN** one built-in icon is drawn per invocation and remains selected until another override or session start

#### Scenario: Turn off
- **WHEN** the user invokes the command with `off`
- **THEN** the icon and its reserved space disappear and playback stops
- **AND** `off` remains invalid in configuration

#### Scenario: Restore session defaults
- **WHEN** a session starts after any override
- **THEN** the footer resolves the configured setting anew, including no icon if unset

#### Scenario: Invalid arguments
- **WHEN** the argument is missing, unknown or contains multiple values
- **THEN** Pi shows usage and leaves the current selection unchanged

#### Scenario: Disabled custom footer
- **WHEN** the command is invoked while the custom footer is disabled
- **THEN** Pi reports that the footer is disabled without enabling it or loading frames

#### Scenario: Removed icon name
- **WHEN** the argument is `coin`, `dehumidifier` or `pmux-bot-type`
- **THEN** Pi shows usage and leaves the current selection unchanged

### Requirement: Lightweight argument completion
The command SHALL provide Pi argument completion for built-in names, `random` and `off` without loading frames, starting playback or causing extra periodic footer renders.

#### Scenario: Complete an icon name
- **WHEN** Pi requests completions for the prefix `ear`
- **THEN** only `earth` is suggested without loading its frames

#### Scenario: No prefix
- **WHEN** Pi requests completions for an empty argument
- **THEN** all seven built-in names, `random` and `off` are offered
