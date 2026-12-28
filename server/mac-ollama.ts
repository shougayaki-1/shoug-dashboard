import { statfs } from "node:fs/promises";
import { request } from "node:http";
import { freemem, loadavg, platform, totalmem } from "node:os";
import {
	isLocalStatusFactCurrent,
	type LocalStatusSnapshot,
	parseLocalStatusSnapshot,
} from "../src/local-telemetry-contract.ts";

export const localTelemetryPollMs = 15_000;
const timeoutMs = 2_000;
const maxBytes = 2 * 1024 * 1024;
const maxModelEntries = 1024;
type Snapshot = LocalStatusSnapshot;
type MacRead = {
	isMac: boolean;
	load1?: unknown;
	totalBytes?: unknown;
	freeBytes?: unknown;
	storage?: { capacityBytes: unknown; freeBytes: unknown };
};
type OllamaRead = { reachable: true; count: number } | null;
type Fact<T, P extends "local-mac" | "local-ollama"> = {
	status: "fresh" | "stale" | "unavailable" | "error" | "unsupported";
	coverage: "complete" | "partial" | "unknown";
	provenance: P;
	observedAt: string | null;
	fetchedAt: string | null;
	lastSuccessfulAt: string | null;
	value: T | null;
};
function initial<T, P extends "local-mac" | "local-ollama">(
	provenance: P,
	status: Fact<T, P>["status"] = "unavailable",
): Fact<T, P> {
	return {
		status,
		coverage: "unknown",
		provenance,
		observedAt: null,
		fetchedAt: null,
		lastSuccessfulAt: null,
		value: null,
	};
}
function positiveBytes(v: unknown): v is number {
	return typeof v === "number" && Number.isSafeInteger(v) && v > 0;
}
function count(v: unknown): v is number {
	return typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
}
function iso(t: number) {
	return new Date(t).toISOString();
}
function measured<T, P extends "local-mac" | "local-ollama">(
	prior: Fact<T, P>,
	value: T | null,
	t: number,
	status: "unavailable" | "error" = "error",
): Fact<T, P> {
	const at = iso(t);
	return value === null
		? { ...prior, status, coverage: "unknown", fetchedAt: at, value: null }
		: {
				status: "fresh",
				coverage: "complete",
				provenance: prior.provenance,
				observedAt: at,
				fetchedAt: at,
				lastSuccessfulAt: at,
				value,
			};
}

// Fixed root filesystem only; no traversal, user paths, host identity, or shell.
// A timeout never starts another outstanding native statfs operation.
function nativeMacReader() {
	let pendingStorage: Promise<MacRead["storage"]> | undefined;
	return async (): Promise<MacRead> => {
		if (platform() !== "darwin") return { isMac: false };
		const result: MacRead = { isMac: true };
		try {
			result.load1 = loadavg()[0];
		} catch {
			/* independently unknown */
		}
		try {
			result.totalBytes = totalmem();
			result.freeBytes = freemem();
		} catch {
			/* independently unknown */
		}
		if (!pendingStorage) {
			pendingStorage = statfs("/", { bigint: true })
				.then((s) => {
					const capacity = s.blocks * s.bsize;
					const free = s.bavail * s.bsize;
					if (
						capacity <= 0n ||
						free < 0n ||
						free > capacity ||
						capacity > BigInt(Number.MAX_SAFE_INTEGER)
					)
						return undefined;
					return { capacityBytes: Number(capacity), freeBytes: Number(free) };
				})
				.catch(() => undefined)
				.finally(() => {
					pendingStorage = undefined;
				});
		} else {
			// A previously timed-out observation is not a new sample.
			return result;
		}
		let timer: ReturnType<typeof setTimeout> | undefined;
		try {
			result.storage = await Promise.race([
				pendingStorage,
				new Promise<undefined>((resolve) => {
					timer = setTimeout(() => resolve(undefined), timeoutMs);
				}),
			]);
		} finally {
			if (timer) clearTimeout(timer);
		}
		return result;
	};
}

