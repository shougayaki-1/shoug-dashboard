import assert from "node:assert/strict";
import { test } from "node:test";
import { snapshot as demoContract } from "../src/domain.ts";
import { fixture } from "../src/fixtures.ts";
import {
	isPublicGitHubFactCurrent,
	type PublicGitHubSnapshot,
	parsePublicGitHubSnapshot,
	publicGitHubFreshnessMs,
	publicGitHubRepository,
	publicGitHubSnapshot,
} from "../src/public-github-contract.ts";

const now = Date.parse("2026-01-12T01:00:00Z");
const iso = (ms = now) => new Date(ms).toISOString();
function fresh<T>(value: T) {
	return {
		status: "fresh" as const,
		coverage: "complete" as const,
		provenance: "github-public-api" as const,
		observedAt: iso(),
		fetchedAt: iso(),
		lastSuccessfulAt: iso(),
		value,
	};
}
function example(): PublicGitHubSnapshot {
	const runUpdatedAt = iso(now - 3600000);
	return {
		schemaVersion: 1,
		source: "github-public",
		repository: publicGitHubRepository,
		generatedAt: iso(),
		issues: fresh({ open: 0 }),
		prs: fresh({ open: 2, draft: 1 }),
		ci: {
			...fresh({
				state: "success",
				headSha: "a".repeat(40),
				runId: 123,
				runUpdatedAt,
				headVerified: false,
			}),
			observedAt: runUpdatedAt,
		},
	};
}

test("public GitHub and demo snapshots are separate strict contracts", () => {
	const value = example();
	assert.deepEqual(parsePublicGitHubSnapshot(value), value);
	assert.equal(demoContract.safeParse(value).success, false);
	assert.equal(
		publicGitHubSnapshot.safeParse(fixture("normal")).success,
		false,
	);
	for (const extra of [
		{ demo: true },
		{ approvals: 0 },
		{ projectProgress: 100 },
		{ source: "self-report" },
		{ repository: "other/private" },
	])
		assert.equal(
			publicGitHubSnapshot.safeParse({ ...value, ...extra }).success,
			false,
		);
});

test("unknown, partial, stale and failed facts cannot imply count zero", () => {
	for (const status of ["stale", "unavailable", "error"] as const) {
		const value = example();
		value.issues.status = status;
		assert.equal(publicGitHubSnapshot.safeParse(value).success, false);
		value.issues.value = null;
		assert.equal(publicGitHubSnapshot.safeParse(value).success, true);
		assert.equal(isPublicGitHubFactCurrent(value.issues, now), false);
	}
	for (const coverage of ["partial", "unknown"] as const) {
		const value = example();
		value.prs.coverage = coverage;
		assert.equal(publicGitHubSnapshot.safeParse(value).success, false);
		value.prs.value = null;
		assert.equal(publicGitHubSnapshot.safeParse(value).success, false);
		value.prs.status = "unavailable";
		assert.equal(publicGitHubSnapshot.safeParse(value).success, true);
	}
	const value = example();
	value.ci = {
		status: "unavailable",
		coverage: "unknown",
		provenance: "github-public-api",
		observedAt: null,
		fetchedAt: null,
		lastSuccessfulAt: null,
		value: null,
	};
	assert.equal(publicGitHubSnapshot.safeParse(value).success, true);
});

test("freshness expires at the exact retrieval TTL, not CI run age; future and invalid times fail closed", () => {
	const ci = example().ci;
	assert.equal(isPublicGitHubFactCurrent(ci, now), true);
	assert.equal(
		isPublicGitHubFactCurrent(ci, now + publicGitHubFreshnessMs - 1),
		true,
	);
	assert.equal(
		isPublicGitHubFactCurrent(ci, now + publicGitHubFreshnessMs),
		false,
	);
	assert.equal(isPublicGitHubFactCurrent(ci, now - 1), false);
	assert.equal(isPublicGitHubFactCurrent(ci, Number.NaN), false);
	const value = example();
	value.generatedAt = iso(now + publicGitHubFreshnessMs);
	assert.equal(publicGitHubSnapshot.safeParse(value).success, false);
	const future = example();
	future.issues.fetchedAt = iso(now + 1);
	assert.equal(publicGitHubSnapshot.safeParse(future).success, false);
	const invalid = example();
	invalid.issues.lastSuccessfulAt = null;
	assert.equal(publicGitHubSnapshot.safeParse(invalid).success, false);
});

test("count and run fields reject invalid or sensitive extras", () => {
	for (const v of [
		{ open: -1 },
		{ open: 1.5 },
		{ open: 9007199254740992 },
		{ open: 0, username: "fixture" },
	])
		assert.equal(
			publicGitHubSnapshot.safeParse({ ...example(), issues: fresh(v) })
				.success,
			false,
		);
	assert.equal(
		publicGitHubSnapshot.safeParse({
			...example(),
			prs: fresh({ open: 0, draft: 1 }),
		}).success,
		false,
	);
	const ci = example().ci;
	for (const extra of [
		{ headVerified: true },
		{ headSha: "unknown" },
		{ runId: 0 },
		{ runUpdatedAt: iso() },
		{ title: "fixture" },
	])
		assert.equal(
			publicGitHubSnapshot.safeParse({
				...example(),
				ci: { ...ci, value: { ...ci.value, ...extra } },
			}).success,
			false,
		);
});
