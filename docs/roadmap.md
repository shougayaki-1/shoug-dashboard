# Roadmap

## Phase 1 — UI Design Lab (current)
- Research design guidelines and device viewport.
- Implement shared deterministic fixtures and types.
- Independently create three design directions.
- Implement kiosk presentation and OLED-conscious behavior.
- Compare, test, screenshot and run human device review.
**Exit:** all three renderers meet required overview and test acceptance; winner is explicitly approved.

## Phase 2 — Safe public-data adapters
- Weather with clear freshness/status.
- Public-safe GitHub repo metadata, with rate limiting.
- Time/calendar placeholders become real only after scoped authentication decisions.
**Exit:** every active source has freshness and failure state with tests.

## Phase 3 — Private personal data and deployment
- Auth boundary and least-privilege Google Calendar integration; user-selectable redaction for always-visible screen.
- Per-device display settings and scheduled blanking.
- Review Cloudflare Workers/Access deployment.
**Exit:** privacy and access-control review, no browser secrets.

## Phase 4 — Local infrastructure and production tools
- Explicit opt-in local agents for Mac, Windows and NAS; secure authenticated metrics aggregate.
- Flamenco, Ollama, Local AI Manage integrations when supported/verified.
- Read-only summaries of build and production systems; no sensitive Care Record records.
**Exit:** authenticated connectivity and stale/unknown behavior tested.

## Phase 5 — Intelligent summaries
- Optional AI summarization of verified updates and change/approval alerts.
- No automated approval, deployment, merging or destructive operations.
- Measured false positive / false confidence review.
**Exit:** useful and auditable suggestions without spurious state claims.

All dates and APIs are provisional, not promises.
