# Spec Delta

## MODIFIED Requirements

### Requirement: Animated-icon configuration
The custom footer SHALL support an optional `display.animatedIcon` setting that accepts exactly `"ruby"`, `"emerald"`, `"diamond"`, `"coin"`, `"dehumidifier"`, `"megamind"`, or `"random"`. The setting SHALL have no default value. Any other value SHALL fail configuration validation.

#### Scenario: Animated icon is not configured
- **WHEN** custom-footer configuration omits `display.animatedIcon`
- **THEN** no animated icon is rendered
- **AND** the first footer line is identical to the output without this feature

#### Scenario: Animated icon is configured with a supported value
- **WHEN** `display.animatedIcon` is `"ruby"`, `"emerald"`, `"diamond"`, `"coin"`, `"dehumidifier"`, `"megamind"`, or `"random"`
- **THEN** configuration validation succeeds

#### Scenario: Animated icon is configured with an unsupported value
- **WHEN** `display.animatedIcon` is any other value, such as `"sapphire"`
- **THEN** configuration validation fails

### Requirement: Built-in icon assets
The extension SHALL ship built-in animated frame sets for `ruby`, `emerald`, `diamond`, `coin`, `dehumidifier`, and `megamind` with the package. Rendering an icon SHALL NOT require reading image files from disk, network access, or runtime image-decoding dependencies.

#### Scenario: Icon renders from packaged data
- **WHEN** an animated icon is configured and the extension is installed from its published payload
- **THEN** the icon frames are available without any additional files or dependencies

#### Scenario: Coin icon renders from packaged data
- **WHEN** `display.animatedIcon` is `"coin"` and the extension is installed from its published payload
- **THEN** the coin frames are available without any additional files or dependencies
- **AND** the coin renders with the same placement, size, animation, and fallback behaviour as the other built-in icons

### Requirement: Icon selection
A configured `ruby`, `emerald`, `diamond`, `coin`, `dehumidifier`, or `megamind` value SHALL select that icon. A configured `random` value SHALL select one of the built-in icons on each session start and keep that selection for the rest of the session.

#### Scenario: Specific icon is configured
- **WHEN** `display.animatedIcon` is `"emerald"`
- **THEN** the footer renders the emerald icon

#### Scenario: Coin icon is configured
- **WHEN** `display.animatedIcon` is `"coin"`
- **THEN** the footer renders the coin icon

#### Scenario: Random icon within one session
- **WHEN** `display.animatedIcon` is `"random"` and the footer renders multiple times within one session
- **THEN** every render uses the same icon selected at session start

#### Scenario: Random icon on a new session
- **WHEN** `display.animatedIcon` is `"random"` and a new session starts
- **THEN** a new icon is selected from ruby, emerald, diamond, coin, dehumidifier, and megamind

#### Scenario: Megamind is configured
- **WHEN** `display.animatedIcon` is `"megamind"` and the footer can display the icon
- **THEN** the installed package renders Megamind without requiring the source GIF

## ADDED Requirements

### Requirement: Megamind playback
When visible, Megamind SHALL show a stationary front-facing smile while idle and loop one full rotation through 15 distinct frames at 100 ms per frame while Pi is working.

#### Scenario: Continuous rotation
- **WHEN** Pi keeps working with Megamind visible for multiple cycles
- **THEN** each rotation takes 1.5 seconds and transitions directly from the last distinct pose to the first without an extra hold

#### Scenario: Return to idle
- **WHEN** Pi settles mid-rotation
- **THEN** Megamind stops and returns to the front-facing smile
