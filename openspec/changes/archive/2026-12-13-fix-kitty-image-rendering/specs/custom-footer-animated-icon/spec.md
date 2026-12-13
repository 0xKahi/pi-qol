# Spec Delta

## MODIFIED Requirements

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
