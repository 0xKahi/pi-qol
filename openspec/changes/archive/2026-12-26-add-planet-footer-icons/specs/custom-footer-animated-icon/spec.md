# Spec Delta

## ADDED Requirements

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

## MODIFIED Requirements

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

## REMOVED Requirements

### Requirement: Typing bot playback
**Reason**: The `pmux-bot-type` icon is removed from the built-in set.
**Migration**: Choose another built-in icon or remove `display.animatedIcon`. Configurations that still name `pmux-bot-type` fail validation.

### Requirement: Built-in icon assets
**Reason**: Replaced by "Packaged icon frames", which covers the new icon set without the removed coin icon.
**Migration**: None for retained icons. Replace removed names in configuration with a supported icon.

### Requirement: Icon selection
**Reason**: Replaced by "Configured icon selection", which covers the new icon set without the removed coin and typing bot icons.
**Migration**: None for retained icons. Replace removed names in configuration with a supported icon.
