# Roadmap
00 specification and issue alignment.
01 UI Design Lab: shared foundation, three independent styles, minimum V3, six states each, mock approvals, kiosk/config primitives, independent QA.
02 formal UI: human Chromebook evaluation, select or fourth hybrid, approval interaction refinement.
03 cloud adapters: weather, calendar/tasks, GitHub, CI/CD; auth and freshness before real data.
04 local adapters: Mac/Windows/NAS/Flamenco/Ollama, outbound scoped telemetry.
05 AI/project integration: verified source + reports, Progress API, Approval API and provider feasibility.
06 admin/MCP: remote settings, device and connection management, scoped read/report/config, approval identity and audit.
07 production: auth, retention, free-tier budget, soak, approval safety tests, explicit deployment approval.
08 future: public demo only after formal UI and separate decision, additional modules/devices.
Only Phase 01 implementation authorized by handoff; research may run in parallel. No paid resources, live data or deployment without separate approval.
## Explicit narrow continuation (2026-12-27 JST)
The owner approved Microsoft as a provisional working layout, #35 integration (main 6d27a5c4, exact same tree as tested candidate), and the first Phase 03 read-only public GitHub slice only. This is an exception to the Phase 01-only boundary, not formal UI selection or broad Phase 02/03 authorization. Preserve all three independent synthetic Lab designs and #10 physical review.
- One fixed public repository: shougayaki-1/shoug-dashboard. Anonymous GET only, Issues / PRs / latest observed main push workflow; no claim that its SHA is current main HEAD. Poll 15 min; hard 30 total attempted requests per rolling hour including pages/retries, honor lower provider limits. Incomplete coverage is unknown, not zero.
- Local-only loopback BFF, separate strict public snapshot and production-free provisional display; unconfigured sources unknown, not synthetic values. No live data in Phase 01 Lab, no private repo/credential/browser secret. No OAuth, telemetry, weather/calendar/tasks, external approval action, cloud resource, paid use, or deployment. Draft PR and ordinary PR CI only for this slice; merge or wider work requires separate approval.
