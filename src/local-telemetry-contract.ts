import { z } from "zod";

// Private localhost projection, separate from the public GitHub and Lab schemas.
export const localStatusFreshnessMs = 60_000;
const timestamp = z.iso.datetime();
const nullableTime = timestamp.nullable();
const bytes = z.int().nonnegative();
const metadata = z.strictObject({
	status: z.enum(["fresh", "stale", "unavailable", "error", "unsupported"]),
	coverage: z.enum(["complete", "partial", "unknown"]),
	observedAt: nullableTime,
	fetchedAt: nullableTime,
	lastSuccessfulAt: nullableTime,
});
function fact<T extends z.ZodType, P extends "local-mac" | "local-ollama">(
	value: T,
	provenance: P,
) {
	return metadata.extend({
		provenance: z.literal(provenance),
		value: value.nullable(),
	});
}
const count = z.strictObject({ count: z.int().nonnegative() });
const memory = z
	.strictObject({ totalBytes: z.int().positive(), freeBytes: bytes })
	.refine((v) => v.freeBytes <= v.totalBytes);
const storage = z
	.strictObject({ capacityBytes: z.int().positive(), freeBytes: bytes })
	.refine((v) => v.freeBytes <= v.capacityBytes);

type Fact = z.infer<typeof metadata> & {
	value: unknown;
	provenance: "local-mac" | "local-ollama";
};
export function isLocalStatusFactCurrent(fact: Fact, serverTime: number) {
	if (
		!Number.isFinite(serverTime) ||
		fact.status !== "fresh" ||
		fact.coverage !== "complete" ||
		fact.value === null ||
		fact.value === undefined ||
		!fact.fetchedAt ||
		!fact.lastSuccessfulAt ||
		!fact.observedAt
	)
		return false;
	const fetched = Date.parse(fact.fetchedAt);
	const success = Date.parse(fact.lastSuccessfulAt);
	const observed = Date.parse(fact.observedAt);
	return (
		Number.isFinite(fetched) &&
		Number.isFinite(success) &&
		Number.isFinite(observed) &&
		observed <= success &&
		success === fetched &&
		fetched <= serverTime &&
		serverTime - observed < localStatusFreshnessMs
	);
}

export const localStatusSnapshot = z
	.strictObject({
		schemaVersion: z.literal(1),
		source: z.literal("local-mac-ollama"),
		generatedAt: timestamp,
		mac: fact(z.strictObject({ online: z.literal(true) }), "local-mac"),
		// One-minute system load average, not percent CPU utilization.
		cpu: fact(z.strictObject({ load1: z.number().nonnegative() }), "local-mac"),
		// Node os.freemem is free memory, not macOS memory pressure/available RAM.
		memory: fact(memory, "local-mac"),
		// One local filesystem observation; not a disk inventory or NAS total.
		storage: fact(storage, "local-mac"),
		// Only a positively validated local Ollama response proves reachability.
		ollama: fact(
			z.strictObject({ reachable: z.literal(true) }),
			"local-ollama",
		),
		installedModels: fact(count, "local-ollama"),
		runningModels: fact(count, "local-ollama"),
	})
	.superRefine((snapshot, ctx) => {
		const now = Date.parse(snapshot.generatedAt);
		for (const key of [
			"mac",
			"cpu",
			"memory",
			"storage",
			"ollama",
			"installedModels",
			"runningModels",
		] as const) {
			const f = snapshot[key];
			const fail = (message: string) =>
				ctx.addIssue({ code: "custom", path: [key], message });
			for (const field of [
				"observedAt",
				"fetchedAt",
				"lastSuccessfulAt",
			] as const) {
				if (f[field] !== null && Date.parse(f[field]) > now)
					fail("Future observation timestamp");
			}
			if (
				f.lastSuccessfulAt &&
				(!f.fetchedAt ||
					Date.parse(f.lastSuccessfulAt) > Date.parse(f.fetchedAt))
			)
				fail("Successful retrieval cannot follow latest retrieval attempt");
			if (
				f.observedAt &&
				(!f.lastSuccessfulAt ||
					Date.parse(f.observedAt) > Date.parse(f.lastSuccessfulAt))
			)
				fail("Observation cannot follow last successful retrieval");
			if (f.status === "fresh") {
				if (!isLocalStatusFactCurrent(f, now))
					fail("Fresh fact requires complete current evidence and value");
			} else if (f.value !== null)
				fail("Non-fresh fact must withhold its value");
			if (f.status === "unsupported" && f.coverage !== "unknown")
				fail("Unsupported fact cannot assert coverage");
		}
	});

export type LocalStatusSnapshot = z.infer<typeof localStatusSnapshot>;
export function parseLocalStatusSnapshot(input: unknown): LocalStatusSnapshot {
	return localStatusSnapshot.parse(input);
}
