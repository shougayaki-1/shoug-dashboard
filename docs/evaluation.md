# Evaluation and acceptance

## Scoring (100 points)
| Criterion | Points |
|---|---:|
| Readable at 1–2m | 25 |
| Distinctive execution / visual quality | 25 |
| Information density without clutter | 20 |
| Time to identify actionable state | 15 |
| Comfort for long display | 10 |
| Render load / energy proxy | 5 |

Each style is scored against the same synthetic fixture states. Document assessor, measured evidence, and rationale; do not award invented numerical scores.

## Automated acceptance
- All three renderers build and typecheck; core selector tests pass.
- 3 primary states: normal, urgent/approval, all-unavailable; plus overflow/high density.
- Screenshot tests at 1920×1080 CSS viewport **and** the measured Chromebook CSS viewport. Do not confuse physical pixels with CSS pixels.
- No page overflow or critical clipped text at relevant full-screen viewport.
- Kiosk route has no required interactions and no auto-rotation hiding critical content.
- Fixture screens visibly marked DEMO; unavailable data marked unknown.
- Warning/critical status is not communicated by color alone.
- No sensitive data in built artifacts, screenshots, Git history, or console.

## Physical acceptance (Chromebook)
- Verify real viewport, orientation, brightness, shelf/full-screen; confirm 1–2m legibility.
- OLED: dim, dark UI, change/blank schedule, minimize persistent bright areas; no promise of zero burn-in.
- Check idle CPU, browser memory, smooth updates and overnight standby/wake behavior.
- Network disconnected: cannot accidentally show green/healthy from old data.
- No sensitive data exposed to anyone viewing the device or public URL.
- Human sign-off on winner; no automatic selection or production rollout.

## Deliverable report
Screenshots, bundle size, runtime measurements, issue links, CI result, problems found, weighted evaluation and recommendation.
