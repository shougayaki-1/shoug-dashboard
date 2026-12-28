import { z } from "zod";

// This separate, public-only envelope must never widen the Phase 01 demo schema.
export const publicGitHubRepository = "shougayaki-1/shoug-dashboard" as const;
// One planned 15-minute provider poll plus 5 minutes of tolerance. A reported
// failure still withholds its value immediately, regardless of the last success.
export const publicGitHubFreshnessMs = 20 * 60 * 1000;
const timestamp = z.iso.datetime();
const nullableTime = timestamp.nullable();
const count = z.int().nonnegative();
const observedFact = z.strictObject({
	status: z.enum(["fresh", "stale", "unavailable", "error"]),
	coverage: z.enum(["complete", "partial", "unknown"]),
	provenance: z.literal("github-public-api"),
	observedAt: nullableTime,
	fetchedAt: nullableTime,
	lastSuccessfulAt: nullableTime,
});
function fact<T extends z.ZodType>(value: T) {
	return observedFact.extend({ value: value.nullable() });
}
const issueValue = z.strictObject({ open: count });
const pullValue = z
	.strictObject({ open: count, draft: count })
	.refine((v) => v.draft <= v.open);
const ciValue = z.strictObject({
	state: z.enum(["success", "failure", "pending", "cancelled", "unknown"]),
	headSha: z.string().regex(/^[a-f0-9]{40}$/),
	runId: z.int().positive(),
	runUpdatedAt: timestamp,
	// The run's head SHA is not an independently verified current main HEAD.
	headVerified: z.literal(false),
});

type FactMetadata = z.infer<typeof observedFact> & { value: unknown };
export function isPublicGitHubFactCurrent(
	fact: FactMetadata,
	serverTime: number,
) {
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
		serverTime - success < publicGitHubFreshnessMs
	);
}

export const publicGitHubSnapshot = z
	.strictObject({
		schemaVersion: z.literal(1),
		source: z.literal("github-public"),
		repository: z.literal(publicGitHubRepository),
		generatedAt: timestamp,
		issues: fact(issueValue),
		prs: fact(pullValue),
		ci: fact(ciValue),
	})
	.superRefine((snapshot, ctx) => {
		const now = Date.parse(snapshot.generatedAt);
		for (const key of ["issues", "prs", "ci"] as const) {
			const f = snapshot[key];
			const check = (message: string) =>
				ctx.addIssue({ code: "custom", path: [key], message });
			for (const field of [
				"observedAt",
				"fetchedAt",
				"lastSuccessfulAt",
			] as const) {
				const value = f[field];
				if (value !== null && Date.parse(value) > now)
					check("Future observation timestamp");
			}
			if (
				f.lastSuccessfulAt &&
				(!f.fetchedAt ||
					Date.parse(f.lastSuccessfulAt) > Date.parse(f.fetchedAt))
			)
				check("Successful retrieval cannot follow latest retrieval attempt");
			if (
				f.observedAt &&
				(!f.lastSuccessfulAt ||
					Date.parse(f.observedAt) > Date.parse(f.lastSuccessfulAt))
			)
				check("Observation cannot follow last successful retrieval");
			if (f.status === "fresh") {
				if (!isPublicGitHubFactCurrent(f, now))
					check("Fresh fact requires complete current evidence and value");
			} else if (f.value !== null)
				check("Non-fresh fact must withhold its value");
		}
		if (
			snapshot.ci.value &&
			snapshot.ci.value.runUpdatedAt !== snapshot.ci.observedAt
		)
			ctx.addIssue({
				code: "custom",
				path: ["ci", "value", "runUpdatedAt"],
				message: "CI observation must match run timestamp",
			});
	});

export type PublicGitHubSnapshot = z.infer<typeof publicGitHubSnapshot>;
export function parsePublicGitHubSnapshot(
	input: unknown,
): PublicGitHubSnapshot {
	return publicGitHubSnapshot.parse(input);
}
