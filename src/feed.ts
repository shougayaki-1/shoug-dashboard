import { type Snapshot, snapshot } from "./domain.ts";
import { fixture, type Scenario, scenarios } from "./fixtures.ts";
import { displayAt } from "./schedule.ts";

export type Source = "bundled" | "loopback";
export const feedPath = "/__demo__/snapshot";
export function isScenario(value: unknown): value is Scenario {
	return typeof value === "string" && Object.hasOwn(scenarios, value);
}

/** Preserve stale offsets; an approval keeps the same deadline across polls. */
export function demoSnapshot(
	mode: Scenario,
	now: Date,
	started: Date,
): Snapshot {
	if (!isScenario(mode)) throw new Error("Unknown demo scenario");
	const s = fixture(mode);
	const base = Date.parse(s.generatedAt);
	const shift = (iso: string, anchor = now) =>
		new Date(anchor.getTime() + (Date.parse(iso) - base)).toISOString();
	for (const group of [s.life, s.dev, s.media, s.infra]) {
		for (const fact of Object.values(group)) {
			fact.observedAt = shift(fact.observedAt);
			if (fact.lastSuccessfulAt)
				fact.lastSuccessfulAt = shift(fact.lastSuccessfulAt);
		}
	}
	const metric = s.dev.project.value?.custom;
	if (metric) metric.timestamp = shift(metric.timestamp);
	for (const request of s.dev.approvals.value ?? [])
		request.expiresAt = shift(request.expiresAt, started);
	s.generatedAt = now.toISOString();
	s.life.clock.value = displayAt(now).clock;
	return s;
}

export async function readFeed(
	source: Source,
	mode: Scenario,
	started: Date,
	signal: AbortSignal,
): Promise<Snapshot> {
	signal.throwIfAborted();
	if (source === "bundled") return demoSnapshot(mode, new Date(), started);
	if (
		source !== "loopback" ||
		!isScenario(mode) ||
		location.protocol !== "http:" ||
		!["localhost", "127.0.0.1"].includes(location.hostname)
	)
		throw new Error("Local demo feed unavailable");
	const url = new URL(feedPath, location.origin);
	url.searchParams.set("scenario", mode);
	const response = await fetch(url, {
		method: "GET",
		mode: "same-origin",
		credentials: "omit",
		redirect: "error",
		referrerPolicy: "no-referrer",
		cache: "no-store",
		signal,
	});
	if (
		!response.ok ||
		!response.headers.get("content-type")?.startsWith("application/json")
	)
		throw new Error("Demo feed failed");
	const s = snapshot.parse(await response.json());
	signal.throwIfAborted();
	const generated = new Date(s.generatedAt);
	const age = Date.now() - generated.getTime();
	// Leave a minute for polling and five seconds for the next response before 90 s.
	if (age > 20000 || age < -5000)
		throw new Error("Demo timestamp out of range");
	// Phase 01 accepts only the exact synthetic scenario, including its fact statuses.
	// Both snapshots use schema field order after parsing.
	const expected = demoSnapshot(mode, generated, generated);
	if (JSON.stringify(s) !== JSON.stringify(expected))
		throw new Error("Unexpected demo payload");
	return demoSnapshot(mode, generated, started);
}