export function parseModelCount(body: unknown): number {
	if (
		typeof body !== "object" ||
		body === null ||
		Array.isArray(body) ||
		!("models" in body) ||
		!Array.isArray(body.models) ||
		body.models.length > maxModelEntries ||
		body.models.some(
			(entry) =>
				typeof entry !== "object" || entry === null || Array.isArray(entry),
		)
	) {
		throw Error("Invalid local response");
	}
	// Both documented local endpoints return name and model as the same
	// identifier. Reject absent, conflicting, malformed, or duplicate rows
	// rather than presenting an invented count. These IDs remain transient.
	const seen = new Set<string>();
	for (const entry of body.models) {
		const name: unknown = entry.name;
		if (
			typeof name !== "string" ||
			name.length === 0 ||
			name.length > 512 ||
			/\s|\p{Cc}/u.test(name) ||
			entry.model !== name ||
			seen.has(name)
		)
			throw Error("Invalid local response");
		seen.add(name);
	}
	// Count only: no model names, IDs, configuration, or other response fields
	// leave the parser. The endpoint determines whether these entries are installed or running.
	return body.models.length;
}

// Direct loopback HTTP only. No DNS hostname, proxy agent, configurable URL,
// credentials, redirects, model invocation, or POST. Raw bodies are transient.
export function readOllamaCount(
	kind: "installed" | "running",
	requestLocal = request,
): Promise<OllamaRead> {
	return new Promise((resolve, reject) => {
		let done = false;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const finish = (value: OllamaRead, failed = false) => {
			if (done) return;
			done = true;
			if (timer) clearTimeout(timer);
			if (failed) reject(Error("Invalid local response"));
			else resolve(value);
		};
		const req = requestLocal(
			{
				protocol: "http:",
				hostname: "127.0.0.1",
				port: 11434,
				path: kind === "installed" ? "/api/tags" : "/api/ps",
				method: "GET",
				agent: false,
				headers: { Accept: "application/json" },
			},
			(res) => {
				if (done) {
					res.destroy();
					return;
				}
				const length = res.headers["content-length"];
				if (
					res.statusCode !== 200 ||
					res.headers["content-type"]?.split(";")[0]?.trim() !==
						"application/json" ||
					(length !== undefined &&
						(!/^\d+$/.test(length) || Number(length) > maxBytes))
				) {
					finish(null, true);
					res.destroy();
					return;
				}
				const decoder = new TextDecoder("utf-8", { fatal: true });
				let text = "";
				let bytes = 0;
				res.on("data", (chunk: Buffer) => {
					if (done) return;
					bytes += chunk.length;
					try {
						if (bytes > maxBytes) throw Error("Oversized local response");
						text += decoder.decode(chunk, { stream: true });
					} catch {
						finish(null, true);
						res.destroy();
					}
				});
				res.once("error", () => finish(null, true));
				res.once("aborted", () => finish(null, true));
				res.once("end", () => {
					if (done) return;
					try {
						finish({
							reachable: true,
							count: parseModelCount(JSON.parse(text + decoder.decode())),
						});
					} catch {
						finish(null, true);
					}
				});
			},
		);
		req.once("error", () => finish(null));
		timer = setTimeout(() => {
			finish(null);
			req.destroy();
		}, timeoutMs);
		req.end();
	});
}

