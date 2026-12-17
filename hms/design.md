# Notion — Style Reference
> warm paper notebook under afternoon sun

**Theme:** light

Notion reads like a well-loved paper notebook under afternoon light: a warm off-white canvas (`#f6f5f4`) that feels tactile rather than clinical, generous sans typography, and color used as sparse punctuation — a single Notion Blue (`#0075de`) anchors the primary action, and rotating accent hues (`#ffb110`, `#f64932`, `#62aef0`, `#02093a`, `#e6f3fe`) paint feature blocks. Cards sit on the canvas with `1px solid rgba(0, 0, 0, 0.08)` hairline borders and `12px` corners — no shadows, no chrome.

## Tokens — Colors
- **Notion Blue**: `#0075de` (`--color-notion-blue`) — Primary CTA fill, active nav accent
- **Paper Warmth**: `#f6f5f4` (`--color-paper-warmth`) — Page canvas
- **Pure White**: `#ffffff` (`--color-pure-white`) — Card surfaces, elevated panels
- **Ink Black**: `#000000` (`--color-ink-black`) — Primary text & headings (alpha 100%, 95%, 60%, 40%)
- **Charcoal**: `#111111` — Dark text variant
- **Stone**: `#757575` — Secondary nav, muted helper text
- **Graphite**: `#615d59` — Warm body text
- **Sky Tint**: `#e6f3fe` — Ghost CTA background, soft blue wash
- **Marigold**: `#ffb110` — Warm accent card / highlight
- **Coral**: `#f64932` — Signal-warm accent
- **Sky Wash**: `#62aef0` — Lightest blue accent
- **Midnight Ink**: `#02093a` — Dark card island (`#ffffff` text)

## Tokens — Shapes & Spacing
- **Base unit:** `4px`
- **Cards:** `12px` radius, `24px` padding, `1px solid rgba(0, 0, 0, 0.08)`, zero shadow
- **Buttons:** `8px` radius (`#0075de` primary, `#e6f3fe` ghost, min `44px` touch target per Fitts's Law)
- **Pills:** `9999px` radius
- **Layout:** Max-width `1440px`, `200ms ease` transitions, `tabular-nums` on all metrics/IDs/currency
