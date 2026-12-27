import assert from "node:assert/strict";
import { test } from "node:test";
import {
	type LiveReceipt,
	liveEndpoint,
	presentFact,
	readLiveSnapshot,
	receiptTime,
} from "../src/live-state.ts";
import {
	type PublicGitHubSnapshot,
	publicGitHubFreshnessMs,
	publicGitHubRepository,
} from "../src/public-github-contract.ts";

const now = Date.parse("2026-01-12T01:00:00.000Z");
const iso = (ms = now) => new Date(ms).toISOString();

function fact<T>(value: T, time = now) {
	return {
		status: "fresh" as const,
		coverage: "complete" as const,
		provenance: "github-public-api" as const,
		observedAt: iso(time),
		fetchedAt: iso(time),
		lastSuccessfulAt: iso(time),
		value,
	};
}
function fixture(time = now): PublicGitHubSnapshot {
	const run = iso(time - 3_600_000);
	return {
		schemaVersion: 1,
		source: "github-public",
		repository: publicGitHubRepository,
		generatedAt: iso(time),
		issues: fact({ open: 0 }, time),
		prs: fact({ open: 17, draft: 3 }, time),
		ci: {
			...fact(
				{
					state: "failure" as const,
					headSha: "a".repeat(40),
					runId: 1,
					runUpdatedAt: run,
					headVerified: false as const,
				},
				time,
			),
			observedAt: run,
		},
	};
}
const receipt: LiveReceipt = {
	snapshot: fixture(),
	receivedWall: now,
	receivedMonotonic: 100,
};

test("explicit fresh complete counts including zero and observed CI are visible", () => {
	const s = fixture();
	assert.deepEqual(presentFact(s.issues, now), {
		status: "current",
		value: { open: 0 },
	});
	assert.deepEqual(presentFact(s.prs, now), {
		status: "current",
		value: { open: 17, draft: 3 },
	});
	assert.equal(presentFact(s.ci, now).value?.state, "failure");
	assert.equal(presentFact(s.ci, now).value?.headVerified, false);
});

test("partial, stale, unavailable and failed values never become zero", () => {
	const s = fixture();
	for (const status of ["stale", "unavailable", "error"] as const)
		assert.deepEqual(presentFact({ ...s.issues, status }, now), {
			status,
			value: null,
		});
	assert.deepEqual(
		presentFact({ ...s.prs, status: "unavailable", coverage: "partial" }, now),
		{ status: "partial", value: null },
	);
	assert.equal(presentFact(s.issues, null).value, null);
	assert.equal(
		presentFact(s.issues, now + publicGitHubFreshnessMs).value,
		null,
	);
});

test("snapshot elapsed age, wall clock skew or rollback cannot extend validity", () => {
	assert.equal(receiptTime(receipt, now + 10, 110), now + 10);
	assert.equal(receiptTime(receipt, now, 100 + publicGitHubFreshnessMs), null);
	assert.equal(receiptTime(receipt, now, 99), null);
	assert.equal(receiptTime(receipt, now - 120_001, 100), null);
	assert.equal(
		receiptTime(receipt, now + publicGitHubFreshnessMs + 1, 100),
		null,
	);
	assert.equal(
		receiptTime({ ...receipt, snapshot: fixture(now + 120_001) }, now, 100),
		null,
	);
	assert.equal(receiptTime(receipt, Number.NaN, 100), null);
});

const json = (value: unknown) =>
	new Response(JSON.stringify(value), {
		headers: { "content-type": "application/json" },
	});

test("transport is fixed same-origin anonymous GET with no caching or redirect", async () => {
	const signal = new AbortController().signal;
	const response = fixture(Date.now());
	const r = await readLiveSnapshot(signal, async (input, init) => {
		assert.equal(input, liveEndpoint);
		assert.equal(init?.method, "GET");
		assert.equal(init?.credentials, "omit");
		assert.equal(init?.cache, "no-store");
		assert.equal(init?.redirect, "error");
		assert.equal(init?.referrerPolicy, "no-referrer");
		assert.equal(init?.signal, signal);
		assert.equal(init?.body, undefined);
		return json(response);
	});
	assert.deepEqual(r.snapshot, response);
});

test("transport rejects bad status, content, forged repository, extra fields and expired envelope", async () => {
	const fresh = fixture(Date.now());
	const inputs = [
		new Response(null, { status: 503 }),
		new Response("not json"),
		new Response("{", { headers: { "content-type": "application/json" } }),
		json({ ...fresh, repository: "different/repository" }),
		json({ ...fresh, approvals: 0 }),
		json(fixture(Date.now() - publicGitHubFreshnessMs - 1000)),
		new Response("x".repeat(32_769), {
			headers: { "content-type": "application/json" },
		}),
		new Response("{}", {
			headers: {
				"content-type": "application/json",
				"content-length": "32769",
			},
		}),
	];
	for (const response of inputs)
		await assert.rejects(
			readLiveSnapshot(new AbortController().signal, async () => response),
		);
});
