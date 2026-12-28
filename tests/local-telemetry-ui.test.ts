import assert from "node:assert/strict";
import { test } from "node:test";
import {
	displayGiB,
	isLocalTelemetryPage,
	type LocalReceipt,
	localEndpoint,
	localReceiptTime,
	presentLocalFact,
	readLocalSnapshot,
} from "../src/local-state.ts";
import {
	type LocalStatusSnapshot,
	localStatusFreshnessMs,
} from "../src/local-telemetry-contract.ts";

const now = Date.parse("2026-01-12T01:00:00.000Z");
const iso = (ms = now) => new Date(ms).toISOString();
const GiB = 2 ** 30;
function fact<T, P extends "local-mac" | "local-ollama">(
	value: T,
	provenance: P,
	time = now,
) {
	return {
		status: "fresh" as const,
		coverage: "complete" as const,
		provenance,
		observedAt: iso(time),
		fetchedAt: iso(time),
		lastSuccessfulAt: iso(time),
		value,
	};
}
function fixture(time = now): LocalStatusSnapshot {
	return {
		schemaVersion: 1,
		source: "local-mac-ollama",
		generatedAt: iso(time),
		mac: fact({ online: true as const }, "local-mac", time),
		cpu: fact({ load1: 1.25 }, "local-mac", time),
		memory: fact(
			{ totalBytes: 48 * GiB, freeBytes: 8 * GiB },
			"local-mac",
			time,
		),
		storage: fact(
			{ capacityBytes: 1000 * GiB, freeBytes: 100 * GiB },
			"local-mac",
			time,
		),
		ollama: fact({ reachable: true as const }, "local-ollama", time),
		installedModels: fact({ count: 3 }, "local-ollama", time),
		runningModels: fact({ count: 0 }, "local-ollama", time),
	};
}
const receipt: LocalReceipt = {
	snapshot: fixture(),
	receivedWall: now,
	receivedMonotonic: 100,
};

test("only positive observed reachability and explicit observed counts are current", () => {
	const s = fixture();
	assert.equal(presentLocalFact(s.mac, now).value?.online, true);
	assert.equal(presentLocalFact(s.ollama, now).value?.reachable, true);
	assert.equal(presentLocalFact(s.runningModels, now).value?.count, 0);
	assert.equal(presentLocalFact(s.installedModels, now).value?.count, 3);
	assert.equal(presentLocalFact(s.cpu, now).value?.load1, 1.25);
	assert.equal(presentLocalFact(s.memory, now).value?.freeBytes, 8 * GiB);
	assert.equal(presentLocalFact(s.storage, now).value?.freeBytes, 100 * GiB);
});

test("each stale/partial/unsupported/failure remains null, never inferred zero or offline", () => {
	const s = fixture();
	const unknown = (
		status: "stale" | "unavailable" | "error" | "unsupported",
	) => ({ ...s.runningModels, status, value: null });
	for (const status of [
		"stale",
		"unavailable",
		"error",
		"unsupported",
	] as const)
		assert.deepEqual(presentLocalFact(unknown(status), now), {
			status,
			value: null,
		});
	assert.deepEqual(
		presentLocalFact({ ...unknown("unavailable"), coverage: "partial" }, now),
		{ status: "partial", value: null },
	);
	assert.equal(presentLocalFact(s.ollama, null).value, null);
	assert.equal(
		presentLocalFact(s.mac, now + localStatusFreshnessMs).value,
		null,
	);
});

test("observed time expires independently of a newly generated envelope, with monotonic clock and rollback guard", () => {
	assert.equal(localReceiptTime(receipt, now + 10, 110), now + 10);
	assert.equal(
		localReceiptTime(
			receipt,
			now + localStatusFreshnessMs,
			100 + localStatusFreshnessMs,
		),
		null,
	);
	assert.equal(localReceiptTime(receipt, now - 5001, 100), null);
	assert.equal(localReceiptTime(receipt, now, 99), null);
	assert.equal(
		localReceiptTime({ ...receipt, snapshot: fixture(now + 5001) }, now, 100),
		null,
	);
	const staleFact = {
		...fixture().cpu,
		observedAt: iso(now - localStatusFreshnessMs),
	};
	assert.equal(presentLocalFact(staleFact, now).value, null);
});

test("free bytes conversion does not show tiny nonzero amounts as observed zero", () => {
	assert.equal(displayGiB(0), "0.0");
	assert.equal(displayGiB(1), "<0.1");
	assert.equal(displayGiB(8 * GiB), "8.0");
});

const json = (value: unknown) =>
	new Response(JSON.stringify(value), {
		headers: { "content-type": "application/json" },
	});

test("transport fixed local anonymous GET, no query, credentials, redirects or caching", async () => {
	const signal = new AbortController().signal;
	const value = fixture(Date.now());
	const read = await readLocalSnapshot(signal, async (input, init) => {
		assert.equal(input, localEndpoint);
		assert.equal(init?.method, "GET");
		assert.equal(init?.signal, signal);
		assert.equal(init?.credentials, "omit");
		assert.equal(init?.redirect, "error");
		assert.equal(init?.cache, "no-store");
		assert.equal(init?.referrerPolicy, "no-referrer");
		assert.equal(init?.body, undefined);
		return json(value);
	});
	assert.deepEqual(read.snapshot, value);
});

test("transport withholds malformed, oversized, identity-bearing, wrong source or expired data", async () => {
	const fresh = fixture(Date.now());
	const invalid = [
		new Response(null, { status: 503 }),
		new Response("bad content"),
		new Response("{", { headers: { "content-type": "application/json" } }),
		json({ ...fresh, source: "github-public" }),
		json({ ...fresh, hostname: "fixture-secret" }),
		json({
			...fresh,
			runningModels: {
				...fresh.runningModels,
				value: { count: 1, name: "fixture-secret" },
			},
		}),
		json({
			...fresh,
			ollama: { ...fresh.ollama, value: { reachable: false } },
		}),
		json(fixture(Date.now() - localStatusFreshnessMs - 1_000)),
		new Response("x".repeat(32_769), {
			headers: { "content-type": "application/json" },
		}),
	];
	for (const res of invalid)
		await assert.rejects(
			readLocalSnapshot(new AbortController().signal, async () => res),
		);
});

test("local entry admits numeric loopback HTTP only, rejecting accidental hosting", () => {
	assert.equal(isLocalTelemetryPage("http:", "127.0.0.1"), true);
	for (const [protocol, hostname] of [
		["https:", "127.0.0.1"],
		["http:", "localhost"],
		["http:", "::1"],
		["http:", "127.0.0.1.example.test"],
		["https:", "example.test"],
		["file:", ""],
	])
		assert.equal(isLocalTelemetryPage(protocol, hostname), false);
});
