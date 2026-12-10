---
"@0xkahi/pi-qol": patch
---

Share the subscription usage cache across pi sessions to avoid 429 rate limits: per-provider cache files under `<agentDir>/extensions/pi-qol/usage-cache/`, a cross-process fetch lock with stale takeover, a 60 s TTL measured from the last attempt by any session, and a 15 s minimum interval for manual `r` refreshes.
