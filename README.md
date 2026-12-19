# Shoug Dashboard

A zero-interaction, always-visible personal information dashboard designed for the Lenovo IdeaPad Duet 5 Chromebook (13.3-inch, 1920×1080 OLED).

## Goal
See the essential state of life, study, projects, and infrastructure at a glance—without clicking, switching tabs, or scrolling.

**Phase 1: UI Design Lab** independently prototypes three UI directions inspired by Apple HIG, Google Material 3 Expressive, and Microsoft Fluent 2. They share a typed data model, but not a single generic card skin.

## Principles
- Japanese-first, landscape-first, legible at 1–2 metres.
- All four areas visible in a single viewport: calendar/study, development/agents, media production, infrastructure.
- Important warnings and approvals get priority; never invent a healthy state from missing data.
- Public repository: **no tokens, personal calendar data, student details, real device addresses, production records or private monitoring URLs**.
- Initial previews use visibly labeled synthetic fixtures, no real API integrations.
- OLED-safe by default: dark surfaces, scheduled display-off, reduced brightness, limited motion and optional periodic layout shifting. Movement alone does not eliminate burn-in risk.

## Documentation
- [Requirements](docs/requirements.md)
- [Architecture](docs/architecture.md)
- [UI Design Lab](docs/ui-design-lab.md)
- [Evaluation and acceptance](docs/evaluation.md)
- [Roadmap](docs/roadmap.md)
- [Agent instructions](AGENTS.md)

## Status
Planning / specifications only. No implemented application or live integration yet.

## Implementation
React + TypeScript + Vite. Responsive layout with the Chromebook's CSS viewport verified on hardware (1920×1080 is the physical resolution, not necessarily the browser's CSS viewport). Cloudflare deployment and PWA considered in later phases.
