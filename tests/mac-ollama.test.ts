import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import type { request } from "node:http";
import { test } from "node:test";
import {
	createMacOllamaCollector,
	localTelemetryPollMs,
	parseModelCount,
	readOllamaCount,
} from "../server/mac-ollama.ts";

const start = Date.parse("2026-12-28T00:00:00Z");
const goodMac = async () => ({
	isMac: true,
	load1: 1.25,
	totalBytes: 1000,
	freeBytes: 0,
	storage: { capacityBytes: 4000, freeBytes: 200 },
});
const goodOllama = async (kind: "installed" | "running") => ({
	reachable: true as const,
	count: kind === "installed" ? 3 : 0,
});
function fixture(mac = goodMac, ollama = goodOllama) {
	let wall = start,
		mono = 0,
		macCalls = 0;
	const ollamaCalls: string[] = [];
	const client = createMacOllamaCollector({
		now: () => wall,
		monotonicNow: () => mono,
		readMac: () => {
			macCalls++;
			return mac();
		},
		readOllama: (kind) => {
			ollamaCalls.push(kind);
			return ollama(kind);
		},
	});
	return {
		client,
		ollamaCalls,
		macCalls: () => macCalls,
		tick(ms = localTelemetryPollMs) {
			wall += ms;
			mono += ms;
		},
		jumpWall(ms: number) {
			wall += ms;
		},
		setMono(n: number) {
			mono = n;
		},
	};
}
test("Mac and aggregate-only independent Ollama observations preserve explicit zero", async () => {
	const f = fixture();
	const s = await f.client.getSnapshot();
	assert.deepEqual(s.mac.value, { online: true });
	assert.deepEqual(s.cpu.value, { load1: 1.25 });
	assert.deepEqual(s.memory.value, { totalBytes: 1000, freeBytes: 0 });
	assert.deepEqual(s.storage.value, { capacityBytes: 4000, freeBytes: 200 });
	assert.deepEqual(s.ollama.value, { reachable: true });
	assert.deepEqual(s.installedModels.value, { count: 3 });
	assert.deepEqual(s.runningModels.value, { count: 0 });
	assert.deepEqual(f.ollamaCalls.sort(), ["installed", "running"]);
	assert.equal(f.macCalls(), 1);
});
test("model count parser emits no identifiers and rejects malformed/oversized list", () => {
	assert.equal(
		parseModelCount({
			models: [
				{
					name: "secret",
					model: "secret",
					digest: "secret",
					details: { prompt: "secret" },
				},
			],
		}),
		1,
	);
	assert.equal(parseModelCount({ models: [] }), 0);
	assert.equal(
		parseModelCount({
			models: [
				{ name: "namespace/a:tag", model: "namespace/a:tag", digest: "same" },
				{ name: "namespace/b:tag", model: "namespace/b:tag", digest: "same" },
			],
		}),
		2,
	);
	for (const v of [
		null,
		{},
		{ models: [null] },
		{ models: ["secret"] },
		{ models: [{}] },
		{ models: [{ name: "only-name" }] },
		{ models: [{ model: "only-model" }] },
		{ models: [{ name: "", model: "" }] },
		{ models: [{ name: "a b", model: "a b" }] },
		{ models: [{ name: "a".repeat(513), model: "a".repeat(513) }] },
		{ models: [{ name: "a", model: "b" }] },
		{
			models: [
				{ name: "a", model: "a" },
				{ name: "a", model: "a" },
			],
		},
		{ models: Array(1025).fill({}) },
	])
		assert.throws(() => parseModelCount(v));
});
test("partial invalid host metrics do not conceal remaining data", async () => {
	const c = createMacOllamaCollector({
		readMac: async () => ({
			isMac: true,
			load1: NaN,
			totalBytes: 1000,
			freeBytes: 1001,
			storage: { capacityBytes: 100, freeBytes: 101 },
		}),
		readOllama: goodOllama,
	});
	const s = await c.getSnapshot();
	assert.equal(s.mac.status, "fresh");
	for (const f of [s.cpu, s.memory, s.storage]) {
		assert.equal(f.status, "error");
		assert.equal(f.value, null);
	}
	assert.deepEqual(s.installedModels.value, { count: 3 });
});
test("separate source failures, reachability not fabricated offline or counts", async () => {
	const c = createMacOllamaCollector({
		readMac: async () => {
			throw Error("private");
		},
		readOllama: async (kind) =>
			kind === "installed" ? null : { reachable: true, count: 0 },
	});
	const s = await c.getSnapshot();
	assert.equal(s.mac.value, null);
	assert.equal(s.installedModels.status, "unavailable");
	assert.equal(s.installedModels.value, null);
	assert.deepEqual(s.ollama.value, { reachable: true });
	assert.deepEqual(s.runningModels.value, { count: 0 });
	assert.doesNotMatch(JSON.stringify(s), /private/);
});
test("non-Mac is unavailable and invalid count does not produce zero", async () => {
	const c = createMacOllamaCollector({
		readMac: async () => ({ isMac: false }),
		readOllama: async () => ({ reachable: true, count: -1 }),
	});
	const s = await c.getSnapshot();
	assert.equal(s.mac.status, "unavailable");
	assert.equal(s.ollama.value, null);
	assert.equal(s.runningModels.value, null);
	assert.equal(s.installedModels.value, null);
});
test("singleflight, monotonic cadence and wall-forward expiration", async () => {
	const f = fixture();
	const first = f.client.getSnapshot();
	assert.equal(first, f.client.getSnapshot());
	await first;
	f.jumpWall(24 * 60 * 60_000);
	assert.equal((await f.client.getSnapshot()).storage.value, null);
	assert.equal(f.macCalls(), 1);
	f.tick(localTelemetryPollMs - 1);
	await f.client.getSnapshot();
	assert.equal(f.macCalls(), 1);
	f.tick(1);
	await f.client.getSnapshot();
	assert.equal(f.macCalls(), 2);
	assert.equal(f.ollamaCalls.length, 4);
});
test("clock rollback or invalid monotonic permanently prevents requests and values", async () => {
	for (const bad of [NaN, Infinity, -1, 1]) {
		const f = fixture();
		await f.client.getSnapshot();
		f.tick();
		await f.client.getSnapshot();
		f.setMono(bad);
		assert.equal((await f.client.getSnapshot()).memory.value, null);
		f.setMono(1000000);
		assert.equal((await f.client.getSnapshot()).memory.value, null);
		assert.equal(f.macCalls(), 2);
	}
	const f = fixture();
	await f.client.getSnapshot();
	f.jumpWall(-1);
	assert.equal((await f.client.getSnapshot()).mac.value, null);
	assert.equal(f.macCalls(), 1);
});
test("latest read failure withholds prior successful value immediately", async () => {
	let run = 0;
	const f = fixture(goodMac, async (kind) => {
		if (run) throw Error("private");
		return goodOllama(kind);
	});
	await f.client.getSnapshot();
	run++;
	f.tick();
	const s = await f.client.getSnapshot();
	assert.equal(s.runningModels.value, null);
	assert.equal(s.installedModels.value, null);
	assert.equal(s.ollama.value, null);
	assert.equal(s.runningModels.lastSuccessfulAt, new Date(start).toISOString());
	assert.equal(
		s.runningModels.fetchedAt,
		new Date(start + localTelemetryPollMs).toISOString(),
	);
});

