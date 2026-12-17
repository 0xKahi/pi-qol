# Spec Delta

## MODIFIED Requirements

### Requirement: Animated-icon configuration
The custom footer SHALL support an optional `display.animatedIcon` setting that accepts exactly `"ruby"`, `"emerald"`, `"diamond"`, `"coin"`, `"dehumidifier"`, `"megamind"`, `"pearl"`, `"pmux-bot-type"`, or `"random"`. The setting SHALL have no default value. Any other value SHALL fail configuration validation.

#### Scenario: Animated icon is not configured
- **WHEN** custom-footer configuration omits `display.animatedIcon` and no session override is active
- **THEN** no animated icon is rendered
- **AND** the first footer line is identical to the output without this feature

#### Scenario: Animated icon is configured with a supported value
- **WHEN** `display.animatedIcon` is `"ruby"`, `"emerald"`, `"diamond"`, `"coin"`, `"dehumidifier"`, `"megamind"`, `"pearl"`, `"pmux-bot-type"`, or `"random"`
- **THEN** configuration validation succeeds

#### Scenario: Animated icon is configured with an unsupported value
- **WHEN** `display.animatedIcon` is any other value, such as `"sapphire"`
- **THEN** configuration validation fails

### Requirement: Built-in icon assets
The extension SHALL ship built-in animated frame sets for `ruby`, `emerald`, `diamond`, `coin`, `dehumidifier`, `megamind`, `pearl`, and `pmux-bot-type` with the package. Rendering an icon SHALL NOT require reading image files from disk, network access, or runtime image-decoding dependencies.

#### Scenario: Icon renders from packaged data
- **WHEN** an animated icon is configured and the extension is installed from its published payload
- **THEN** the icon frames are available without any additional files or dependencies

#### Scenario: Coin icon renders from packaged data
- **WHEN** `display.animatedIcon` is `"coin"` and the extension is installed from its published payload
- **THEN** the coin frames are available without any additional files or dependencies
- **AND** the coin renders with the same placement, size, animation, and fallback behaviour as the other built-in icons

### Requirement: Icon selection
A configured `ruby`, `emerald`, `diamond`, `coin`, `dehumidifier`, `megamind`, `pearl`, or `pmux-bot-type` value SHALL select that icon. A configured `random` value SHALL select one of the built-in icons on each session start and keep that selection until a valid override or the next session start.

#### Scenario: Specific icon is configured
- **WHEN** `display.animatedIcon` is `"emerald"`
- **THEN** the footer renders the emerald icon

#### Scenario: Coin icon is configured
- **WHEN** `display.animatedIcon` is `"coin"`
- **THEN** the footer renders the coin icon

#### Scenario: Random icon within one session
- **WHEN** `display.animatedIcon` is `"random"` and the footer renders multiple times within one session without an override
- **THEN** every render uses the same icon selected at session start

#### Scenario: Random icon on a new session
- **WHEN** `display.animatedIcon` is `"random"` and a new session starts
- **THEN** a new icon is selected from ruby, emerald, diamond, coin, dehumidifier, megamind, pearl, and pmux-bot-type

#### Scenario: Megamind is configured
- **WHEN** `display.animatedIcon` is `"megamind"` and the footer can display the icon
- **THEN** the installed package renders Megamind without requiring the source GIF

#### Scenario: Typing bot is configured
- **WHEN** the installed package starts with `display.animatedIcon` set to `"pmux-bot-type"` and the icon can be displayed
- **THEN** the footer shows the typing bot without needing the source GIF

## ADDED Requirements

### Requirement: Typing bot playback
The visible pmux-bot-type icon SHALL show frame zero while idle and loop 12 frames at 90 ms each while working, using the existing native and fallback playback rules.

#### Scenario: Working cycle
- **WHEN** Pi works continuously with the bot visible
- **THEN** the nominal cycle lasts 1.08 seconds
- **AND** settling returns to frame zero without periodic repaints

### Requirement: Session icon command
The enabled custom footer SHALL accept `/pi-qol-footer-icon <icon-name>` for any built-in name, `random` or `off` without opening a modal, modifying configuration or resetting agent activity. Each valid selection SHALL take effect in the current session subject to normal display and loading rules.

#### Scenario: Start without a configured icon
- **WHEN** the user runs `/pi-qol-footer-icon pmux-bot-type` with no configured icon
- **THEN** the bot becomes the selected icon without a restart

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

### Requirement: Lightweight argument completion
The command SHALL provide Pi argument completion for built-in names, `random` and `off` without loading frames, starting playback or causing extra periodic footer renders.

#### Scenario: Complete an icon name
- **WHEN** Pi requests completions for the prefix `pmux`
- **THEN** only `pmux-bot-type` is suggested without loading its frames

#### Scenario: No prefix
- **WHEN** Pi requests completions for an empty argument
- **THEN** all eight built-in names, `random` and `off` are offered
