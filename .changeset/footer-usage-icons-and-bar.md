---
"@0xkahi/pi-qol": patch
---

Subscription usage now defaults to a segmented `▰`/`▱` bar whose fill changes color as usage approaches the limit. The footer uses eight segments and shows a compact provider logo in place of the text label on Kitty-capable terminals when it fits. The model picker's Usage section uses the same bar style and colors, with ten segments and text labels.

Override the theme's success, warning, and error colors with `custom_footer.colors.subUsageLow`, `subUsageMedium`, and `subUsageHigh`. To restore the old provider-colored bar and footer text label, set `legacyUsageBar: true` and `subscriptionProviderIcon: "none"` under `custom_footer.display`.