test("fixed direct loopback request, no credential, redirect or unbounded body", async () => {
	for (const kind of ["installed", "running"] as const) {
		for (const mode of [
			"ok",
			"redirect",
			"oversize",
			"stream",
			"malformed",
			"aborted",
			"disconnect",
		] as const) {
			let destroyed = false;
			let calls = 0;
			const req = new EventEmitter() as EventEmitter & {
				end: () => void;
				destroy: () => void;
			};
			const mock = ((
				options: Record<string, unknown>,
				cb: (res: EventEmitter) => void,
			) => {
				calls++;
				assert.deepEqual(options, {
					protocol: "http:",
					hostname: "127.0.0.1",
					port: 11434,
					path: kind === "installed" ? "/api/tags" : "/api/ps",
					method: "GET",
					agent: false,
					headers: { Accept: "application/json" },
				});
				req.destroy = () => {
					destroyed = true;
				};
				req.end = () => {
					if (mode === "disconnect") {
						req.emit("error", Error("private"));
						return;
					}
					const res = Object.assign(new EventEmitter(), {
						statusCode: mode === "redirect" ? 302 : 200,
						headers: {
							"content-type": "application/json",
							...(mode === "oversize" ? { "content-length": "9999999" } : {}),
						},
						destroy: () => {
							destroyed = true;
						},
					});
					cb(res);
					if (mode === "aborted") {
						res.emit("aborted");
						return;
					}
					res.emit(
						"data",
						mode === "stream"
							? Buffer.alloc(2 * 1024 * 1024 + 1)
							: Buffer.from(
									mode === "malformed"
										? "not json"
										: '{"models":[{"name":"private","model":"private"}]}',
								),
					);
					res.emit("end");
				};
				return req;
			}) as unknown as typeof request;
			if (mode === "ok")
				assert.deepEqual(await readOllamaCount(kind, mock), {
					reachable: true,
					count: 1,
				});
			else if (mode === "disconnect")
				assert.equal(await readOllamaCount(kind, mock), null);
			else
				await assert.rejects(() => readOllamaCount(kind, mock), {
					message: "Invalid local response",
				});
			assert.equal(calls, 1);
			if (["redirect", "oversize", "stream"].includes(mode))
				assert.equal(destroyed, true);
		}
	}
});
