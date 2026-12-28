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

## Explicit narrow local continuation (2026-12-28 JST)
The owner approved continuing the local dashboard with the Mac/Ollama pilot only. Candidate is stacked locally on the unchanged unmerged Phase 03 Draft #36 exact 030a7462, not approval to merge that PR. Microsoft remains provisional and #10 remains open. No push, Draft creation, merge, external service, other devices, cloud telemetry, persistent job, private data export, model inference/start/stop, or production deployment.
- Separate local-only entry and build, fixed loopback BFF, no public GitHub request from the local view. Mac numeric load average, total/free memory, root filesystem capacity/free only; no host/user names, paths, logs, process enumeration, GPU utilization claims or external NAS. Ollama 127.0.0.1:11434 fixed GET /api/tags model-list count (not physical file count) and /api/ps loaded count only; loaded does not establish active inference. No names/digests/model-specific sizes or details.
- Bounded singleton cadence, strict separate local schema with freshness/null/coverage, no live snapshots in repository/public build; tests synthetic first, one explicitly approved local actual observation after independent review. #13 remains open beyond these narrow pilot facts; Windows/NAS/Flamenco/remote authentication/outbound agent deferred.
