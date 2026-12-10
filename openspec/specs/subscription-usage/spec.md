# Subscription Usage

## Purpose

Provide shared, status-aware subscription usage data for supported AI providers: rate windows with durations, pace calculation, and a single cache used by both the custom footer and the model selector.

## Requirements

### Requirement: Supported providers
The system SHALL support subscription usage for the Anthropic (Claude), OpenAI Codex, and OpenCode Go providers. It SHALL treat the provider aliases `codex`, `openai`, and `chatgpt` as OpenAI Codex. It SHALL treat only the provider `opencode-go` as OpenCode Go; the OpenCode Zen provider `opencode` SHALL NOT be treated as a subscription usage provider.

#### Scenario: Alias resolves to Codex
- **WHEN** usage is requested for a model whose provider is `chatgpt`
- **THEN** OpenAI Codex usage is used

#### Scenario: OpenCode Go provider
- **WHEN** usage is requested for a model whose provider is `opencode-go`
- **THEN** OpenCode Go usage is used

#### Scenario: OpenCode Zen is not supported
- **WHEN** usage is requested for a model whose provider is `opencode`
- **THEN** no usage is fetched for that provider

#### Scenario: Unsupported provider
- **WHEN** usage is requested for a provider other than Anthropic, OpenAI Codex, or OpenCode Go
- **THEN** no usage is fetched for that provider

### Requirement: Status-typed usage results
Each usage fetch SHALL produce exactly one status:
- `ok`, with at least one rate window
- `no-auth`, when no credentials are available for the provider
- `expired`, when the provider rejects the credentials with HTTP 401 or 403
- `http-error`, for any other non-success HTTP response, including the status code
- `network`, when the request fails or times out
- `unavailable`, when the response succeeds but contains no usable rate windows

The system SHALL NOT surface an exception to callers for any of these outcomes.

#### Scenario: Not logged in
- **WHEN** no credentials exist for the provider
- **THEN** the result status is `no-auth` and no HTTP request is made

#### Scenario: Rejected credentials
- **WHEN** the provider usage endpoint responds with HTTP 401
- **THEN** the result status is `expired`

#### Scenario: Server error
- **WHEN** the provider usage endpoint responds with HTTP 500
- **THEN** the result status is `http-error` with status code 500

#### Scenario: Request timeout
- **WHEN** the request does not complete within the fetch timeout
- **THEN** the result status is `network`

#### Scenario: Response without windows
- **WHEN** the response is successful but contains no recognizable rate windows
- **THEN** the result status is `unavailable`

#### Scenario: Malformed response body
- **WHEN** the response is successful but its body is not valid JSON
- **THEN** the result status is `unavailable`

### Requirement: Credential resolution
The system SHALL resolve provider credentials through the host's provider authentication, so credentials the host refreshes are used, falling back to the secret stored in `auth.json` when host resolution fails. Credentials SHALL be used only when `auth.json` has an entry for the provider whose type the provider accepts: `oauth` for Claude and Codex, `api_key` for OpenCode Go. It SHALL send any provider account identifier the host makes available along with the request.

#### Scenario: Host provides credentials
- **WHEN** the host has usable credentials for a supported provider and `auth.json` has an entry of an accepted type
- **THEN** the usage request is authorized with those credentials

#### Scenario: Host has no credentials
- **WHEN** the host has no credentials for a supported provider
- **THEN** the result status is `no-auth`

#### Scenario: Claude API key is not a subscription
- **WHEN** the `auth.json` entry for `anthropic` has type `api_key`
- **THEN** the result status is `no-auth` and no HTTP request is made

#### Scenario: OpenCode Go API key
- **WHEN** the `auth.json` entry for `opencode-go` has type `api_key` with a key
- **THEN** the OpenCode Go usage request is authorized with that key as a bearer token

#### Scenario: OpenCode Go OAuth entry is rejected
- **WHEN** the `auth.json` entry for `opencode-go` has type `oauth`
- **THEN** the result status is `no-auth`

