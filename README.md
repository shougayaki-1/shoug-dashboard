# Shoug Dashboard
Personal Ambient Control Center for a 13.3-inch OLED Chromebook. Japanese-first, one-screen, no interaction required to understand status; optional human approval actions. Four areas: life/schedule, AI/development, media, infrastructure. See [requirements](docs/requirements.md), [architecture](docs/architecture.md), [roadmap](docs/roadmap.md), [UI Lab](docs/ui-design-lab.md), [evaluation](docs/evaluation.md), [data contracts](docs/data-contracts.md), [integrations](docs/integrations.md), [security](docs/security.md), [device operation](docs/device-operation.md), [agent workflow](docs/agent-workflow.md), [decisions](docs/decisions.md), [approval workflow](docs/approval-workflow.md). Public repository: synthetic DEMO data only in development artifacts. No real credentials or private records. Status: specification; no live integrations verified.
## Phase 01 foundation (#3)

Node 24. Use `npm ci --ignore-scripts --no-audit`, then `npm run dev` on localhost.
No configuration or credentials required. Use only invented fixtures. Never add provider exports, .env files, device captures or personal records. Inspect staged changes before publishing.

The overview is a contract inspector. Select a scenario to inspect the fixed JST snapshot.
Use `fixture(mode)` from src/fixtures.ts and the schema and selectors in src/domain.ts.
Keep independent components under src/styles/{apple,google,microsoft}. No approval action or provider connection exists here.

Run `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, then `npm run ui` (installed Edge, or BROWSER_CHANNEL=chrome with installed Chrome). Local captures go to ignored captures/. CI runs the same checks without uploading images.

Local evidence before style work: 14 tests, 12 scenarios at each of 1920×1080 and 1280×720 CSS pixels in headless Edge with GPU disabled. Initial single navigation loadEventEnd 54.5 and 44.5 ms respectively, no runtime or idle benchmark. Neither size is a measured Chromebook viewport. Physical readability, overnight testing, independent QA and human selection remain open.

## Lab and synthetic decisions (#8, #11)

The toolbar discovers each installed src/styles/*/index.tsx. Switch styles to compare the same fixture and decision. Changing scenario or pressing the reset button discards the simulated decision. The fixed scenario clock determines expiry. The Lab models one synthetic request at a time, with no login, storage, provider call or execution. Open the highlighted count with Enter, simulate reauthentication, then choose a decision. Escape returns to the dashboard. Expired, superseded and recorded requests are read-only.

Run npm run build and npm run ui to check all installed variants and generate local images for each scenario and dialog. Do not publish captures of real data.
