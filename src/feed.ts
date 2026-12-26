import { type Snapshot, snapshot } from "./domain.ts";
import { fixture, type Scenario, scenarios } from "./fixtures.ts";
import { displayAt } from "./schedule.ts";

export type Source = "bundled" | "loopback";
export function renderStep(now: Date, started: Date) {
	return Math.max(
		0,
		Math.min(12, Math.floor((now.getTime() - started.getTime()) / 60000)),
	);
}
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
	// Explicit synthetic checkpoints, not estimates inferred from project progress.
	if (mode === "rendering") {
		const checkpoints = [
			68, 71, 74, 76, 80, 83, 85, 88, 90, 94, 96, 98, 100,
		] as const;
		const minute = renderStep(now, started);
		if (minute === 12) {
			s.media.render.value = "100%　出力完了";
			s.media.stage.value = "品質確認";
			s.media.queue.value = "完了 4　確認待ち 2";
		} else
			s.media.render.value =
				checkpoints[minute] + "%　残り " + (12 - minute) + "分";
	}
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
	const step = mode === "rendering" ? renderStep(new Date(), started) : 0;
	if (step) url.searchParams.set("step", String(step));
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
	const expected = demoSnapshot(
		mode,
		generated,
		new Date(generated.getTime() - step * 60000),
	);
	if (JSON.stringify(s) !== JSON.stringify(expected))
		throw new Error("Unexpected demo payload");
	// Decisions keep their original session lifetime across successful reads.
	for (const request of s.dev.approvals.value ?? []) {
		request.expiresAt = new Date(
			Date.parse(request.expiresAt) - generated.getTime() + started.getTime(),
		).toISOString();
	}
	return s;
}
