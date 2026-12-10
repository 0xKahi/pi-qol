# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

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
