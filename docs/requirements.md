# Requirements — Phase 1

## Users and device
Primary: Lenovo Chromebook Duet 5, landscape OLED 13.3-inch, 1920×1080 physical pixels. Verify actual CSS viewport and ChromeOS shelf/full-screen behavior on device rather than assuming physical pixels equal CSS pixels. Accessible remotely on other screen sizes as a progressive enhancement.

## Functional requirements
FR-01: One unattended overview simultaneously shows time/date, weather forecast summary, upcoming calendar/study, development and agent workflow, media rendering, and infrastructure overview.
FR-02: No touch, scroll, navigation, hover or auto-page rotation is required to read **all critical statuses**. A comparison selector is allowed in the lab only and is hidden in kiosk mode.
FR-03: Hierarchy highlights actionable failures and approvals without hiding other areas. Long item lists use explicit overflow counts; never scroll critical information out of view.
FR-04: Every datum has provenance state: mock / fresh / stale / unavailable / error, plus last successful update if applicable. Synthetic fixtures carry a persistent DEMO label.
FR-05: Date and locale defaults: ja-JP, Asia/Tokyo; countdown deadlines configurable, never hard-coded as immutable.
FR-06: Dark, OLED-conscious display; brightness and night-off scheduling documented; no uninterrupted high-luminance static blocks.
FR-07: Different styles can be compared with the exact same fixture snapshot. Configurable via preview route/query or dev-only switch, not always-visible kiosk controls.
FR-08: Responsive overflow-free layout; use CSS container and viewport breakpoints; avoid relying on hard-coded 1920 CSS pixels.
FR-09: Prefer operationally useful compact text over decorative animations. Critical information legible at 1–2m; capture photographs during physical acceptance.
FR-10: Basic offline fallback and stale-data distinction (later live integration is out of Phase 1).

## Nonfunctional requirements
- Accessibility: semantics, contrast evaluation, reduced motion, focus visibility where interaction exists.
- Performance: avoid expensive always-on filters and animation loops; ensure no long-task or memory growth in overnight soak tests.
- Security: public repo; no secret tokens, real calendar content, private home IPs, service URLs or operational records. API keys stay server-side in future phases.
- Reliability: retry with bounded backoff when live fetching is introduced; no fabricated green status.
- Maintainability: typed domain contracts, isolated visual implementations, documented adapter boundaries.

## Out of scope in Phase 1
Production credentials, Google Calendar authorization, direct GitHub token handling in browser, real Care Record data, autonomous host control, surveillance of personal tasks, automatic approval actions, cloud deployment as a completion gate.

## Acceptance
See [evaluation.md](evaluation.md). All fixture screenshots must display DEMO explicitly.