#### Scenario: Environment variable alone is not used
- **WHEN** `OPENCODE_API_KEY` is set but `auth.json` has no `opencode-go` entry
- **THEN** the result status is `no-auth` and no HTTP request is made

#### Scenario: Stored key fallback
- **WHEN** host credential resolution fails for `opencode-go` and the `auth.json` entry has a key
- **THEN** the usage request is authorized with the stored key

### Requirement: Rate windows with duration
Each rate window SHALL include a label, a used percentage, an optional reset time, and a window duration when known. Claude windows SHALL use 5 hours for the `5h` window and 7 days for the `Week` window. Codex windows SHALL use the duration the provider reports, falling back to the existing primary and secondary defaults when none is reported. Every Codex window the provider returns SHALL be included, additional per-feature limits among them. OpenCode Go windows SHALL follow the OpenCode Go rate windows requirement.

#### Scenario: Claude window durations
- **WHEN** a Claude usage response contains five-hour and seven-day utilization
- **THEN** the windows `5h` and `Week` have durations of 5 hours and 7 days respectively

#### Scenario: Codex additional limits are kept
- **WHEN** a Codex usage response includes additional rate limits
- **THEN** a window for each additional limit is included, labelled with its limit name

### Requirement: Pace calculation
For a window with both a duration and a reset time, the system SHALL compute the elapsed percentage as the share of the duration already elapsed, `100 * (1 - (resetAt - now) / duration)`, clamped to 0-100. It SHALL classify the window as:
- `limit`, when the used percentage is at least 100
- `ahead`, when the used percentage is greater than the elapsed percentage
- `on-pace`, otherwise

When the duration or reset time is unknown, the pace SHALL be unknown.

#### Scenario: Ahead of pace
- **WHEN** a 7-day window is 81% used and resets in 3 days
- **THEN** the elapsed percentage is about 57% and the pace is `ahead`

#### Scenario: On pace
- **WHEN** a 5-hour window is 30% used and resets in 2 hours
- **THEN** the elapsed percentage is 60% and the pace is `on-pace`

#### Scenario: Limit reached
- **WHEN** a window is 100% used
- **THEN** the pace is `limit`

#### Scenario: Unknown reset
- **WHEN** a window has no reset time
- **THEN** the pace is unknown

### Requirement: Shared usage cache
The system SHALL keep one usage cache shared by every consumer and by every pi process on the machine. For each provider the cache SHALL hold the latest result, the time of the latest fetch attempt, the time of the latest successful fetch, and the latest successful windows. It SHALL start a fetch only when the provider's latest fetch attempt by any process is older than the cache time-to-live of 60 seconds, unless a refresh is forced. Consumers SHALL be notified when a fetch completes.

#### Scenario: Consumers share results
- **WHEN** the footer triggers a fetch for a provider and the model selector later reads that provider within the time-to-live
- **THEN** the model selector gets the cached result without a new request

#### Scenario: Concurrent requests are deduplicated
- **WHEN** two consumers request the same provider while a fetch is in progress
- **THEN** only one request is made

#### Scenario: Forced refresh bypasses the time-to-live
- **WHEN** a consumer forces a refresh for a provider whose latest fetch attempt is older than the forced refresh minimum interval but within the time-to-live
- **THEN** a new request is made

#### Scenario: Failure keeps the last good windows
- **WHEN** a provider had a successful result and a later fetch fails
- **THEN** the cache reports the failure status and still provides the last successful windows and their fetch time

#### Scenario: Failed attempts count toward the time-to-live
- **WHEN** the latest fetch attempt for a provider failed 30 seconds ago
- **THEN** no new request is made for that provider until the attempt is older than 60 seconds

### Requirement: Fixed provider usage colors
The system SHALL use one fixed usage color per supported provider (Claude `#D97706`, Codex `#10B981`, OpenCode Go `#00ADD8`) for the provider-colored parts of every subscription usage display: the provider label, window labels, percentages, and legacy-style bar fill. Segmented-style bar fill SHALL use the severity colors defined by the subscription usage bar instead. It SHALL NOT offer configuration options for the provider colors.

