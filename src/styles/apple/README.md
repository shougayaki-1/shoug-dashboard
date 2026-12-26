# Apple-inspired overview · #4

The upper half pairs a full-size clock and calendar with AI work and the shared synthetic approval control. The lower band gives the image and production status five columns and reserves three for infrastructure. The grid targets 30/30/25/15 excluding gutters. No rotating panels, hover details, audio, animation or continuous blur.

Consulted 2026-12-26: Apple’s [Meet Liquid Glass](https://developer.apple.com/videos/play/wwdc2025/219/) discusses readability over varied backgrounds and the visual separation of controls from content. This interpretation keeps text on dark surfaces, limits highlights to edges, and uses a static gradient for depth. The [HIG Typography](https://developer.apple.com/design/human-interface-guidelines/typography) page required JavaScript in the research client. Font sizes are local design choices. The SVG landscape is original. No downloaded fonts, logos, screenshots, symbols or proprietary assets.

## Iteration notes

- V1 places the date and oversized clock opposite weather, with a permanent approval slot above the agent status. The media panel uses an inline synthetic preview.
- V2 addresses the V1 clock's vertical overflow by increasing line height. The milestone and metric now have a visible separator. Stale timestamps use JST and web faults or freshness warnings highlight the entire infrastructure panel.
- V3 retains V2’s visible fault label and fixed panel geometry, adds four named landmarks, gives active rendering a heavier time estimate and a warm edge, and dims the synthetic preview in the night scenario. These changes do not alter device brightness.

The browser scenarios cannot establish viewing distance, actual Chromebook CSS dimensions, panel brightness, OLED lifetime or overnight behavior. Final selection remains with the user.
