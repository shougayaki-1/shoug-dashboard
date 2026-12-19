# Architecture

## Principle
**Shared meaning, independent presentation.** Shared data contracts, selectors, freshness semantics and fixture snapshots. Style-specific UI composition, layout, typography and color tokens remain independently authored; a theme switch that only changes CSS variables is insufficient.

## Layers
1. Sources/adapters (future): weather, calendar, GitHub, Flamenco, host agents, Ollama, Cloudflare/Vercel; source availability unverified until integrated.
2. Domain: validated types, timestamps, freshness, severity, safe summaries and synthetic fixtures.
3. Selectors: importance ordering, compact summaries, overflow accounting; no business logic inside theme layouts.
4. View adapters: three independent renderers consuming the same snapshot.
5. Lab shell: side-by-side screenshots, fixture scenarios and style switching in development mode.
6. Kiosk shell: a chosen style at full viewport, no nav, minimal controls, schedule-based screen blanking.

## Data contract outline
```ts
type DataStatus = 'mock' | 'fresh' | 'stale' | 'unavailable' | 'error';
type Severity = 'normal' | 'info' | 'warning' | 'critical' | 'unknown';
interface Fact<T> {
  value: T | null;
  status: DataStatus;
  severity: Severity;
  updatedAt?: string; // ISO 8601
  sourceLabel?: string; // non-secret public-facing label
}
interface DashboardSnapshot {
  generatedAt: string;
  demo: boolean;
  locale: 'ja-JP';
  timezone: 'Asia/Tokyo';
  time: Fact<{ nowIso: string }>;
  weather: Fact<{ summary: string; temperatureC: number | null }>;
  schedule: Fact<{ upcoming: Array<{ id: string; title: string; startsAt: string }> }>;
  study: Fact<{ weekMinutes: number | null; targetMinutes: number | null; countdown?: { label: string; date: string } }>;
  development: Fact<{ issuesOpen: number | null; prsOpen: number | null; waitingApprovals: number | null }>;
  media: Fact<{ jobs: Array<{ id: string; label: string; progress: number | null }> }>;
  infrastructure: Fact<{ nodes: Array<{ id: string; label: string; severity: Severity; detail?: string }> }>;
}
```
The prototype may refine this contract with schema validation, no fake telemetry, and clamp/display rules. Progress is shown only when an authoritative denominator exists. Distinguish task status from numerical completion percentage.

## Future security boundary
- Browser fetches only authenticated, public-safe, aggregated endpoints.
- Server-side adapters hold credentials; never ship API secrets or direct LAN endpoints to browsers or public deployments.
- Cloudflare Access / identity proxy is a future design decision, not an already-enabled security guarantee.
- Care Record metrics, if ever integrated, must be operational aggregates excluding protected client/patient/staff data and require explicit authorization.

## Suggested implementation
React + TypeScript + Vite, strict TS, fixture-based test suite, Playwright screenshots at physical-device-equivalent viewports and measured CSS dimensions, formatter/linter, lightweight PWA after kiosk basics. Cloudflare hosting remains optional and requires security review.

## Failure states
Source unknown is *unknown*, not healthy. Cached values are marked stale with a timestamp. When stale, avoid alarming false certainty. Never show real approvals unless actually retrieved.
