import assert from "node:assert/strict";
import { test } from "node:test";
import { snapshot as demoContract } from "../src/domain.ts";
import { fixture } from "../src/fixtures.ts";
import {
	isLocalStatusFactCurrent,
	type LocalStatusSnapshot,
	localStatusFreshnessMs,
	localStatusSnapshot,
	parseLocalStatusSnapshot,
} from "../src/local-telemetry-contract.ts";
import { publicGitHubSnapshot } from "../src/public-github-contract.ts";

const now = Date.parse("2026-01-12T01:00:00Z");
const iso = (ms = now) => new Date(ms).toISOString();
function fresh<T, P extends "local-mac" | "local-ollama">(
	value: T,
	provenance: P,
) {
	return {
		status: "fresh" as const,
		coverage: "complete" as const,
		observedAt: iso(),
		fetchedAt: iso(),
		lastSuccessfulAt: iso(),
		provenance,
		value,
	};
}
function sample(): LocalStatusSnapshot {
	return {
		schemaVersion: 1,
		source: "local-mac-ollama",
		generatedAt: iso(),
		mac: fresh({ online: true }, "local-mac"),
		cpu: fresh({ load1: 1.25 }, "local-mac"),
		memory: fresh({ totalBytes: 1000, freeBytes: 0 }, "local-mac"),
		storage: fresh({ capacityBytes: 1000, freeBytes: 251 }, "local-mac"),
		ollama: fresh({ reachable: true }, "local-ollama"),
		installedModels: fresh({ count: 2 }, "local-ollama"),
		runningModels: fresh({ count: 0 }, "local-ollama"),
	};
}
test("local envelope is independent of Lab and public GitHub", () => {
	const value = sample();
	assert.deepEqual(parseLocalStatusSnapshot(value), value);
	assert.equal(demoContract.safeParse(value).success, false);
	assert.equal(localStatusSnapshot.safeParse(fixture("normal")).success, false);
	assert.equal(publicGitHubSnapshot.safeParse(value).success, false);
	for (const extra of [
		{ hostname: "fixture" },
		{ path: "/fixture" },
		{ demo: false },
		{ approvalCount: 0 },
		{ source: "github-public" },
	])
		assert.equal(
			localStatusSnapshot.safeParse({ ...value, ...extra }).success,
			false,
		);
});
test("unavailable, partial, stale, error and unsupported never emit presumed zero", () => {
	for (const status of [
		"stale",
		"unavailable",
		"error",
		"unsupported",
	] as const) {
		const value = sample();
		value.runningModels.status = status;
		if (status === "unsupported") value.runningModels.coverage = "unknown";
		assert.equal(localStatusSnapshot.safeParse(value).success, false);
		value.runningModels.value = null;
		assert.equal(localStatusSnapshot.safeParse(value).success, true);
		assert.equal(isLocalStatusFactCurrent(value.runningModels, now), false);
		assert.equal(value.installedModels.value?.count, 2);
	}
	const value = sample();
	value.installedModels.coverage = "partial";
	assert.equal(localStatusSnapshot.safeParse(value).success, false);
	value.installedModels.value = null;
	assert.equal(localStatusSnapshot.safeParse(value).success, false);
	value.installedModels.status = "unavailable";
	assert.equal(localStatusSnapshot.safeParse(value).success, true);
});
test("only genuine positive Mac and Ollama evidence or null; no fabricated offline", () => {
	const value = sample();
	for (const [key, replacement] of [
		["mac", { online: false }],
		["ollama", { reachable: false }],
		["mac", { online: true, name: "fixture" }],
		["ollama", { reachable: true, version: "fixture" }],
	] as const)
		assert.equal(
			localStatusSnapshot.safeParse({
				...value,
				[key]: { ...value[key], value: replacement },
			}).success,
			false,
		);
	value.ollama = {
		status: "unavailable",
		coverage: "unknown",
		observedAt: null,
		fetchedAt: null,
		lastSuccessfulAt: null,
		provenance: "local-ollama",
		value: null,
	};
	assert.equal(localStatusSnapshot.safeParse(value).success, true);
});
test("bounded freshness checks observation, last success and current request; old future and invalid times fail closed", () => {
	const cpu = sample().cpu;
	assert.equal(isLocalStatusFactCurrent(cpu, now), true);
	assert.equal(
		isLocalStatusFactCurrent(cpu, now + localStatusFreshnessMs - 1),
		true,
	);
	assert.equal(
		isLocalStatusFactCurrent(cpu, now + localStatusFreshnessMs),
		false,
	);
	assert.equal(isLocalStatusFactCurrent(cpu, now - 1), false);
	assert.equal(isLocalStatusFactCurrent(cpu, Number.NaN), false);
	const old = sample();
	old.cpu.observedAt = iso(now - localStatusFreshnessMs);
	assert.equal(localStatusSnapshot.safeParse(old).success, false);
	const future = sample();
	future.cpu.fetchedAt = iso(now + 1);
	assert.equal(localStatusSnapshot.safeParse(future).success, false);
	const invalid = sample();
	invalid.cpu.lastSuccessfulAt = null;
	assert.equal(localStatusSnapshot.safeParse(invalid).success, false);
});
test("metric units, safe integer ranges, source provenance and no raw personal fields", () => {
	const value = sample();
	for (const [key, replacement] of [
		["cpu", { load1: -1 }],
		["cpu", { load1: Infinity }],
		["cpu", { percent: 1 }],
		["memory", { totalBytes: 0, freeBytes: 0 }],
		["memory", { totalBytes: 1000, freeBytes: 1001 }],
		["storage", { capacityBytes: 1000, freeBytes: -1 }],
		["storage", { capacityBytes: 9007199254740992, freeBytes: 0 }],
		["storage", { capacityBytes: 1000, freeBytes: 1, path: "/fixture" }],
		["runningModels", { count: 1.5 }],
		["installedModels", { count: 2, names: ["fixture"] }],
	] as const)
		assert.equal(
			localStatusSnapshot.safeParse({
				...value,
				[key]: { ...value[key], value: replacement },
			}).success,
			false,
		);
	assert.equal(
		localStatusSnapshot.safeParse({
			...value,
			cpu: { ...value.cpu, provenance: "local-ollama" },
		}).success,
		false,
	);
});