#### Scenario: Same color everywhere
- **WHEN** Claude usage is shown in the footer and in the model selector Usage section with color output enabled
- **THEN** both use `#D97706` for the provider-colored parts

#### Scenario: OpenCode Go color
- **WHEN** OpenCode Go usage is shown in the footer or the model selector Usage section with color output enabled
- **THEN** the provider-colored parts use `#00ADD8`

#### Scenario: Segmented bar fill is not provider-colored
- **WHEN** Claude usage is shown with the segmented bar style and color output enabled
- **THEN** the filled segments use the severity color while the percentage uses `#D97706`

#### Scenario: Former color keys are ignored
- **WHEN** a config file still sets `custom_footer.colors.anthropicUsage`
- **THEN** the config loads without a validation error and the fixed Claude color is used

### Requirement: Footer tolerance of failures
The custom footer SHALL keep showing the single soonest-resetting window for the current subscription model's provider when the latest result is `ok`. When the latest result is `network`, `http-error`, or `unavailable` and earlier successful windows exist, the footer SHALL show the soonest-resetting window from those windows. It SHALL hide the subscription usage segment for `no-auth` and `expired`, and whenever no successful windows exist.

#### Scenario: Footer hides on auth failure
- **WHEN** the latest result for the current provider is `expired`
- **THEN** the footer shows no subscription usage segment

#### Scenario: Footer keeps last good data on a temporary failure
- **WHEN** the current provider had a successful result and the latest fetch failed with `network`
- **THEN** the footer shows the soonest-resetting window from the last successful result

#### Scenario: Temporary failure without earlier data
- **WHEN** the latest result is `http-error` and no successful result exists
- **THEN** the footer shows no subscription usage segment

#### Scenario: Footer unchanged on success
- **WHEN** the latest result for the current provider is `ok`
- **THEN** the footer shows the window with the soonest reset, as before this change

### Requirement: OpenCode Go rate windows
The system SHALL map the OpenCode Go meters `fiveHour`, `week`, and `month` to windows labelled `5h`, `Week`, and `Month`, in that order. The used percentage SHALL be the used amount divided by the limit, times 100. The reset time SHALL be the meter's reset time. A meter missing a positive limit, a used amount, or a valid reset time SHALL be skipped. A response with no access or no usable meters SHALL yield no windows.

#### Scenario: Meters become windows
- **WHEN** the response has a `fiveHour` meter with limit `1200000000` and used `22118184`
- **THEN** a `5h` window is included with a used percentage of about 1.8% and the meter's reset time

#### Scenario: Amounts given as strings
- **WHEN** meter limit and used amounts are JSON strings of digits
- **THEN** they are parsed as numbers and the window is included

#### Scenario: Unusable meter is skipped
- **WHEN** a meter has a limit of `0` or no reset time
- **THEN** no window is included for that meter and the other meters are still included

#### Scenario: No subscription access
- **WHEN** the response has no `access` meters
- **THEN** the result status is `unavailable`

### Requirement: OpenCode Go window durations
Each OpenCode Go window duration SHALL be the meter's reset time minus its start time. When the `fiveHour` or `week` meter has no usable start time, the duration SHALL be 5 hours or 7 days respectively. The `month` meter SHALL use the subscription period start (`access.startsAt`) as its start time; when that is missing, the `Month` window duration SHALL be unknown, so its pace is unknown.

#### Scenario: Duration from the response
- **WHEN** the `week` meter starts at `2026-10-12T00:00:00Z` and resets at `2026-10-19T00:00:00Z`
- **THEN** the `Week` window duration is 7 days

#### Scenario: Month uses the subscription period
- **WHEN** the subscription period starts `2026-09-29T18:47:39Z` and the `month` meter resets `2026-10-29T18:47:39Z`
- **THEN** the `Month` window duration is 30 days

#### Scenario: Month without a period start
- **WHEN** the response has no subscription period start
- **THEN** the `Month` window is included with an unknown duration and its pace is unknown

