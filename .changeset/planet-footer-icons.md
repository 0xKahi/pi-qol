---
"@0xkahi/pi-qol": patch
---

Add `earth` and `sun` as animated footer icons and include them in `random` selection.

**Breaking:** Remove the `coin`, `dehumidifier` and `pmux-bot-type` icons. If `custom_footer.display.animatedIcon` still uses one of these names, the whole pi-qol configuration file is rejected. Change it to `ruby`, `emerald`, `diamond`, `megamind`, `pearl`, `earth`, `sun` or `random`, or remove the setting.