export function createMacOllamaCollector({
	readMac = nativeMacReader(),
	readOllama = readOllamaCount,
	now = Date.now,
	monotonicNow = () => performance.now(),
}: {
	readMac?: () => Promise<MacRead>;
	readOllama?: (kind: "installed" | "running") => Promise<OllamaRead>;
	now?: () => number;
	monotonicNow?: () => number;
} = {}) {
	let mac: Snapshot["mac"] = initial("local-mac");
	let cpu: Snapshot["cpu"] = initial("local-mac");
	let memory: Snapshot["memory"] = initial("local-mac");
	let storage: Snapshot["storage"] = initial("local-mac");
	let ollama: Snapshot["ollama"] = initial("local-ollama");
	let runningModels: Snapshot["runningModels"] = initial("local-ollama");
	let installedModels: Snapshot["installedModels"] = initial("local-ollama");
	let latestWall = 0;
	let latestElapsed = 0;
	let invalidClock = false;
	let nextPoll = 0;
	let inflight: Promise<Snapshot> | undefined;
	function clock() {
		const t = now();
		const m = monotonicNow();
		if (
			!Number.isSafeInteger(t) ||
			t < latestWall ||
			t > 8.64e15 ||
			!Number.isFinite(m) ||
			m < latestElapsed ||
			m < 0 ||
			m > Number.MAX_SAFE_INTEGER
		) {
			invalidClock = true;
			return latestWall;
		}
		latestWall = t;
		latestElapsed = m;
		return t;
	}
	async function collect() {
		// One sample per source. Failure in Ollama does not conceal Mac facts.
		const results = await Promise.allSettled([
			Promise.resolve().then(readMac),
			Promise.resolve().then(() => readOllama("running")),
			Promise.resolve().then(() => readOllama("installed")),
		]);
		const at = clock();
		const [m, o, i] = results;
		const value = m.status === "fulfilled" ? m.value : null;
		const isMac = value?.isMac === true;
		mac = measured(
			mac,
			isMac ? { online: true } : null,
			at,
			value?.isMac === false ? "unavailable" : "error",
		);
		const load1 = value?.load1;
		cpu = measured(
			cpu,
			isMac && typeof load1 === "number" && Number.isFinite(load1) && load1 >= 0
				? { load1 }
				: null,
			at,
		);
		const memTotal = value?.totalBytes;
		const memFree = value?.freeBytes;
		memory = measured(
			memory,
			isMac && positiveBytes(memTotal) && count(memFree) && memFree <= memTotal
				? { totalBytes: memTotal, freeBytes: memFree }
				: null,
			at,
		);
		const capacity = value?.storage?.capacityBytes;
		const free = value?.storage?.freeBytes;
		storage = measured(
			storage,
			isMac && positiveBytes(capacity) && count(free) && free <= capacity
				? { capacityBytes: capacity, freeBytes: free }
				: null,
			at,
		);
		function valid(result: PromiseSettledResult<OllamaRead>) {
			return result.status === "fulfilled" &&
				result.value?.reachable === true &&
				count(result.value.count) &&
				result.value.count <= maxModelEntries
				? result.value
				: null;
		}
		function failure(result: PromiseSettledResult<OllamaRead>) {
			return result.status === "fulfilled" && result.value === null
				? "unavailable"
				: "error";
		}
		const running = valid(o),
			installed = valid(i);
		ollama = measured(
			ollama,
			running || installed ? { reachable: true } : null,
			at,
			failure(o) === "unavailable" && failure(i) === "unavailable"
				? "unavailable"
				: "error",
		);
		runningModels = measured(
			runningModels,
			running ? { count: running.count } : null,
			at,
			failure(o),
		);
		installedModels = measured(
			installedModels,
			installed ? { count: installed.count } : null,
			at,
			failure(i),
		);
	}
	function snapshot(): Snapshot {
		const t = clock();
		function age<T, P extends "local-mac" | "local-ollama">(
			fact: Fact<T, P>,
		): Fact<T, P> {
			return fact.status === "fresh" &&
				(invalidClock || !isLocalStatusFactCurrent(fact, t))
				? { ...fact, status: "stale", value: null }
				: fact;
		}
		return parseLocalStatusSnapshot({
			schemaVersion: 1,
			source: "local-mac-ollama",
			generatedAt: iso(t),
			mac: age(mac),
			cpu: age(cpu),
			memory: age(memory),
			storage: age(storage),
			ollama: age(ollama),
			runningModels: age(runningModels),
			installedModels: age(installedModels),
		});
	}
	return {
		getSnapshot(): Promise<Snapshot> {
			if (inflight) return inflight;
			clock();
			if (invalidClock || latestElapsed < nextPoll)
				return Promise.resolve(snapshot());
			nextPoll = latestElapsed + localTelemetryPollMs;
			inflight = collect()
				.then(snapshot)
				.finally(() => {
					inflight = undefined;
				});
			return inflight;
		},
	};
}