#### Scenario: Five-hour fallback
- **WHEN** the `fiveHour` meter has no start time
- **THEN** the `5h` window duration is 5 hours

### Requirement: OpenCode Go models are subscription models
The custom footer SHALL treat a model whose provider is `opencode-go` as a subscription model, so the cost is marked as a subscription and the subscription usage segment is shown according to the footer tolerance rules.

#### Scenario: Footer on OpenCode Go
- **WHEN** the current model's provider is `opencode-go` and the latest OpenCode Go result is `ok`
- **THEN** the footer marks the cost with ` (sub)` and shows the soonest-resetting OpenCode Go window

#### Scenario: OpenCode Zen unchanged
- **WHEN** the current model's provider is `opencode`
- **THEN** the footer does not mark the cost as a subscription and shows no subscription usage segment

### Requirement: Usage cache shared across processes
The usage cache SHALL be persisted under the pi agent directory, read and written by every pi process. A process SHALL use a fresh result written by another process instead of fetching. Across all processes, at most one automatic request per provider SHALL start within any 60-second time-to-live.

#### Scenario: New session reuses a recent result
- **WHEN** one pi session fetched Claude usage 5 seconds ago and a new pi session starts with a Claude model
- **THEN** the new session shows the cached Claude usage without making a request

#### Scenario: Several sessions start together
- **WHEN** three pi sessions find the Claude entry older than the time-to-live at the same moment
- **THEN** exactly one Claude usage request is made and all three sessions use its result

#### Scenario: Result written by another session is picked up
- **WHEN** session A completes a Claude fetch while session B is running with an older Claude result
- **THEN** session B shows A's result the next time it checks freshness, without making a request

#### Scenario: Last successful windows survive restarts
- **WHEN** a session starts while the shared Claude entry holds a failure result and earlier successful windows
- **THEN** the session has access to those successful windows and their fetch time

### Requirement: Cross-process fetch exclusion
At most one fetch per provider SHALL be in progress across all pi processes. A process that finds a fetch in progress elsewhere SHALL keep its cached result and not start a request. A fetch claim older than the stale claim timeout of 15 seconds SHALL be treated as abandoned and may be taken over.

#### Scenario: Fetch in progress in another session
- **WHEN** session A is fetching Claude usage and session B finds its Claude entry stale
- **THEN** session B makes no request and keeps showing its cached result

#### Scenario: Abandoned claim
- **WHEN** a session crashed while fetching Claude usage and its claim is older than 15 seconds
- **THEN** the next session that needs a fresh Claude result takes over and makes a request

#### Scenario: Re-check after claiming
- **WHEN** a session claims the Claude fetch but finds that another session's attempt is now within the time-to-live
- **THEN** it uses that result and makes no request

### Requirement: Forced refresh minimum interval
A forced refresh SHALL bypass the time-to-live, but SHALL NOT start a request when the provider's latest fetch attempt by any process is within the forced refresh minimum interval of 15 seconds, or when a fetch for that provider is in progress in any process. In those cases the cached result SHALL be kept.

#### Scenario: Forced refresh right after a fetch
- **WHEN** a consumer forces a Claude refresh 5 seconds after any session's latest Claude fetch attempt
- **THEN** no request is made and the cached Claude result is kept

#### Scenario: Forced refresh after the minimum interval
- **WHEN** a consumer forces a Claude refresh 20 seconds after the latest Claude fetch attempt
- **THEN** a new Claude request is made

### Requirement: Shared cache file resilience
When a shared cache file is missing, unreadable, or not valid, the system SHALL treat that provider's entry as empty and continue to fetch and cache in memory. Failing to write a shared cache file SHALL NOT surface an error to consumers. Readers SHALL never observe a partially written file.

#### Scenario: Corrupt cache file
- **WHEN** the shared Claude cache file contains invalid JSON
- **THEN** Claude usage is fetched as if no cache existed and the file is replaced with a valid one

#### Scenario: Unwritable agent directory
- **WHEN** the shared cache files cannot be written
- **THEN** usage is still fetched, shown, and cached within the process
