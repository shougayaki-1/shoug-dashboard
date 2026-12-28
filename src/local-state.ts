import {
	isLocalStatusFactCurrent,
	type LocalStatusSnapshot,
	localStatusFreshnessMs,
	localStatusSnapshot,
} from "./local-telemetry-contract.ts";

export const localEndpoint = "/api/v1/local-telemetry/snapshot";
export const localPollMs = 15_000;
export const localTimeoutMs = 5_000;
const maxBytes = 32_768;
// This is an actual localhost-only view sharing the host clock. A skew beyond
// a few seconds is not evidence of freshness; reject it rather than extend TTL.
const maxClockSkewMs = 5_000;

export type LocalReceipt = {
	snapshot: LocalStatusSnapshot;
	receivedWall: number;
	receivedMonotonic: number;
};
export type LocalState =
	| { state: "loading" | "offline" | "unavailable" | "blocked" }
	| { state: "ready"; receipt: LocalReceipt };

export function isLocalTelemetryPage(
	protocol: string,
	hostname: string,
): boolean {
	return protocol === "http:" && hostname === "127.0.0.1";
}

export function localReceiptTime(
	receipt: LocalReceipt,
	wall: number,
	monotonic: number,
): number | null {
	const generated = Date.parse(receipt.snapshot.generatedAt);
	const elapsed = monotonic - receipt.receivedMonotonic;
	if (
		![generated, wall, monotonic, receipt.receivedWall, elapsed].every(
			Number.isFinite,
		) ||
		elapsed < 0 ||
		generated > receipt.receivedWall + maxClockSkewMs ||
		wall < receipt.receivedWall + elapsed - maxClockSkewMs
	)
		return null;
	const now = Math.max(
		wall,
		generated + elapsed,
		receipt.receivedWall + elapsed,
	);
	return now - generated >= localStatusFreshnessMs ? null : now;
}

export type LocalFactStatus =
	| "current"
	| "partial"
	| "stale"
	| "unavailable"
	| "error"
	| "unsupported"
	| "unknown";
type Fact = LocalStatusSnapshot[
	| "mac"
	| "cpu"
	| "memory"
	| "storage"
	| "ollama"
	| "runningModels"
	| "installedModels"];

export function presentLocalFact<T extends Fact>(
	fact: T,
	now: number | null,
): { status: LocalFactStatus; value: T["value"] | null } {
	if (fact.status === "unsupported")
		return { status: "unsupported", value: null };
	if (fact.status === "error") return { status: "error", value: null };
	if (fact.status === "stale" || now === null)
		return { status: "stale", value: null };
	if (fact.coverage === "partial") return { status: "partial", value: null };
	if (fact.status === "unavailable")
		return { status: "unavailable", value: null };
	if (fact.coverage !== "complete") return { status: "unknown", value: null };
	return isLocalStatusFactCurrent(fact, now)
		? { status: "current", value: fact.value }
		: { status: "stale", value: null };
}

const gib = (bytes: number) => (bytes / 2 ** 30).toFixed(1);
export function displayGiB(bytes: number): string {
	// A nonzero byte count must not be presented as an observed zero.
	return bytes > 0 && Number(gib(bytes)) === 0 ? "<0.1" : gib(bytes);
}

export async function readLocalSnapshot(
	signal: AbortSignal,
	fetcher: typeof fetch = fetch,
): Promise<LocalReceipt> {
	const response = await fetcher(localEndpoint, {
		method: "GET",
		signal,
		credentials: "omit",
		cache: "no-store",
		redirect: "error",
		referrerPolicy: "no-referrer",
	});
	if (
		!response.ok ||
		response.redirected ||
		!/^application\/json(?:\s*;|$)/i.test(
			response.headers.get("content-type") ?? "",
		) ||
		Number(response.headers.get("content-length") ?? 0) > maxBytes ||
		!response.body
	)
		throw new Error("Local status response unavailable");
	const reader = response.body.getReader();
	const chunks: Uint8Array[] = [];
	let size = 0;
	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			size += value.byteLength;
			if (size > maxBytes) {
				await reader.cancel();
				throw new Error("Local status response too large");
			}
			chunks.push(value);
		}
	} finally {
		reader.releaseLock();
	}
	const bytes = new Uint8Array(size);
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.byteLength;
	}
	const parsed = localStatusSnapshot.safeParse(
		JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)),
	);
	if (!parsed.success) throw new Error("Invalid local status response");
	const receipt = {
		snapshot: parsed.data,
		receivedWall: Date.now(),
		receivedMonotonic: performance.now(),
	};
	if (
		localReceiptTime(
			receipt,
			receipt.receivedWall,
			receipt.receivedMonotonic,
		) === null
	)
		throw new Error("Old local status response");
	return receipt;
}
